import { BadRequestException, NotFoundException } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../../db/schema';
import {
  gasArchivosOriginales,
  gasImportaciones,
  gasLecturas,
  gasLecturaFuentes,
  gasUmbrales,
} from '../../../db/schema/monitoreo';
import { auditoriaAcciones, usuarios } from '../../../db/schema/auth';
import { actualizarDetectoresImportados } from '../detectores';
import {
  DetectoresImportacion,
  type DetectorNuevo,
} from './detectores-importacion';
import { prepararOriginal, verificarOriginal } from './archivo-original';
import type {
  FilaLectura,
  OrigenLecturas,
  ResultadoParseo,
} from './parsers/analisis-datos-parser';
import {
  esTipoExport,
  origenGuardado,
  parserPara,
} from './parsers/analisis-datos-parsers';
import { cruzaInferior, cruzaSuperior } from '../umbrales/analisis-datos-cruce';
import {
  EVENTOS_PRUEBA,
  prioridadEventoSql,
} from '../jornadas/analisis-datos-eventos';
import { programas } from '../../../db/schema/proyectos';
import {
  mapUmbral,
  referenciaDeNorma,
  texto,
} from '../umbrales/analisis-datos-umbrales';
import { iso } from '../analisis-datos-valores';
import type {
  AlertaImportacion,
  EliminacionImportacion,
  Importacion,
  LimiteEquipoImportado,
  ResultadoImportacion,
  SerieDisponible,
} from '../analisis-datos.contrato';

export { esTipoExport } from './parsers/analisis-datos-parsers';

export type ArchivoLeido = ResultadoParseo & {
  origen: OrigenLecturas;
  comprobarCadencia: boolean;
  detectoresNuevos?: DetectorNuevo[];
  archivoOriginal: ReturnType<typeof prepararOriginal>;
};

const ACCION_ELIMINAR_IMPORTACION = 'gas_importacion.eliminar';

const LOTE_INSERT = 500;

/**
 * El gas patrón no sale del sensor en el mismo segundo del bump: el
 * 2026-08-24 el Gas bump de las 05:59:06 marcó H2S 5.2 y a las 05:59:20 el
 * Device Log todavía registró 1.4 (SO2 0.7, O₂ 19.6) sin evento de prueba.
 * Contado como exposición, ese residuo fue el máximo de H2S del día y subió
 * el STEL y el TWA. Por eso también es prueba lo que sigue al bump hasta que
 * el gas vuelve a su nivel de antes, con este tope por si nunca vuelve.
 */
const COLA_BUMP_MIN = 5;

export function equipos(filas: Array<{ equipo: string }>): string[] {
  return [...new Set(filas.map((f) => f.equipo))];
}

export function mapImportacion(
  i: typeof gasImportaciones.$inferSelect,
  original?: { sha256: string; tamanoBytes: number } | null,
): Importacion {
  return {
    id: i.id,
    nombreArchivo: i.nombreArchivo,
    origen: origenGuardado(i.origen),
    tipoExport: esTipoExport(i.tipoExport) ? i.tipoExport : 'desconocido',
    filasTotal: i.filasTotal,
    filasImportadas: i.filasImportadas,
    filasDuplicadas: i.filasDuplicadas,
    filasOmitidas: i.filasOmitidas,
    desde: i.desde ? iso(i.desde) : null,
    hasta: i.hasta ? iso(i.hasta) : null,
    createdAt: i.createdAt,
    originalDisponible: !!original,
    originalSha256: original?.sha256 ?? null,
    originalTamanoBytes: original?.tamanoBytes ?? null,
  };
}

/**
 * Une las excedencias que los distintos exports de la misma jornada cuentan
 * por separado. La alarma de O₂ del 2026-08-24 aparece en cuatro archivos: sin
 * fusionar, el aviso del lote la enseñaría cuatro veces.
 *
 * Los contadores no se suman —serían la misma lectura contada varias veces—:
 * se toma el mayor, que es el del export que más lecturas trajo de esa serie.
 */
