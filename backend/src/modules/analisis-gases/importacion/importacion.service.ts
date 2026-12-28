import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { filtroPrograma } from '../../../common/programa-contexto';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import {
  gasArchivosOriginales,
  gasImportaciones,
  gasLecturas,
} from '../../../db/schema/monitoreo';
import { DB } from '../../../db/tokens';
import { comoPlataforma } from '../../../db/contexto-rls';
import { revisarCadencia } from '../calidad-medicion';
import { iso } from '../analisis-datos-valores';
import type { ProgramaPeticion } from '../programa-peticion';
import { claveDeSerie, DetectoresImportacion } from './detectores-importacion';
import type { ResultadoParseo } from './parsers/analisis-datos-parser';
import {
  hashLectura,
  serieDetector,
} from './parsers/analisis-datos-parseo-comun';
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
  AlertaImportacion,
  ArchivoLote,
  Cobertura,
  EleccionDetector,
  Importacion,
  LimiteEquipoImportado,
  OrigenLecturas,
  ResultadoImportacion,
  ResultadoLoteImportacion,
  RevisionCadencia,
  SerieDisponible,
} from '../analisis-datos.contrato';

/** Un archivo tal como llega del formulario. */
export interface ArchivoSubido {
  buffer: Buffer;
  nombreArchivo: string;
}

/** Un archivo del lote ya leído, o el motivo por el que no se pudo leer. */
interface ArchivoDelLote {
  nombreArchivo: string;
  leido: ArchivoLeido | null;
  error: string | null;
}

/** Tipo y equipos de un archivo leído, para exigir el juego completo por equipo. */
function obligatoriosDe(
  r: ResultadoParseo,
  series = new Map<string, string>(),
) {
  const identificadas = equipos(r.filas).map((serie) => {
    const clave = claveDeSerie(serie);
    if (!series.has(clave)) series.set(clave, serie);
    return series.get(clave)!;
  });
  return { tipo: r.tipo, equipos: [...new Set(identificadas)] };
}

/** Al arrancar no hay petición: lo que se haga entonces no puede pedir espacio. */
const sinPrograma: ProgramaPeticion = () =>
  Promise.reject(new Error('Sin espacio: la tarea de arranque es global.'));

/**
 * Importación de los exports de los detectores (HT-09): leer cada archivo con
 * el parser de su marca (`parsers/`), exigir el juego obligatorio, identificar
 * el detector, guardar lecturas y original, y decir qué falta. También el
 * historial y el borrado de importaciones.
 *
 * Lo que guarda vive en `AnalisisDatosImportacion` (HT-88); este servicio es
 * el que el módulo inyecta y el que ordena los pasos de un lote.
 */
