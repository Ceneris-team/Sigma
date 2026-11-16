import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import {
  gasArchivosOriginales,
  gasImportaciones,
  gasUmbrales,
} from '../../db/schema/monitoreo';
import { DB } from '../../db/tokens';
import { comoPlataforma } from '../../db/contexto-rls';
import { programaActual } from '../../common/programa-contexto';
import { consultarDetectores, guardarDetector } from './detectores';
import {
  rangoFlota,
  sqlFlota,
  motivosFlota,
  type ParamsFlota,
} from './flota-gases';
import { revisarCadencia } from './calidad-medicion';
import { DetectoresImportacion } from './detectores-importacion';
import type { ResultadoParseo } from './analisis-datos-parser';
import { hashLectura } from './analisis-datos-parseo-comun';
import { iso, rangoFechas } from './analisis-datos-valores';
import { sqlAlarmas } from './analisis-datos-alarmas';
import {
  consultarJornadas,
  type JornadasVeredicto,
  type ParamsJornadas,
} from './analisis-datos-veredicto';
import { sqlFueraDeLimites } from './analisis-datos-cruce';
import { AnalisisDatosJornada } from './analisis-datos-jornada';
import { AnalisisDatosUmbrales, mapUmbral } from './analisis-datos-umbrales';
import { consultarSerie } from './analisis-datos-serie';
import {
  AnalisisDatosImportacion,
  equipos,
  fusionarAlertas,
  fusionarLimitesEquipo,
  mapImportacion,
  type ArchivoLeido,
} from './analisis-datos-importacion';
import { coberturaDe, mensajeFaltantes } from './analisis-datos-cobertura';
import type {
  AlarmasRango,
  AlertaImportacion,
  ArchivoLote,
  CambioConfiguracionGas,
  CambioUmbral,
  Cobertura,
  DerivaCeroSerie,
  DetectorFlota,
  EleccionDetector,
  EntradaDetector,
  EstadoGas,
  FlotaGases,
  GuardarJustificacionAlarmaInput,
  GuardarJustificacionInput,
  GuardarRegistroSeguridadInput,
  GuardarUmbralInput,
  JornadaSeguridad,
  Justificacion,
  JustificacionAlarma,
  LimiteEquipoImportado,
  OrigenLecturas,
  ParamsAlarmasRango,
  ParamsSerie,
  ParamsSeguridad,
  RegistroSeguridad,
  ResultadoImportacion,
  ResultadoLoteImportacion,
  Resumen,
  RevisionCadencia,
  Serie,
  SerieDisponible,
  Umbral,
} from './analisis-datos.contrato';

/**
 * Módulo "Análisis de datos" (proyecto Minsur): seguimiento en el tiempo de las
 * lecturas de detectores de gases. Este servicio es la fachada que usa el
 * controlador; cada parte vive en su archivo (HT-88):
 *
 * - `analisis-datos.contrato.ts`: los tipos del API, compartidos con el frontend.
 * - `analisis-datos-parsers.ts`: un parser por fabricante (hoy Blackline y
 *   Crowcon) tras una interfaz común; el único sitio que sabe qué marcas hay.
 * - `analisis-datos-importacion.ts` y `analisis-datos-cobertura.ts`: guardar
 *   lo leído y decir qué falta.
 * - `analisis-datos-serie.ts`: la serie, la malla de 5 min, STEL y TWA.
 * - `analisis-datos-jornada-twa.ts`: la jornada del TWA y el ajuste del límite.
 * - `analisis-datos-umbrales.ts` y `analisis-datos-cruce.ts`: los límites y
 *   cuándo una lectura los cruza.
 * - `analisis-datos-alarmas.ts` y `analisis-datos-jornada.ts`: los episodios
 *   de alarma y el registro de seguridad de cada jornada.
 *
 * La serie se lleva siempre a la malla fija de 5 minutos (12 intervalos por
 * hora): cada intervalo vale el promedio de las lecturas crudas que caen en
 * él (una en Blackline, hasta cinco en Crowcon) y un intervalo sin lectura es
 * un corte. Sobre esos intervalos se calculan la hora (promedio de
 * sus 12 puntos, mín/máx, cobertura = intervalos con dato × 5 min) y el TWA
 * (día). El STEL es la media móvil de 15 min ponderada por tiempo sobre las
 * lecturas crudas (`movil`). Todo se resuelve en PostgreSQL con funciones
 * de ventana; el navegador solo dibuja. Ver drizzle/0074_gas_lecturas.sql.
 *
 * Cadencia de Crowcon (HT-87): la malla de 5 min se mantiene también para
 * Crowcon a propósito, para que las horas de los dos orígenes se comparen. Lo
 * que depende de la cadencia real —STEL, TWA, dosis— ya va sobre las lecturas
 * crudas, así que el minuto de Crowcon cuenta entero. Queda por revisar cuando
 * llegue la primera data real de Crowcon de Minsur (al 2026-10-19 no hay).
 *
 * Aislamiento: cada fila lleva el `programa_id` real del espacio activo
 * (el programa de la petición, o el demo que se tenga abierto).
 */