export function fusionarAlertas(
  alertas: AlertaImportacion[],
): AlertaImportacion[] {
  const porSerie = new Map<string, AlertaImportacion>();
  for (const a of alertas) {
    const previa = porSerie.get(`${a.equipo}|${a.gas}`);
    if (!previa) {
      porSerie.set(`${a.equipo}|${a.gas}`, { ...a });
      continue;
    }
    previa.bajoLimite = Math.max(previa.bajoLimite, a.bajoLimite);
    previa.sobreLimite = Math.max(previa.sobreLimite, a.sobreLimite);
    if (a.minimo.valor < previa.minimo.valor) previa.minimo = a.minimo;
    if (a.maximo.valor > previa.maximo.valor) previa.maximo = a.maximo;
    if (a.desde < previa.desde) previa.desde = a.desde;
    if (a.hasta > previa.hasta) previa.hasta = a.hasta;
  }
  return [...porSerie.values()].sort(
    (x, y) => x.equipo.localeCompare(y.equipo) || x.gas.localeCompare(y.gas),
  );
}

/** Un gas por fila: los pivots de límite del lote hablan del mismo equipo. */
export function fusionarLimitesEquipo(
  limites: LimiteEquipoImportado[],
): LimiteEquipoImportado[] {
  const porGas = new Map<string, LimiteEquipoImportado>();
  for (const l of limites) {
    const previa = porGas.get(l.gas);
    if (!previa) {
      porGas.set(l.gas, { ...l });
      continue;
    }
    // El primer valor no nulo manda, igual que al leerlos del archivo.
    for (const k of [
      'limiteInferior',
      'limiteSuperior',
      'stel',
      'twa',
      'sobreLimite',
    ] as const) {
      if (previa[k] === null) previa[k] = l[k];
    }
  }
  return [...porGas.values()].sort((x, y) => x.gas.localeCompare(y.gas));
}

export class AnalisisDatosImportacion {
  constructor(
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly programaId: () => Promise<string>,
    private readonly seriesDisponibles: (
      programaId: string,
    ) => Promise<SerieDisponible[]>,
  ) {}

  /** Parsea sin tocar la base: el lote valida el juego completo antes de guardar. */
  async leerArchivo(
    buffer: Buffer,
    nombreArchivo: string,
  ): Promise<ArchivoLeido> {
    // La copia se obtiene antes de que cualquier parser acceda al contenido.
    const archivoOriginal = prepararOriginal(
      Buffer.from(buffer),
      nombreArchivo,
    );
    const parser = parserPara(nombreArchivo, buffer);
    const r = await parser.parsear(buffer);
    const { filas, limites = [] } = r;
    // Un archivo sin lecturas pero con columnas de límite (el export de TWA) no
    // es un error: se registra igual y aporta los límites que declara el equipo.
    if (
      filas.length === 0 &&
      limites.length === 0 &&
      !r.eventosDetectores?.length
    ) {
      throw new BadRequestException(parser.mensajeSinDatos);
    }
    return {
      ...r,
      origen: parser.origen,
      comprobarCadencia: parser.comprobarCadencia(r),
      detectoresNuevos: [],
      archivoOriginal,
    };
  }

