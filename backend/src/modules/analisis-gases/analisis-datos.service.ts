import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { programaActual } from '../../common/programa-contexto';
import { consultarDetectores, guardarDetector } from './detectores';
import { DetectoresImportacion } from './importacion/detectores-importacion';
import {
  rangoFlota,
  sqlFlota,
  motivosFlota,
  type ParamsFlota,
} from './flota-gases';
import { sqlAlarmas } from './jornadas/analisis-datos-alarmas';
import type { ConsultaAgrupacionJornadas } from './jornadas/agrupacion-jornadas';
import type {
  JornadasVeredicto,
  ParamsJornadas,
} from './jornadas/analisis-datos-veredicto';
import type { ProgramaPeticion } from './programa-peticion';
import {
  ImportacionGasesService,
  type ArchivoSubido,
} from './importacion/importacion.service';
import { ExposicionRepositorio } from './exposicion/exposicion.repositorio';
import { JornadasGasesService } from './jornadas/jornadas.service';
import { UmbralesGasesService } from './umbrales/umbrales.service';
import type {
  AlarmasRango,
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
  ParamsAlarmasRango,
  ParamsSerie,
  ParamsSeguridad,
  RegistroSeguridad,
  ResultadoImportacion,
  ResultadoLoteImportacion,
  Resumen,
  RevisionCadencia,
  Serie,
  Umbral,
} from './analisis-datos.contrato';

/**
 * Módulo "Análisis de datos" de gases (HT-09). Este servicio es la fachada que
 * usa el controlador: resuelve el espacio de la petición y reparte el trabajo
 * entre los servicios del módulo, uno por área:
 *
 * - `importacion/`: un parser por marca (`parsers/`, hoy Blackline y Crowcon),
 *   el juego obligatorio, la identificación del detector y lo guardado.
 * - `exposicion/`: la serie en la malla de 5 min, STEL, TWA y su jornada; el
 *   cálculo (`exposicion.service`) no toca la base, la lee el repositorio.
 * - `jornadas/`: veredicto, alarmas por rango y registro de seguridad.
 * - `umbrales/`: límites, su historial y la deriva de cero.
 * - `reporte/` y `asistente/`: el PDF y el asistente IA, que leen de aquí.
 *
 * Aquí quedan solo el catálogo de detectores y la flota (HU-22/HU-23), que son
 * consultas directas, y el resumen, que junta importación y umbrales.
 * `analisis-datos.contrato.ts` define los tipos del API, compartidos con el
 * frontend.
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
 * (el programa de la petición, o el demo que se tenga abierto). Solo
 * `programaId()` lo calcula; los servicios lo reciben como `ProgramaPeticion`.
 */

// Lo que otros módulos y los libros de QA importan desde aquí. El servicio
// sigue siendo la puerta de entrada del módulo para no tocar a quien lo usa.
export type * from './analisis-datos.contrato';
export type { FilaAlarma } from './jornadas/analisis-datos-alarmas';
export type { FilaJornadaExposicion } from './exposicion/analisis-datos-jornada-twa';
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
} from './jornadas/analisis-datos-alarmas';
export { desordenEvacuacion } from './jornadas/analisis-datos-jornada';
export { incoherenciaDeLimites } from './umbrales/analisis-datos-umbrales';
export {
  JORNADA_NORMA_H,
  horasJornada,
  horasReparto,
  twaDia,
  factorJornada,
  mapJornadaExposicion,
  sqlTwaAcumulado,
  sqlLimiteTwaJornada,
} from './exposicion/analisis-datos-jornada-twa';
export {
  STEL_MIN,
  cteIntervalos,
  sqlHoras,
  sqlExposicion,
} from './exposicion/analisis-datos-serie';
export {
  EXPORTS_OBLIGATORIOS_BLACKLINE,
  faltantesBlackline,
  faltantesObligatorios,
} from './importacion/analisis-datos-cobertura';

/** Los servicios por área que la fachada reparte. */
interface ServiciosGases {
  importacion: ImportacionGasesService;
  exposicion: ExposicionRepositorio;
  jornadas: JornadasGasesService;
  umbrales: UmbralesGasesService;
}

type Db = PostgresJsDatabase<typeof schema>;

const FABRICAS: { [K in keyof ServiciosGases]: (db: Db) => ServiciosGases[K] } =
  {
    importacion: (db) => new ImportacionGasesService(db),
    exposicion: (db) => new ExposicionRepositorio(db),
    jornadas: (db) => new JornadasGasesService(db),
    umbrales: (db) => new UmbralesGasesService(db),
  };

@Injectable()
export class AnalisisDatosService {
  private readonly inyectados: Partial<ServiciosGases>;
  private servicios?: Partial<ServiciosGases>;

  constructor(
    @Inject(DB) private readonly db: Db,
    importacion?: ImportacionGasesService,
    exposicion?: ExposicionRepositorio,
    jornadas?: JornadasGasesService,
    umbrales?: UmbralesGasesService,
  ) {
    this.inyectados = { importacion, exposicion, jornadas, umbrales };
  }

  /**
   * En la aplicación los servicios llegan inyectados. Las pruebas arman la
   * fachada con `new AnalisisDatosService(db)` o con
   * `Object.create(AnalisisDatosService.prototype)` y solo `db` y
   * `programaId`; para ellas cada servicio se crea la primera vez sobre ese
   * `db` y se reutiliza.
   */
  private servicio<K extends keyof ServiciosGases>(k: K): ServiciosGases[K] {
    const servicios = (this.servicios ??= { ...this.inyectados });
    return (servicios[k] ??= FABRICAS[k](this.db));
  }