// Lo que otros módulos y los libros de QA importan desde aquí. El servicio
// sigue siendo la puerta de entrada del módulo para no tocar a quien lo usa.
export type * from './analisis-datos.contrato';
export type { FilaAlarma } from './analisis-datos-alarmas';
export type { FilaJornadaExposicion } from './analisis-datos-jornada-twa';
export {
  STEL_COBERTURA_MIN,
  TWA_COBERTURA_MIN,
  stelConfiable,
  twaConfiable,
} from './calidad-medicion';
export { CADENCIA_MIN, rangoFechas } from './analisis-datos-valores';
export {
  CORTE_ALARMA_MIN,
  MAX_SALTO_CIERRE_SEG,
  sqlAlarmas,
  sqlExisteAlarma,
} from './analisis-datos-alarmas';
export { desordenEvacuacion } from './analisis-datos-jornada';
export { incoherenciaDeLimites } from './analisis-datos-umbrales';
export {
  JORNADA_NORMA_H,
  horasJornada,
  horasReparto,
  twaDia,
  factorJornada,
  mapJornadaExposicion,
  sqlTwaAcumulado,
  sqlLimiteTwaJornada,
} from './analisis-datos-jornada-twa';
export {
  STEL_MIN,
  cteIntervalos,
  sqlHoras,
  sqlExposicion,
} from './analisis-datos-serie';
export {
  EXPORTS_OBLIGATORIOS_BLACKLINE,
  faltantesBlackline,
  faltantesObligatorios,
} from './analisis-datos-cobertura';

/** Tipo y equipos de un archivo leído, para exigir el juego completo por equipo. */
function obligatoriosDe(r: ResultadoParseo) {
  return { tipo: r.tipo, equipos: equipos(r.filas) };
}