  async guardarArchivo(
    leido: ArchivoLeido,
    nombreArchivo: string,
    usuarioId: string | null,
  ): Promise<ResultadoImportacion> {
    const programaId = await this.programaId();
    const { filas, total, omitidas, limites = [], tipo, nota, origen } = leido;
    const fechas = [...filas, ...(leido.eventosDetectores ?? [])]
      .map((f) => f.fechaLocal)
      .sort();

    const importacion = await this.db.transaction(async (tx) => {
      await new DetectoresImportacion(this.db).registrar(
        tx,
        leido.detectoresNuevos ?? [],
        usuarioId,
      );
      const [imp] = await tx
        .insert(gasImportaciones)
        .values({
          programaId,
          nombreArchivo: nombreArchivo.slice(0, 300),
          origen,
          tipoExport: tipo,
          filasTotal: total,
          filasOmitidas: omitidas,
          desde: fechas[0] ?? null,
          hasta: fechas[fechas.length - 1] ?? null,
          creadoPor: usuarioId,
        })
        .returning();

      await tx.insert(gasArchivosOriginales).values({
        id: imp.id,
        importacionId: imp.id,
        programaId,
        ...leido.archivoOriginal,
        creadoPor: usuarioId,
      });

      let importadas = 0;
      for (let i = 0; i < filas.length;) {
        // Dos alias del mismo equipo pueden converger en una lectura. PostgreSQL
        // admite enriquecerla en sentencias distintas, pero no dos veces en una.
        const hashes = new Set<string>();
        let fin = i;
        while (fin < filas.length && fin - i < LOTE_INSERT && !hashes.has(filas[fin].hash)) {
          hashes.add(filas[fin].hash);
          fin++;
        }
        const lote = filas.slice(i, fin).map((f) => ({
          programaId,
          importacionId: imp.id,
          gas: f.gas,
          equipo: f.equipo,
          origen: f.origen,
          usuario: f.usuario,
          organizacion: f.organizacion,
          grupo: f.grupo,
          zona: f.zona,
          fechaLocal: f.fechaLocal,
          zonaHoraria: f.zonaHoraria,
          modo: f.modo,
          bomba: f.bomba,
          valor: String(f.valor),
          unidad: f.unidad,
          longitud: f.longitud === null ? null : String(f.longitud),
          latitud: f.latitud === null ? null : String(f.latitud),
          evento: f.evento,
          eventos: f.eventos,
          esPrueba: f.esPrueba,
          stelEquipo: f.stelEquipo === null ? null : String(f.stelEquipo),
          twaEquipo: f.twaEquipo === null ? null : String(f.twaEquipo),
          hash: f.hash,
        }));
        // Cada export describe la misma lectura con distinto detalle: el Device
        // Log trae el Event Type, el export largo el STEL/TWA del equipo y el
        // Device Report las coordenadas finas. En vez de descartar la fila
        // repetida se completa lo que a la guardada le falta, y `xmax = 0`
        // distingue las realmente nuevas de las que solo se enriquecieron.
        //
        // Los eventos se suman, no se eligen: con COALESCE ganaba el archivo
        // que se subía primero, y con los mismos cinco exports un espacio
        // guardó "Peak reading" a las 06:39:24 y otro "Location". El principal
        // se recalcula por prioridad (en orden "C", el mismo que el sort de
        // JS), así que el resultado es igual se suban en el orden que sea.
        i = fin;
        const nuevoPrincipal = prioridadEventoSql(sql`EXCLUDED.evento`);
        const viejoPrincipal = prioridadEventoSql(sql`gas_lecturas.evento`);
        const escritas = await tx
          .insert(gasLecturas)
          .values(lote)
          .onConflictDoUpdate({
            target: [gasLecturas.programaId, gasLecturas.hash],
            set: {
              evento: sql`CASE
                WHEN ${nuevoPrincipal} > ${viejoPrincipal}
                  OR (${nuevoPrincipal} = ${viejoPrincipal} AND EXCLUDED.evento COLLATE "C" < gas_lecturas.evento COLLATE "C")
                THEN EXCLUDED.evento ELSE gas_lecturas.evento END`,
              eventos: sql`ARRAY(
                SELECT DISTINCT e COLLATE "C" FROM unnest(gas_lecturas.eventos || EXCLUDED.eventos) AS e ORDER BY 1
              )`,
              esPrueba: sql`gas_lecturas.es_prueba OR EXCLUDED.es_prueba`,
              stelEquipo: sql`COALESCE(gas_lecturas.stel_equipo, EXCLUDED.stel_equipo)`,
              twaEquipo: sql`COALESCE(gas_lecturas.twa_equipo, EXCLUDED.twa_equipo)`,
              latitud: sql`COALESCE(gas_lecturas.latitud, EXCLUDED.latitud)`,
              longitud: sql`COALESCE(gas_lecturas.longitud, EXCLUDED.longitud)`,
              usuario: sql`COALESCE(gas_lecturas.usuario, EXCLUDED.usuario)`,
              zona: sql`COALESCE(gas_lecturas.zona, EXCLUDED.zona)`,
              modo: sql`COALESCE(gas_lecturas.modo, EXCLUDED.modo)`,
            },
          })
          .returning({ id: gasLecturas.id, nueva: sql<boolean>`(xmax = 0)` });
        importadas += escritas.filter((r) => r.nueva).length;
        // Qué archivo trajo cada lectura. `importacion_id` se queda con el que
        // llegó primero, así que sin esta tabla puente la procedencia del
        // segundo export en adelante se perdería y no habría con qué comparar
        // los orígenes ni a qué reasignar la lectura si se borra un archivo.
        if (escritas.length > 0) {
          await tx
            .insert(gasLecturaFuentes)
            .values(
              escritas.map((r) => ({ lecturaId: r.id, importacionId: imp.id })),
            )
            .onConflictDoNothing();
        }
      }

      const [final] = await tx
        .update(gasImportaciones)
        .set({
          filasImportadas: importadas,
          filasDuplicadas: filas.length - importadas,
        })
        .where(eq(gasImportaciones.id, imp.id))
        .returning();

      // Siembra los umbrales de los gases nuevos para que la pantalla ya los
      // tenga editables, y guarda aparte los que declara el archivo.
      const porGas = new Map(limites.map((l) => [l.gas, l]));
      const gases = [
        ...new Set([...filas.map((f) => f.gas), ...porGas.keys()]),
      ];
      const ahora = new Date().toISOString();
      // HU-34: la norma con que nace un gas es configuración del espacio
      // (programas.norma_gases), no un código de cliente. Solo cuenta en la
      // primera importación del gas: el insert de abajo no pisa uno existente.
      const [espacio] = await tx
        .select({ normaGases: programas.normaGases })
        .from(programas)
        .where(eq(programas.id, programaId))
        .limit(1);
      for (const gas of gases) {
        const lim = porGas.get(gas) ?? null;
        const unidad =
          filas.find((f) => f.gas === gas)?.unidad ?? lim?.unidad ?? '';
        // Un gas que la norma del espacio no cubre queda sin límites.
        const ref = referenciaDeNorma(espacio?.normaGases, gas);
        const valores = {
          programaId,
          gas,
          unidad,
          limiteInferior: texto(ref.limiteInferior),
          limiteSuperior: texto(ref.limiteSuperior),
          evacuacion: texto(ref.evacuacion),
          holgura: texto(ref.holgura),
          stel: texto(ref.stel),
          twa: texto(ref.twa),
          umbralCambio: String(ref.umbralCambio),
          fuenteNorma: ref.fuenteNorma,
          limiteInferiorEquipo: texto(lim?.limiteInferior),
          limiteSuperiorEquipo: texto(lim?.limiteSuperior),
          stelEquipo: texto(lim?.stel),
          twaEquipo: texto(lim?.twa),
          sobreLimiteEquipo: texto(lim?.sobreLimite),
          fuenteEquipo: lim ? nombreArchivo.slice(0, 300) : null,
          equipoVistoEn: lim ? ahora : null,
        };
        const insercion = tx.insert(gasUmbrales).values(valores);
        // Los vigentes no se tocan nunca al importar: solo se completa la
        // columna "lo que dice el equipo", y cada archivo aporta lo suyo (el
        // de promedios trae Low/High, el de TWA trae el TWA Limit).
        await (lim
          ? insercion.onConflictDoUpdate({
              target: [gasUmbrales.programaId, gasUmbrales.gas],
              set: {
                limiteInferiorEquipo: sql`COALESCE(EXCLUDED.limite_inferior_equipo, gas_umbrales.limite_inferior_equipo)`,
                limiteSuperiorEquipo: sql`COALESCE(EXCLUDED.limite_superior_equipo, gas_umbrales.limite_superior_equipo)`,
                stelEquipo: sql`COALESCE(EXCLUDED.stel_equipo, gas_umbrales.stel_equipo)`,
                twaEquipo: sql`COALESCE(EXCLUDED.twa_equipo, gas_umbrales.twa_equipo)`,
                sobreLimiteEquipo: sql`COALESCE(EXCLUDED.sobre_limite_equipo, gas_umbrales.sobre_limite_equipo)`,
                fuenteEquipo: sql`EXCLUDED.fuente_equipo`,
                equipoVistoEn: sql`EXCLUDED.equipo_visto_en`,
              },
            })
          : insercion.onConflictDoNothing({
              target: [gasUmbrales.programaId, gasUmbrales.gas],
            }));
      }

      await actualizarDetectoresImportados(tx, programaId, [
        ...filas,
        ...(leido.eventosDetectores ?? []),
      ]);
      return final;
    });

    // La cola del bump puede venir en otro archivo que el bump (el Device Log
    // no trae la fila "Gas bump"), así que se marca sobre la base, no aquí.
    const cola = await this.marcarColaDeBump(programaId, equipos(filas));
    for (const f of filas) if (cola.has(f.hash)) f.esPrueba = true;

    const [series, alertas] = await Promise.all([
      this.seriesDisponibles(programaId),
      this.alertasDeImportacion(programaId, filas),
    ]);
    return {
      importacion: mapImportacion(importacion, leido.archivoOriginal),
      series,
      alertas,
      limitesEquipo: limites.map(
        ({ gas, limiteInferior, limiteSuperior, stel, twa, sobreLimite }) => ({
          gas,
          limiteInferior,
          limiteSuperior,
          stel,
          twa,
          sobreLimite,
        }),
      ),
      nota: nota ?? null,
    };
  }