@Injectable()
export class ImportacionGasesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ImportacionGasesService.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  private almacen(programa: ProgramaPeticion): AnalisisDatosImportacion {
    return new AnalisisDatosImportacion(this.db, programa, (programaId) =>
      this.seriesDisponibles(programaId),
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

  /**
   * Marca como prueba la cola del bump: en un programa y sus equipos, o en
   * todos con `null` (lo que hace el arranque). Devuelve los hashes marcados.
   */
  marcarColaDeBump(
    programaId: string | null,
    equiposLote: string[] | null,
  ): Promise<Set<string>> {
    return this.almacen(sinPrograma).marcarColaDeBump(programaId, equiposLote);
  }

  // ── Lo importado ───────────────────────────────────────────────────────────

  async listarImportaciones(programaId: string): Promise<Importacion[]> {
    const filas = await this.db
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
      .orderBy(desc(gasImportaciones.createdAt));
    return filas.map((i) =>
      mapImportacion(
        i.importacion,
        i.sha256 !== null && i.tamanoBytes !== null
          ? { sha256: i.sha256, tamanoBytes: i.tamanoBytes }
          : null,
      ),
    );
  }

  async seriesDisponibles(programaId: string): Promise<SerieDisponible[]> {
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

  /**
   * Qué aporte tiene cubierto el programa con todo lo importado y qué le
   * falta. Se mira sobre el histórico, no sobre el último lote: subir hoy el
   * Device Log y mañana el largo deja el conjunto completo igual.
   */
  async cobertura(programa: ProgramaPeticion): Promise<Cobertura> {
    const programaId = await programa();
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

  // ── Leer y guardar ─────────────────────────────────────────────────────────

  /** Parsea sin tocar la base: el lote valida el juego completo antes de guardar. */
  leerArchivo(buffer: Buffer, nombreArchivo: string): Promise<ArchivoLeido> {
    return this.almacen(sinPrograma).leerArchivo(buffer, nombreArchivo);
  }

  guardarArchivo(
    programa: ProgramaPeticion,
    leido: ArchivoLeido,
    nombreArchivo: string,
    usuarioId: string | null,
  ): Promise<ResultadoImportacion> {
    return this.almacen(programa).guardarArchivo(
      leido,
      nombreArchivo,
      usuarioId,
    );
  }

  /**
   * Un archivo suelto. Solo sirve para Crowcon: un export de Blackline por sí
   * solo nunca completa el juego obligatorio, así que se rechaza con el mismo
   * mensaje que el lote incompleto.
   */
  async importar(
    programa: ProgramaPeticion,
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
    return this.guardarArchivo(programa, leido, nombreArchivo, usuarioId);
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
   * Los archivos que solo traen eventos de mantenimiento quedan fuera del
   * juego obligatorio y se pueden importar por separado.
   * Completo el juego, un archivo que falle —p. ej. un opcional ilegible— no
   * tumba el resto: se anota su error y se sigue.
   */
  private async leerLote(archivos: ArchivoSubido[]): Promise<ArchivoDelLote[]> {
    if (archivos.length === 0)
      throw new BadRequestException('No llegó ningún archivo.');

    const leidos: ArchivoDelLote[] = [];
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
    const series = new Map<string, string>();
    const faltan = mensajeFaltantes(
      leidos.flatMap((l) => (l.leido ? [obligatoriosDe(l.leido, series)] : [])),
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

  private revisionCadencia(leidos: ArchivoDelLote[]): RevisionCadencia {
    return revisarCadencia(
      leidos
        .filter((a) => a.leido?.comprobarCadencia)
        .map((a) => ({
          nombreArchivo: a.nombreArchivo,
          filas: a.leido!.filas,
        })),
    );
  }

  async revisarDetectores(archivos: ArchivoSubido[]) {
    return new DetectoresImportacion(this.db).revisar(
      await this.leerLote(archivos),
    );
  }

  private async identificarDetectores(
    leidos: ArchivoDelLote[],
    detectores: EleccionDetector[],
  ) {
    const plan = await new DetectoresImportacion(this.db).planificar(
      leidos,
      detectores,
    );
    for (const [indice, a] of leidos.entries()) {
      if (!a.leido) continue;
      const asignaciones = plan.filter((p) => p.indice === indice);
      const serieAsignada = (equipo: string) => {
        const serie = claveDeSerie(serieDetector(equipo));
        const asignacion = asignaciones.find(
          (p) => p.anterior === null || claveDeSerie(p.anterior) === serie,
        );
        if (!asignacion)
          throw new BadRequestException(
            'No se pudo identificar el detector de todas las lecturas y eventos.',
          );
        return asignacion;
      };
      // CP-464: una misma importación puede mezclar lecturas ya guardadas
      // en distintas variantes y mediciones nuevas. Priorizar la serie activa.
      const candidatos = new Set<string>();
      const opciones = a.leido.filas.map((f) => {
        const { numeroSerie, seriesConHistorial } = serieAsignada(f.equipo);
        return [numeroSerie, ...(seriesConHistorial ?? [])].map((equipo) => {
          const hash = hashLectura(
            f.gas,
            equipo,
            f.fechaLocal,
            f.valor,
            f.unidad,
          );
          if (seriesConHistorial) candidatos.add(hash);
          return { equipo, hash };
        });
      });
      const hashes = [...candidatos];
      const existentes = new Set<string>();
      for (let i = 0; i < hashes.length; i += 2000) {
        const guardadas = await this.db
          .select({ hash: gasLecturas.hash })
          .from(gasLecturas)
          .where(
            and(
              filtroPrograma(gasLecturas.programaId),
              eq(gasLecturas.origen, a.leido.origen),
              inArray(gasLecturas.hash, hashes.slice(i, i + 2000)),
            ),
          );
        for (const fila of guardadas) existentes.add(fila.hash);
      }
      a.leido.filas = a.leido.filas.map((f, i) => ({
        ...f,
        ...(opciones[i].find((o) => existentes.has(o.hash)) ?? opciones[i][0]),
      }));
      a.leido.eventosDetectores = a.leido.eventosDetectores?.map((evento) => ({
        ...evento,
        equipo: serieAsignada(evento.equipo).numeroSerie,
      }));
      a.leido.detectoresNuevos = asignaciones.flatMap((p) =>
        p.nuevo ? [p.nuevo] : [],
      );
    }
  }

  async previsualizarLote(
    archivos: ArchivoSubido[],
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
    programa: ProgramaPeticion,
    archivos: ArchivoSubido[],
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
    const conBump = (l: ArchivoDelLote) =>
      l.leido?.filas.some((f) => f.esPrueba) ? 0 : 1;
    for (const a of [...leidos].sort((x, y) => conBump(x) - conBump(y))) {
      try {
        if (!a.leido)
          throw new BadRequestException(
            a.error ?? 'No se pudo leer el archivo.',
          );
        const r = await this.guardarArchivo(
          programa,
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
      series: await this.seriesDisponibles(await programa()),
      limitesEquipo: fusionarLimitesEquipo(limitesEquipo),
      cobertura: await this.cobertura(programa),
    };
  }

  // ── Originales e historial ─────────────────────────────────────────────────

  descargarOriginal(programa: ProgramaPeticion, id: string) {
    return this.almacen(programa).descargarOriginal(id);
  }

  historialImportaciones(programa: ProgramaPeticion) {
    return this.almacen(programa).historialImportaciones();
  }

  eliminarImportacion(
    programa: ProgramaPeticion,
    id: string,
    usuarioId: string | null,
    ip: string | null,
  ): Promise<void> {
    return this.almacen(programa).eliminarImportacion(id, usuarioId, ip);
  }

  limpiarImportaciones(
    programa: ProgramaPeticion,
    usuarioId: string | null,
    ip: string | null,
  ): Promise<{ eliminadas: number }> {
    return this.almacen(programa).limpiarImportaciones(usuarioId, ip);
  }
}