@Injectable()
export class AnalisisDatosService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AnalisisDatosService.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  private get importacion(): AnalisisDatosImportacion {
    return new AnalisisDatosImportacion(
      this.db,
      () => this.programaId(),
      (programaId) => this.seriesDisponibles(programaId),
    );
  }

  /**
   * Las lecturas importadas antes de existir `COLA_BUMP_MIN` siguen contando
   * el residuo del bump como exposición: al arrancar se marcan en todos los
   * programas. Es idempotente y, pasada la primera vez, no cambia nada.
   */
  async onApplicationBootstrap(): Promise<void> {
    try {
      // HT-21: al arrancar no hay petición; se marcan todos los programas.
      const n = (
        await comoPlataforma('arranque: marcar cola del bump', () =>
          this.marcarColaDeBump(null, null),
        )
      ).size;
      if (n > 0)
        this.logger.log(`Cola del bump: ${n} lecturas marcadas como prueba.`);
    } catch (e) {
      this.logger.warn(
        `No se pudo marcar la cola del bump: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  /** id del programa del espacio activo (el de la petición). Lo usa también el reporte. */
  programaId(): Promise<string> {
    const ctx = programaActual();
    if (!ctx)
      return Promise.reject(
        new NotFoundException(
          'No se pudo resolver el espacio de la petición: entra desde un espacio.',
        ),
      );
    return Promise.resolve(ctx.id);
  }

  async detectores() {
    return consultarDetectores(this.db, await this.programaId());
  }
  async registrarDetector(entrada: EntradaDetector, id?: string) {
    return guardarDetector(this.db, await this.programaId(), entrada, id);
  }

  /** HU-23: resumen por detector del espacio, sin cargar una serie por equipo. */
  async flota(params: ParamsFlota): Promise<FlotaGases> {
    const { inicio, fin } = rangoFlota(params.desde, params.hasta);
    const programaId = await this.programaId();
    const filtro = sql`l.programa_id = ${programaId} AND NOT l.es_prueba
      AND l.fecha_local >= ${inicio}::timestamp - interval '1 day'
      AND l.fecha_local < ${fin}::timestamp + interval '1 day'`;
    const filas = await this.db.execute<{
      equipo: string;
      gases: string[];
      gas_alarma: string | null;
      alarmas: number;
      horas: number;
      sin_registro: number;
      calibracion: DetectorFlota['estadoCalibracion'];
      proxima: string | null;
    }>(sqlFlota(programaId, inicio, fin, params.hasta, sqlAlarmas(filtro)));
    const todos = filas.map((f): DetectorFlota => {
      const d = {
        equipo: f.equipo,
        gas: f.gas_alarma ?? f.gases[0],
        gases: f.gases,
        alarmas: Number(f.alarmas),
        horasFueraLimite: Number(f.horas),
        jornadasSinRegistrar: Number(f.sin_registro),
        estadoCalibracion: f.calibracion,
        fechaProximaCalibracion: f.proxima,
      };
      return { ...d, motivos: motivosFlota(d) };
    });
    const excepciones = todos.filter((d) => d.motivos.length > 0);
    return {
      desde: params.desde,
      hasta: params.hasta,
      totalEquipos: todos.length,
      equiposConExcepciones: excepciones.length,
      equipos: params.soloExcepciones ? excepciones : todos,
    };
  }

  // ── Resumen ────────────────────────────────────────────────────────────────

  async resumen(): Promise<Resumen> {
    const programaId = await this.programaId();
    const [importaciones, series, umbrales] = await Promise.all([
      this.db
        .select({
          importacion: gasImportaciones,
          sha256: gasArchivosOriginales.sha256,
          tamanoBytes: gasArchivosOriginales.tamanoBytes,
        })
        .from(gasImportaciones)
        .leftJoin(
          gasArchivosOriginales,
          and(
            eq(gasArchivosOriginales.importacionId, gasImportaciones.id),
            eq(gasArchivosOriginales.programaId, programaId),
          ),
        )
        .where(eq(gasImportaciones.programaId, programaId))
        .orderBy(desc(gasImportaciones.createdAt)),
      this.seriesDisponibles(programaId),
      this.db
        .select()
        .from(gasUmbrales)
        .where(eq(gasUmbrales.programaId, programaId))
        .orderBy(gasUmbrales.gas),
    ]);
    return {
      importaciones: importaciones.map((i) =>
        mapImportacion(
          i.importacion,
          i.sha256 !== null && i.tamanoBytes !== null
            ? { sha256: i.sha256, tamanoBytes: i.tamanoBytes }
            : null,
        ),
      ),
      series,
      umbrales: umbrales.map(mapUmbral),
    };
  }

  private async seriesDisponibles(
    programaId: string,
  ): Promise<SerieDisponible[]> {
    const filas = await this.db.execute<{
      equipo: string;
      origen: OrigenLecturas;
      usuario: string | null;
      gas: string;
      unidad: string;
      lecturas: number;
      desde: unknown;
      hasta: unknown;
      negativas: number;
    }>(sql`
      SELECT equipo, gas,
             MODE() WITHIN GROUP (ORDER BY origen) AS origen,
             MODE() WITHIN GROUP (ORDER BY unidad) AS unidad,
             MODE() WITHIN GROUP (ORDER BY usuario) AS usuario,
             COUNT(*)::int AS lecturas,
             to_char(MIN(fecha_local), 'YYYY-MM-DD"T"HH24:MI:SS') AS desde,
             to_char(MAX(fecha_local), 'YYYY-MM-DD"T"HH24:MI:SS') AS hasta,
             COUNT(*) FILTER (WHERE valor < 0)::int AS negativas
      FROM gas_lecturas
      WHERE programa_id = ${programaId}
      GROUP BY equipo, gas
      ORDER BY equipo, gas
    `);
    return filas.map((f) => ({
      equipo: f.equipo,
      origen: f.origen,
      usuario: f.usuario,
      gas: f.gas,
      unidad: f.unidad,
      lecturas: f.lecturas,
      desde: iso(f.desde),
      hasta: iso(f.hasta),
      negativas: f.negativas,
    }));
  }

  // ── Importación ────────────────────────────────────────────────────────────

  /**
   * Un archivo suelto. Solo sirve para Crowcon: un export de Blackline por sí
   * solo nunca completa el juego obligatorio, así que se rechaza con el mismo
   * mensaje que el lote incompleto.
   */
  async importar(
    buffer: Buffer,
    nombreArchivo: string,
    usuarioId: string | null,
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ): Promise<ResultadoImportacion> {
    const leido = await this.leerArchivo(buffer, nombreArchivo);
    const faltan = mensajeFaltantes([obligatoriosDe(leido)]);
    if (faltan) throw new BadRequestException(faltan);
    this.exigirConfirmacionCadencia(
      revisarCadencia([{ nombreArchivo, filas: leido.filas }]),
      confirmarCadencia,
    );
    await this.identificarDetectores(
      [{ nombreArchivo, leido, error: null }],
      detectores,
    );
    return this.guardarArchivo(leido, nombreArchivo, usuarioId);
  }

  private leerArchivo(
    buffer: Buffer,
    nombreArchivo: string,
  ): Promise<ArchivoLeido> {
    return this.importacion.leerArchivo(buffer, nombreArchivo);
  }

  private guardarArchivo(
    leido: ArchivoLeido,
    nombreArchivo: string,
    usuarioId: string | null,
  ): Promise<ResultadoImportacion> {
    return this.importacion.guardarArchivo(leido, nombreArchivo, usuarioId);
  }

  private marcarColaDeBump(
    programaId: string | null,
    equiposLote: string[] | null,
  ): Promise<Set<string>> {
    return this.importacion.marcarColaDeBump(programaId, equiposLote);
  }

  /**
   * Sube varios archivos como un lote. Los cinco exports de Blackline son la
   * misma jornada vista de cinco maneras, así que se importan seguidos y se da
   * un único resultado: una sola lista de excedencias —fusionada por equipo y
   * gas, porque si no la misma alarma de O₂ sale repetida hasta cuatro veces— y
   * el checklist de lo que cubre el conjunto.
   *
   * Primero se leen todos sin guardar nada. Si a algún equipo de Blackline le
   * falta uno de los tres obligatorios (`faltantesBlackline`), el lote se
   * rechaza entero: guardar la mitad dejaría huecos falsos en la base.
   * Completo el juego, un archivo que falle —p. ej. un opcional ilegible— no
   * tumba el resto: se anota su error y se sigue.
   */
  private async leerLote(
    archivos: Array<{ buffer: Buffer; nombreArchivo: string }>,
  ) {
    if (archivos.length === 0)
      throw new BadRequestException('No llegó ningún archivo.');

    const leidos: Array<{
      nombreArchivo: string;
      leido: ArchivoLeido | null;
      error: string | null;
    }> = [];
    for (const a of archivos) {
      try {
        leidos.push({
          nombreArchivo: a.nombreArchivo,
          leido: await this.leerArchivo(a.buffer, a.nombreArchivo),
          error: null,
        });
      } catch (e) {
        leidos.push({
          nombreArchivo: a.nombreArchivo,
          leido: null,
          error:
            e instanceof BadRequestException
              ? e.message
              : 'No se pudo leer el archivo.',
        });
      }
    }
    const faltan = mensajeFaltantes(
      leidos.flatMap((l) => (l.leido ? [obligatoriosDe(l.leido)] : [])),
    );
    if (faltan) {
      const ilegibles = leidos.filter((l) => l.error);
      throw new BadRequestException(
        faltan +
          (ilegibles.length > 0
            ? ` Además no se pudo leer: ${ilegibles.map((l) => `${l.nombreArchivo} (${l.error})`).join('; ')}.`
            : ''),
      );
    }

    if (leidos.every((a) => !a.leido))
      throw new BadRequestException(
        leidos[0]?.error ?? 'No se pudo leer ningún archivo.',
      );

    return leidos;
  }

  private revisionCadencia(
    leidos: Awaited<ReturnType<AnalisisDatosService['leerLote']>>,
  ): RevisionCadencia {
    return revisarCadencia(
      leidos
        .filter((a) => a.leido?.comprobarCadencia)
        .map((a) => ({
          nombreArchivo: a.nombreArchivo,
          filas: a.leido!.filas,
        })),
    );
  }

  async revisarDetectores(
    archivos: Array<{ buffer: Buffer; nombreArchivo: string }>,
  ) {
    return new DetectoresImportacion(this.db).revisar(
      await this.leerLote(archivos),
    );
  }

  private async identificarDetectores(
    leidos: Awaited<ReturnType<AnalisisDatosService['leerLote']>>,
    detectores: EleccionDetector[],
  ) {
    const plan = await new DetectoresImportacion(this.db).planificar(
      leidos,
      detectores,
    );
    leidos.forEach((a, indice) => {
      if (!a.leido) return;
      const asignaciones = plan.filter((p) => p.indice === indice);
      a.leido.filas = a.leido.filas.map((f) => {
        const asignacion = asignaciones.find(
          (p) => p.anterior === null || p.anterior === f.equipo,
        );
        if (!asignacion)
          throw new BadRequestException(
            'No se pudo identificar el detector de todas las lecturas.',
          );
        return {
          ...f,
          equipo: asignacion.numeroSerie,
          hash: hashLectura(
            f.gas,
            asignacion.numeroSerie,
            f.fechaLocal,
            f.valor,
            f.unidad,
          ),
        };
      });
      a.leido.detectoresNuevos = asignaciones.flatMap((p) =>
        p.nuevo ? [p.nuevo] : [],
      );
    });
  }

  async previsualizarLote(
    archivos: Array<{ buffer: Buffer; nombreArchivo: string }>,
    detectores?: EleccionDetector[],
  ): Promise<RevisionCadencia> {
    const leidos = await this.leerLote(archivos);
    if (detectores !== undefined)
      await this.identificarDetectores(leidos, detectores);
    return this.revisionCadencia(leidos);
  }

  private exigirConfirmacionCadencia(
    revision: RevisionCadencia,
    confirmar: boolean,
  ) {
    if (revision.requiereConfirmacion && !confirmar)
      throw new ConflictException({
        statusCode: 409,
        code: 'CADENCIA_REQUIERE_CONFIRMACION',
        message:
          'Revisa la cadencia antes de importar y confirma si deseas continuar.',
        revision,
      });
  }

  async importarLote(
    archivos: Array<{ buffer: Buffer; nombreArchivo: string }>,
    usuarioId: string | null,
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ): Promise<ResultadoLoteImportacion> {
    const leidos = await this.leerLote(archivos);
    this.exigirConfirmacionCadencia(
      this.revisionCadencia(leidos),
      confirmarCadencia,
    );
    await this.identificarDetectores(leidos, detectores);

    const resultados: ArchivoLote[] = [];
    const alertas: AlertaImportacion[] = [];
    const limitesEquipo: LimiteEquipoImportado[] = [];
    // Primero el que trae el Gas bump: así la cola del bump ya está marcada
    // cuando se calculan las excedencias del Device Log, que no lo trae.
    const conBump = (l: (typeof leidos)[number]) =>
      l.leido?.filas.some((f) => f.esPrueba) ? 0 : 1;
    for (const a of [...leidos].sort((x, y) => conBump(x) - conBump(y))) {
      try {
        if (!a.leido)
          throw new BadRequestException(
            a.error ?? 'No se pudo leer el archivo.',
          );
        const r = await this.guardarArchivo(
          a.leido,
          a.nombreArchivo,
          usuarioId,
        );
        resultados.push({
          nombreArchivo: a.nombreArchivo,
          importacion: r.importacion,
          tipoExport: r.importacion.tipoExport,
          nota: r.nota,
          error: null,
        });
        alertas.push(...r.alertas);
        limitesEquipo.push(...r.limitesEquipo);
      } catch (e) {
        resultados.push({
          nombreArchivo: a.nombreArchivo,
          importacion: null,
          tipoExport: 'desconocido',
          nota: null,
          error:
            e instanceof BadRequestException || e instanceof ConflictException
              ? e.message
              : 'No se pudo importar el archivo.',
        });
      }
    }
    if (resultados.every((r) => r.importacion === null)) {
      throw new BadRequestException(
        resultados[0].error ?? 'No se pudo importar ninguno de los archivos.',
      );
    }

    return {
      archivos: resultados,
      alertas: fusionarAlertas(alertas),
      series: await this.seriesDisponibles(await this.programaId()),
      limitesEquipo: fusionarLimitesEquipo(limitesEquipo),
      cobertura: await this.cobertura(),
    };
  }

  /**
   * Qué aporte tiene cubierto el programa con todo lo importado y qué le
   * falta. Se mira sobre el histórico, no sobre el último lote: subir hoy el
   * Device Log y mañana el largo deja el conjunto completo igual.
   */
  async cobertura(): Promise<Cobertura> {
    const programaId = await this.programaId();
    // Qué equipos trajo cada archivo. Sale de la tabla puente y no de
    // `gas_lecturas.importacion_id`, que se queda con el archivo que llegó
    // primero: por ahí el segundo export en adelante parecería no traer equipo
    // ninguno y toda jornada saldría incompleta.
    const filas = await this.db.execute<{
      origen: string;
      tipo: string | null;
      equipos: string[] | null;
    }>(sql`
      SELECT i.origen, i.tipo_export AS tipo,
             ARRAY_REMOVE(ARRAY_AGG(DISTINCT l.equipo), NULL) AS equipos
      FROM gas_importaciones i
      LEFT JOIN gas_lectura_fuentes f ON f.importacion_id = i.id
      LEFT JOIN gas_lecturas l ON l.id = f.lectura_id
      WHERE i.programa_id = ${programaId}
      GROUP BY i.id, i.origen, i.tipo_export
    `);
    return coberturaDe(filas);
  }

  async estadoGases(params: {
    equipo: string;
    desde?: string;
    hasta?: string;
  }): Promise<EstadoGas[]> {
    const programaId = await this.programaId();
    const equipo = params.equipo.trim();
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);

    const filas = await this.db.execute<{
      gas: string;
      unidad: string;
      horas_con_datos: number;
      horas_fuera: number;
      pico_valor: string | number | null;
      pico_hora: unknown;
      min_valor: string | number | null;
      min_hora: unknown;
    }>(sql`
      WITH horas AS (
        SELECT gas, unidad,
               date_trunc('hour', fecha_local) AS hora,
               MIN(valor) AS minimo,
               MAX(valor) AS maximo
        FROM gas_lecturas
        WHERE programa_id = ${programaId}
          AND equipo = ${equipo}
          AND NOT es_prueba
          AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
          AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
        GROUP BY gas, unidad, date_trunc('hour', fecha_local)
      ),
      umbrales AS (
        SELECT gas, limite_inferior, limite_superior
        FROM gas_umbrales
        WHERE programa_id = ${programaId}
      ),
      con_estado AS (
        SELECT h.gas, h.unidad, h.hora, h.minimo, h.maximo,
               COALESCE(${sqlFueraDeLimites(sql`h.minimo`, sql`h.maximo`, sql`u.limite_inferior`, sql`u.limite_superior`)}, false) AS fuera
        FROM horas h
        LEFT JOIN umbrales u USING (gas)
      ),
      picos AS (
        SELECT gas,
               MIN(valor) AS min_valor,
               (ARRAY_AGG(fecha_local ORDER BY valor ASC, fecha_local))[1] AS min_hora,
               MAX(valor) AS max_valor,
               (ARRAY_AGG(fecha_local ORDER BY valor DESC, fecha_local))[1] AS max_hora
        FROM gas_lecturas
        WHERE programa_id = ${programaId}
          AND equipo = ${equipo}
          AND NOT es_prueba
          AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
          AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
        GROUP BY gas
      )
      SELECT ce.gas, ce.unidad,
             COUNT(*)::int AS horas_con_datos,
             COUNT(*) FILTER (WHERE ce.fuera)::int AS horas_fuera,
             p.max_valor AS pico_valor, p.max_hora AS pico_hora,
             p.min_valor AS min_valor, p.min_hora AS min_hora
      FROM con_estado ce
      LEFT JOIN picos p USING (gas)
      GROUP BY ce.gas, ce.unidad, p.max_valor, p.max_hora, p.min_valor, p.min_hora
      ORDER BY ce.gas
    `);

    return filas.map((f) => ({
      gas: f.gas,
      unidad: f.unidad,
      horasConDatos: f.horas_con_datos,
      horasFuera: f.horas_fuera,
      pico:
        f.pico_valor !== null
          ? { valor: Number(f.pico_valor), hora: iso(f.pico_hora) }
          : null,
      minimo:
        f.min_valor !== null
          ? { valor: Number(f.min_valor), hora: iso(f.min_hora) }
          : null,
    }));
  }

  descargarOriginal(id: string) {
    return this.importacion.descargarOriginal(id);
  }

  historialImportaciones() {
    return this.importacion.historialImportaciones();
  }

  eliminarImportacion(
    id: string,
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<void> {
    return this.importacion.eliminarImportacion(id, usuarioId, ip);
  }

  limpiarImportaciones(
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<{ eliminadas: number }> {
    return this.importacion.limpiarImportaciones(usuarioId, ip);
  }

  guardarUmbral(
    gas: string,
    input: GuardarUmbralInput,
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<Umbral> {
    return new AnalisisDatosUmbrales(this.db, () =>
      this.programaId(),
    ).guardarUmbral(gas, input, usuarioId, ip);
  }

  historialUmbral(gas: string): Promise<CambioUmbral[]> {
    return new AnalisisDatosUmbrales(this.db, () =>
      this.programaId(),
    ).historialUmbral(gas);
  }

  /** HU-12: historial de configuración de todos los gases del espacio. */
  historialConfiguracion(): Promise<CambioConfiguracionGas[]> {
    return new AnalisisDatosUmbrales(this.db, () =>
      this.programaId(),
    ).historialConfiguracion();
  }

  /**
   * HU-12: deriva de cero de cada equipo y gas en el rango. Un sensor de gas
   * no mide menos de cero: una lectura bajo -tolerancia del gas es el cero
   * corrido, no gas. `negativas` cuenta todas las lecturas bajo cero para que
   * se vea cuántas deja fuera la tolerancia configurada.
   */
  async derivaCero(params: {
    desde?: string;
    hasta?: string;
  }): Promise<DerivaCeroSerie[]> {
    const programaId = await this.programaId();
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);
    const filas = await this.db.execute<{
      equipo: string;
      gas: string;
      unidad: string;
      tolerancia: number;
      lecturas: number;
      negativas: number;
      con_deriva: number;
      minimo: number | null;
      minimo_hora: unknown;
    }>(sql`
      SELECT l.equipo, l.gas,
             MODE() WITHIN GROUP (ORDER BY l.unidad) AS unidad,
             COALESCE(u.tolerancia_deriva, 0)::float8 AS tolerancia,
             COUNT(*)::int AS lecturas,
             COUNT(*) FILTER (WHERE l.valor < 0)::int AS negativas,
             COUNT(*) FILTER (WHERE l.valor < -COALESCE(u.tolerancia_deriva, 0))::int AS con_deriva,
             MIN(l.valor)::float8 AS minimo,
             to_char((ARRAY_AGG(l.fecha_local ORDER BY l.valor, l.fecha_local))[1], 'YYYY-MM-DD"T"HH24:MI:SS') AS minimo_hora
      FROM gas_lecturas l
      LEFT JOIN gas_umbrales u ON u.programa_id = l.programa_id AND u.gas = l.gas
      WHERE l.programa_id = ${programaId}
        AND NOT l.es_prueba
        AND (${desde}::timestamp IS NULL OR l.fecha_local >= ${desde}::timestamp)
        AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
      GROUP BY l.equipo, l.gas, u.tolerancia_deriva
      ORDER BY con_deriva DESC, l.equipo, l.gas
    `);
    return filas.map((f) => ({
      equipo: f.equipo,
      gas: f.gas,
      unidad: f.unidad,
      tolerancia: Number(f.tolerancia),
      lecturas: f.lecturas,
      negativas: f.negativas,
      conDeriva: f.con_deriva,
      minimo:
        f.minimo === null
          ? null
          : { valor: Number(f.minimo), hora: iso(f.minimo_hora) },
    }));
  }

  async guardarJustificacion(
    input: GuardarJustificacionInput,
    usuarioId: string | null,
  ): Promise<Justificacion> {
    return new AnalisisDatosJornada(this.db).guardarJustificacion(
      await this.programaId(),
      input,
      usuarioId,
    );
  }

  /** HU-08: las jornadas del espacio con su estado de conformidad. */
  async jornadas(params: ParamsJornadas): Promise<JornadasVeredicto> {
    return consultarJornadas(this.db, await this.programaId(), params);
  }

  async seguridad(params: ParamsSeguridad): Promise<JornadaSeguridad[]> {
    return new AnalisisDatosJornada(this.db).seguridad(
      await this.programaId(),
      params,
    );
  }

  async alarmasRango(params: ParamsAlarmasRango): Promise<AlarmasRango> {
    return new AnalisisDatosJornada(this.db).alarmasRango(
      await this.programaId(),
      params,
    );
  }

  async guardarJustificacionAlarma(
    input: GuardarJustificacionAlarmaInput,
    usuarioId: string | null,
  ): Promise<JustificacionAlarma> {
    return new AnalisisDatosJornada(this.db).guardarJustificacionAlarma(
      await this.programaId(),
      input,
      usuarioId,
    );
  }

  async guardarRegistroSeguridad(
    input: GuardarRegistroSeguridadInput,
    usuarioId: string | null,
  ): Promise<RegistroSeguridad> {
    return new AnalisisDatosJornada(this.db).guardarRegistroSeguridad(
      await this.programaId(),
      input,
      usuarioId,
    );
  }

  async serie(params: ParamsSerie): Promise<Serie> {
    return consultarSerie(this.db, await this.programaId(), params);
  }
}