  /**
   * Marca como prueba las lecturas que siguen a cada bump del equipo mientras
   * el gas no vuelve al nivel que tenía antes (`COLA_BUMP_MIN`). Devuelve el
   * hash de todas las de la cola, también las ya marcadas por otro archivo.
   */
  async marcarColaDeBump(
    programaId: string | null,
    equiposLote: string[] | null,
  ): Promise<Set<string>> {
    if (equiposLote?.length === 0) return new Set();
    const bumps = sql.join(
      [...EVENTOS_PRUEBA].map((e) => sql`${e}`),
      sql`, `,
    );
    // Sin programa ni equipos (al arrancar) se recorre toda la tabla, y solo se
    // tocan las lecturas que aún no están marcadas (HT-11): sin eso cada
    // arranque reescribía en todos los programas las ya marcadas. Una
    // importación, en cambio, necesita también las ya marcadas (ver arriba).
    const alArrancar = programaId === null && equiposLote === null;
    const deBump = sql.join(
      [
        sql`b.es_prueba AND lower(b.evento) IN (${bumps})`,
        ...(programaId ? [sql`b.programa_id = ${programaId}`] : []),
        ...(equiposLote
          ? [
              sql`b.equipo IN (${sql.join(
                equiposLote.map((e) => sql`${e}`),
                sql`, `,
              )})`,
            ]
          : []),
      ],
      sql` AND `,
    );
    const filas = await this.db.execute<{ hash: string }>(sql`
      WITH bump AS (
        SELECT b.programa_id, b.equipo, b.gas, b.fecha_local AS t0,
               COALESCE(
                 (SELECT p.valor FROM gas_lecturas p
                   WHERE p.programa_id = b.programa_id AND p.equipo = b.equipo AND p.gas = b.gas
                     AND NOT p.es_prueba
                     AND p.fecha_local < b.fecha_local AND p.fecha_local >= b.fecha_local - interval '30 minutes'
                   ORDER BY p.fecha_local DESC LIMIT 1),
                 CASE WHEN b.gas = 'O2' THEN 20.9 ELSE 0 END
               ) AS base
        FROM gas_lecturas b
        WHERE ${deBump}
      ),
      limite AS (
        SELECT bump.*,
               LEAST(
                 bump.t0 + make_interval(mins => ${COLA_BUMP_MIN}),
                 COALESCE(
                   (SELECT MIN(r.fecha_local) FROM gas_lecturas r
                     WHERE r.programa_id = bump.programa_id AND r.equipo = bump.equipo AND r.gas = bump.gas
                       AND r.fecha_local > bump.t0
                       AND abs(r.valor - bump.base) <= GREATEST(0.1, abs(bump.base) * 0.02)),
                   'infinity'::timestamp
                 )
               ) AS t1
        FROM bump
      )
      UPDATE gas_lecturas l SET es_prueba = true
      FROM limite
      WHERE l.programa_id = limite.programa_id AND l.equipo = limite.equipo AND l.gas = limite.gas
        AND l.fecha_local > limite.t0 AND l.fecha_local < limite.t1
        ${alArrancar ? sql`AND NOT l.es_prueba` : sql``}
      RETURNING l.hash
    `);
    return new Set(filas.map((f) => f.hash));
  }