  private get importacion(): ImportacionGasesService {
    return this.servicio('importacion');
  }
  private get exposicion(): ExposicionRepositorio {
    return this.servicio('exposicion');
  }
  private get jornadasGases(): JornadasGasesService {
    return this.servicio('jornadas');
  }
  private get umbrales(): UmbralesGasesService {
    return this.servicio('umbrales');
  }

  /** El espacio de la petición, para los servicios: se pide cuando lo necesitan. */
  private get programa(): ProgramaPeticion {
    return () => this.programaId();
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

  // ── Detectores y flota ─────────────────────────────────────────────────────

  async detectores() {
    return consultarDetectores(this.db, await this.programaId());
  }
  desactivarDetectorDuplicado(id: string, usuarioId: string | null) {
    return new DetectoresImportacion(this.db).desactivarDuplicado(
      id,
      usuarioId,
    );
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
        gas: f.gas_alarma ?? f.gases[0] ?? '',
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
      this.importacion.listarImportaciones(programaId),
      this.importacion.seriesDisponibles(programaId),
      this.umbrales.listar(programaId),
    ]);
    return { importaciones, series, umbrales };
  }

  // ── Importación ────────────────────────────────────────────────────────────

  importar(
    buffer: Buffer,
    nombreArchivo: string,
    usuarioId: string | null,
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ): Promise<ResultadoImportacion> {
    return this.importacion.importar(
      this.programa,
      buffer,
      nombreArchivo,
      usuarioId,
      confirmarCadencia,
      detectores,
    );
  }

  revisarDetectores(archivos: ArchivoSubido[]) {
    return this.importacion.revisarDetectores(archivos);
  }

  previsualizarLote(
    archivos: ArchivoSubido[],
    detectores?: EleccionDetector[],
  ): Promise<RevisionCadencia> {
    return this.importacion.previsualizarLote(archivos, detectores);
  }

  importarLote(
    archivos: ArchivoSubido[],
    usuarioId: string | null,
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ): Promise<ResultadoLoteImportacion> {
    return this.importacion.importarLote(
      this.programa,
      archivos,
      usuarioId,
      confirmarCadencia,
      detectores,
    );
  }

  cobertura(): Promise<Cobertura> {
    return this.importacion.cobertura(this.programa);
  }

  descargarOriginal(id: string) {
    return this.importacion.descargarOriginal(this.programa, id);
  }

  historialImportaciones() {
    return this.importacion.historialImportaciones(this.programa);
  }

  eliminarImportacion(
    id: string,
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<void> {
    return this.importacion.eliminarImportacion(
      this.programa,
      id,
      usuarioId,
      ip,
    );
  }

  limpiarImportaciones(
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<{ eliminadas: number }> {
    return this.importacion.limpiarImportaciones(this.programa, usuarioId, ip);
  }

  // ── Exposición ─────────────────────────────────────────────────────────────

  serie(params: ParamsSerie): Promise<Serie> {
    return this.exposicion.serie(this.programa, params);
  }

  estadoGases(params: {
    equipo: string;
    desde?: string;
    hasta?: string;
  }): Promise<EstadoGas[]> {
    return this.exposicion.estadoGases(this.programa, params);
  }

  // ── Umbrales ───────────────────────────────────────────────────────────────

  guardarUmbral(
    gas: string,
    input: GuardarUmbralInput,
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<Umbral> {
    return this.umbrales.guardarUmbral(
      this.programa,
      gas,
      input,
      usuarioId,
      ip,
    );
  }

  historialUmbral(gas: string): Promise<CambioUmbral[]> {
    return this.umbrales.historialUmbral(this.programa, gas);
  }

  /** HU-12: historial de configuración de todos los gases del espacio. */
  historialConfiguracion(): Promise<CambioConfiguracionGas[]> {
    return this.umbrales.historialConfiguracion(this.programa);
  }

  /** HU-12: deriva de cero de cada equipo y gas en el rango. */
  derivaCero(params: {
    desde?: string;
    hasta?: string;
  }): Promise<DerivaCeroSerie[]> {
    return this.umbrales.derivaCero(this.programa, params);
  }

  // ── Jornadas ───────────────────────────────────────────────────────────────

  /** HU-08: las jornadas del espacio con su estado de conformidad. */
  jornadas(params: ParamsJornadas): Promise<JornadasVeredicto> {
    return this.jornadasGases.jornadas(this.programa, params);
  }

  jornadasAgrupadas(params: ConsultaAgrupacionJornadas) {
    return this.jornadasGases.agrupadas(this.programa, params);
  }

  seguridad(params: ParamsSeguridad): Promise<JornadaSeguridad[]> {
    return this.jornadasGases.seguridad(this.programa, params);
  }

  alarmasRango(params: ParamsAlarmasRango): Promise<AlarmasRango> {
    return this.jornadasGases.alarmasRango(this.programa, params);
  }

  guardarJustificacion(
    input: GuardarJustificacionInput,
    usuarioId: string | null,
  ): Promise<Justificacion> {
    return this.jornadasGases.guardarJustificacion(
      this.programa,
      input,
      usuarioId,
    );
  }

  guardarJustificacionAlarma(
    input: GuardarJustificacionAlarmaInput,
    usuarioId: string | null,
  ): Promise<JustificacionAlarma> {
    return this.jornadasGases.guardarJustificacionAlarma(
      this.programa,
      input,
      usuarioId,
    );
  }

  guardarRegistroSeguridad(
    input: GuardarRegistroSeguridadInput,
    usuarioId: string | null,
  ): Promise<RegistroSeguridad> {
    return this.jornadasGases.guardarRegistroSeguridad(
      this.programa,
      input,
      usuarioId,
    );
  }
}