  /** Series del archivo con lecturas fuera de los límites vigentes del gas. */
  private async alertasDeImportacion(
    programaId: string,
    filas: FilaLectura[],
  ): Promise<AlertaImportacion[]> {
    const umbrales = new Map(
      (
        await this.db
          .select()
          .from(gasUmbrales)
          .where(eq(gasUmbrales.programaId, programaId))
      ).map((u) => [u.gas, mapUmbral(u)]),
    );
    const porSerie = new Map<string, AlertaImportacion>();
    for (const f of filas) {
      // El Gas bump queda fuera igual que en la serie y en las jornadas: es gas patrón soplado
      // al sensor en la prueba de respuesta, no atmósfera del área. Sin esto el único archivo
      // que trae esa fila (el Device Report) avisa de una excedencia que nadie respiró.
      if (f.esPrueba) continue;
      const u = umbrales.get(f.gas);
      if (!u || (u.limiteInferior === null && u.limiteSuperior === null))
        continue;
      // Tocar el punto de ajuste ya es excedencia, no pasarlo por un decimal: el propio detector
      // registró su evento de alarma con la lectura justo en 19.5 %vol de O₂.
      const bajo = cruzaInferior(f.valor, u.limiteInferior);
      const sobre = cruzaSuperior(f.valor, u.limiteSuperior);
      if (!bajo && !sobre) continue;
      const clave = `${f.equipo}|${f.gas}`;
      const a = porSerie.get(clave) ?? {
        equipo: f.equipo,
        gas: f.gas,
        unidad: f.unidad,
        limiteInferior: u.limiteInferior,
        limiteSuperior: u.limiteSuperior,
        bajoLimite: 0,
        sobreLimite: 0,
        minimo: { valor: f.valor, hora: f.fechaLocal },
        maximo: { valor: f.valor, hora: f.fechaLocal },
        desde: f.fechaLocal,
        hasta: f.fechaLocal,
      };
      if (bajo) a.bajoLimite++;
      if (sobre) a.sobreLimite++;
      if (f.valor < a.minimo.valor)
        a.minimo = { valor: f.valor, hora: f.fechaLocal };
      if (f.valor > a.maximo.valor)
        a.maximo = { valor: f.valor, hora: f.fechaLocal };
      if (f.fechaLocal < a.desde) a.desde = f.fechaLocal;
      if (f.fechaLocal > a.hasta) a.hasta = f.fechaLocal;
      porSerie.set(clave, a);
    }
    return [...porSerie.values()].sort(
      (x, y) => x.equipo.localeCompare(y.equipo) || x.gas.localeCompare(y.gas),
    );
  }

  /**
   * Borra un archivo sin llevarse lo que otro también trae. Una lectura vive
   * en tantos exports como la contengan (`gas_lectura_fuentes`), pero
   * `gas_lecturas.importacion_id` apunta a uno solo y borra en cascada: sin
   * reasignar antes las supervivientes, borrar el archivo que llegó primero
   * se llevaría lecturas que siguen respaldadas por los otros cuatro.
   */
  async descargarOriginal(id: string) {
    const programaId = await this.programaId();
    const [original] = await this.db
      .select()
      .from(gasArchivosOriginales)
      .where(
        and(
          eq(gasArchivosOriginales.id, id),
          eq(gasArchivosOriginales.programaId, programaId),
        ),
      )
      .limit(1);
    if (!original)
      throw new NotFoundException(
        'No hay archivo original disponible para esta importación.',
      );
    return {
      nombreArchivo: original.nombreArchivo,
      tipoMime: original.tipoMime,
      sha256: original.sha256,
      contenido: verificarOriginal(original),
    };
  }

  private async registrarEliminaciones(
    tx: PostgresJsDatabase<typeof schema>,
    importaciones: Array<typeof gasImportaciones.$inferSelect>,
    usuarioId: string | null,
    ip: string | null,
  ) {
    if (!importaciones.length) return;
    const [actor] = usuarioId
      ? await tx
          .select({
            nombres: sql<string>`usuarios.nombres`,
            apellidos: sql<string | null>`usuarios.apellidos`,
          })
          .from(usuarios)
          .where(sql`usuarios.id = ${usuarioId}`)
          .limit(1)
      : [];
    const originales = await tx
      .select({
        id: gasArchivosOriginales.id,
        sha256: gasArchivosOriginales.sha256,
        tamanoBytes: gasArchivosOriginales.tamanoBytes,
      })
      .from(gasArchivosOriginales)
      .where(
        inArray(
          gasArchivosOriginales.importacionId,
          importaciones.map((i) => i.id),
        ),
      );
    const porId = new Map(originales.map((o) => [o.id, o]));
    await tx.insert(auditoriaAcciones).values(
      importaciones.map((i) => ({
        usuarioId,
        ipOrigen: ip,
        accion: ACCION_ELIMINAR_IMPORTACION,
        tablaAfectada: 'gas_importaciones',
        registroId: i.id,
        createdAt: sql`clock_timestamp()`,
        datosAntes: {
          programaId: i.programaId,
          nombreArchivo: i.nombreArchivo,
          origen: i.origen,
          filasImportadas: i.filasImportadas,
          usuarioId,
          usuarioNombre: actor
            ? `${actor.nombres ?? ''} ${actor.apellidos ?? ''}`.trim()
            : null,
          originalId: porId.get(i.id)?.id ?? null,
          sha256: porId.get(i.id)?.sha256 ?? null,
          tamanoBytes: porId.get(i.id)?.tamanoBytes ?? null,
        },
      })),
    );
  }

  async historialImportaciones(): Promise<EliminacionImportacion[]> {
    const programaId = await this.programaId();
    const filas = await this.db
      .select({
        id: auditoriaAcciones.id,
        fecha: auditoriaAcciones.createdAt,
        importacionId: auditoriaAcciones.registroId,
        usuarioId: auditoriaAcciones.usuarioId,
        datos: auditoriaAcciones.datosAntes,
      })
      .from(auditoriaAcciones)
      .where(
        and(
          eq(auditoriaAcciones.accion, ACCION_ELIMINAR_IMPORTACION),
          sql`${auditoriaAcciones.datosAntes}->>'programaId' = ${programaId}`,
        ),
      )
      .orderBy(desc(auditoriaAcciones.createdAt), desc(auditoriaAcciones.id))
      .limit(100);
    return filas.map((f) => {
      const datos = f.datos as {
        nombreArchivo: string;
        usuarioId: string | null;
        usuarioNombre: string | null;
        originalId: string | null;
        sha256: string | null;
        tamanoBytes: number | null;
      };
      return {
        id: f.id,
        importacionId: f.importacionId!,
        fecha: new Date(f.fecha).toISOString(),
        nombreArchivo: datos.nombreArchivo,
        usuarioId: datos.usuarioId ?? f.usuarioId,
        usuario: datos.usuarioNombre,
        originalDisponible: !!datos.originalId,
        originalSha256: datos.sha256,
        originalTamanoBytes: datos.tamanoBytes,
      };
    });
  }

  async eliminarImportacion(
    id: string,
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<void> {
    const programaId = await this.programaId();
    await this.db.transaction(async (tx) => {
      const [existe] = await tx
        .select()
        .from(gasImportaciones)
        .where(
          and(
            eq(gasImportaciones.id, id),
            eq(gasImportaciones.programaId, programaId),
          ),
        )
        .limit(1)
        .for('update');
      if (!existe) throw new NotFoundException('Importación no encontrada.');

      await this.registrarEliminaciones(tx, [existe], usuarioId, ip);

      await tx
        .delete(gasLecturaFuentes)
        .where(eq(gasLecturaFuentes.importacionId, id));

      // Las que ya no están en ningún archivo se van; las que sí, pasan a
      // apuntar a cualquiera de los que las conservan.
      await tx.execute(sql`
        DELETE FROM gas_lecturas l
        WHERE l.programa_id = ${programaId} AND l.importacion_id = ${id}
          AND NOT EXISTS (SELECT 1 FROM gas_lectura_fuentes f WHERE f.lectura_id = l.id)
      `);
      await tx.execute(sql`
        UPDATE gas_lecturas l
        SET importacion_id = f.importacion_id
        FROM (
          SELECT lectura_id, MIN(importacion_id::text)::uuid AS importacion_id
          FROM gas_lectura_fuentes GROUP BY lectura_id
        ) f
        WHERE f.lectura_id = l.id AND l.programa_id = ${programaId} AND l.importacion_id = ${id}
      `);

      await tx
        .delete(gasImportaciones)
        .where(
          and(
            eq(gasImportaciones.id, id),
            eq(gasImportaciones.programaId, programaId),
          ),
        );
    });
  }

  /**
   * Deja el módulo como antes de la primera subida: se van los archivos y sus
   * lecturas, y nada más. Lo que escribió una persona —umbrales, notas de hora,
   * registro de jornada— no sale de aquí: si mañana se vuelve a subir el mismo
   * día, las notas siguen puestas donde estaban.
   *
   * No hace falta recorrer las lecturas: `gas_lecturas` y `gas_lectura_fuentes`
   * cuelgan de la importación con `on delete cascade`.
   */
  async limpiarImportaciones(
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<{ eliminadas: number }> {
    const programaId = await this.programaId();
    return this.db.transaction(async (tx) => {
      const importaciones = await tx
        .select()
        .from(gasImportaciones)
        .where(eq(gasImportaciones.programaId, programaId))
        .orderBy(gasImportaciones.id)
        .for('update');
      await this.registrarEliminaciones(tx, importaciones, usuarioId, ip);
      if (importaciones.length) {
        const ids = importaciones.map((i) => i.id);
        // Las referencias compuestas de tenant también deben quedar resueltas
        // antes de eliminar los padres, además de sus cascadas individuales.
        await tx
          .delete(gasLecturaFuentes)
          .where(inArray(gasLecturaFuentes.importacionId, ids));
        await tx
          .delete(gasLecturas)
          .where(eq(gasLecturas.programaId, programaId));
        await tx
          .delete(gasImportaciones)
          .where(inArray(gasImportaciones.id, ids));
      }
      return { eliminadas: importaciones.length };
    });
  }
}
