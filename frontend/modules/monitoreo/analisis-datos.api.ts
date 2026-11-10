import { apiFetch } from "@/lib/api";
import { descargar } from "./export.api";

// Espejo de `backend/src/modules/monitoreo/analisis-datos.service.ts`.
// Todas las fechas son wall-clock del detector (`YYYY-MM-DDTHH:mm:ss`, sin zona).

/**
 * Los tres niveles de SSOst0026 §6.1.5.A: `limiteInferior`/`limiteSuperior`
 * son la alarma baja (punto de ajuste donde se actúa), `evacuacion` es la
 * alarma alta (se retira a quien no lleva EPP para quedarse) y `holgura` es
 * un aviso previo que no sale de la norma.
 */
export interface Umbral {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  holgura: number | null;
  stel: number | null;
  twa: number | null;
  /** Cambio de promedio entre horas a partir del cual se marca una inflexión. */
  umbralCambio: number;
  /** HU-12: lecturas por debajo de -toleranciaDeriva cuentan como deriva de cero. */
  toleranciaDeriva: number;
  /** De dónde salen los valores mientras nadie los haya cambiado. */
  fuenteNorma: string | null;
  /** Lo que declara el export del detector. Se muestra, no se aplica. */
  equipo: UmbralEquipo | null;
  /** La tabla del estándar para el gas, aunque se hayan editado los vigentes. */
  norma: UmbralNorma | null;
}

/** Valores de SSOst0026 §6.1.5.A (o de la config. de detectores, para LEL). */
export interface UmbralNorma {
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  stel: number | null;
  twa: number | null;
  fuente: string;
}

/**
 * Límites tal como vienen en el export de Blackline. Sus "Low/High Limit" son
 * límites de exposición mal etiquetados (el "High" coincide con el "TWA
 * Limit"), así que se enseñan al lado de los vigentes y el ingeniero decide.
 */
export interface UmbralEquipo {
  limiteInferior: number | null;
  limiteSuperior: number | null;
  stel: number | null;
  twa: number | null;
  /** "Over Limit": holgura por encima del límite que el equipo tolera. */
  sobreLimite: number | null;
  /** Archivo del que salieron. */
  fuente: string | null;
  vistoEn: string | null;
}

/** De qué detector viene el export. */
export type OrigenLecturas = "blackline" | "crowcon";

/** Cuál de los exports de la consola era el archivo. Se reconoce por columnas. */
export type TipoExport =
  | "device-log"
  | "device-report"
  | "largo"
  | "pivot-promedio"
  | "pivot-twa"
  | "crowcon"
  | "desconocido";

/** Qué cubre cada export. Es lo que compara el checklist de cobertura. */
export type AporteExport = "lecturas" | "eventos" | "exposicion" | "limites";

export interface Importacion {
  id: string;
  nombreArchivo: string;
  origen: OrigenLecturas;
  tipoExport: TipoExport;
  filasTotal: number;
  filasImportadas: number;
  filasDuplicadas: number;
  filasOmitidas: number;
  desde: string | null;
  hasta: string | null;
  createdAt: string;
  originalDisponible: boolean;
  originalSha256: string | null;
  originalTamanoBytes: number | null;
}

export interface SerieDisponible {
  equipo: string;
  origen: OrigenLecturas;
  usuario: string | null;
  gas: string;
  unidad: string;
  lecturas: number;
  desde: string;
  hasta: string;
  negativas: number;
}

export interface Resumen {
  importaciones: Importacion[];
  series: SerieDisponible[];
  umbrales: Umbral[];
}

export interface HoraAgregada {
  hora: string;
  /** Lecturas crudas dentro de la hora. */
  lecturas: number;
  /** Intervalos de 5 min con dato (de `puntosPorHora`). */
  intervalos: number;
  /** `intervalos × cadenciaMin`. */
  coberturaMin: number;
  /** Hora de reloj de la primera y la última lectura de la hora (`HH:MM`). */
  primeraLectura: string | null;
  ultimaLectura: string | null;
  minimo: number | null;
  promedio: number | null;
  maximo: number | null;
  cambio: number | null;
  horasDesdeAnterior: number | null;
  fueraLimite: boolean;
  inflexion: boolean;
  /** Nota de lo ocurrido en la hora, registrada desde la tabla. */
  justificacion: string | null;
}

export interface GuardarJustificacionInput {
  equipo: string;
  gas: string;
  /** Inicio de la hora: `YYYY-MM-DDTHH:00:00`. */
  hora: string;
  /** Vacío = borrar. */
  texto: string;
}

export interface Justificacion {
  equipo: string;
  gas: string;
  hora: string;
  texto: string | null;
}

export interface Exposicion {
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
  stel: {
    valor: number;
    inicio: string;
    coberturaMin: number;
    confiable: boolean;
  } | null;
  twa: {
    valor: number;
    fecha: string;
    coberturaMin: number;
    confiable: boolean;
  } | null;
  aplicaExposicion: boolean;
  lecturas: number;
  negativas: number;
  coberturaMin: number;
  periodoMin: number;
}

export interface CalidadMedicion {
  indicadoresDisponibles: boolean;
  intervaloMin: number;
  periodoMin: number;
  coberturaMedidaMin: number;
  cadenciaMin: number | null;
  cadenciaMaxMin: number;
  cadenciaAdecuada: boolean;
  motivos: string[];
}

export interface RevisionCadencia {
  requiereConfirmacion: boolean;
  advertencias: Array<{
    archivo: string;
    equipo: string;
    gas: string;
    fecha: string;
    cadenciaMin: number;
    cadenciaMaxMin: number;
  }>;
}

/**
 * Un bloque de la malla de análisis de `cadenciaMin`.
 *
 * Lleva los extremos además del promedio porque el detector no muestrea cada
 * 5 min: ese es su ritmo en reposo, y durante una alarma baja a una lectura
 * cada 10 s. Un cruce de límite puede caber entero dentro de un bloque y
 * desaparecer al promediarlo —el 2026-08-24, catorce segundos de O₂ a
 * 19.5 %vol en un bloque cuyo promedio es 19.74—, así que lo que decide si el
 * bloque sale marcado es `min`/`max`, no `v`.
 */
export interface BloqueMalla {
  /** Inicio del bloque, `YYYY-MM-DDTHH:mm:ss`. */
  t: string;
  /** Promedio del bloque; `null` = bloque sin ninguna lectura. */
  v: number | null;
  /** Lectura más baja y más alta que cayeron dentro del bloque. */
  min: number | null;
  max: number | null;
  /** Instante exacto de esas dos lecturas. */
  tMin: string | null;
  tMax: string | null;
  /** Cuántas lecturas crudas se promediaron. */
  lecturas: number;
}

export interface Serie {
  detector?: Detector | null;
  jornadas?: JornadaExposicion[];
  calidad?: CalidadMedicion;
  equipo: string;
  origen: OrigenLecturas;
  gas: string;
  unidad: string;
  umbral: Umbral;
  /** Malla de análisis (min): 5 para cualquier origen. */
  cadenciaMin: number;
  puntosPorHora: number;
  horas: HoraAgregada[];
  exposicion: Exposicion;
  /** Serie en la malla de `cadenciaMin`, un bloque por intervalo. */
  intervalos: BloqueMalla[];
  puntos: Array<[string, number]>;
  puntosTotales: number;
  /**
   * Media móvil de 15 min alineada con `puntos`. Es el STEL en los gases que
   * se evalúan por exposición; en O₂ y LEL, solo el suavizado de la tendencia.
   */
  media15: Array<[string, number]>;
  /**
   * Cómo se acumula la jornada: dosis repartida sobre `jornadaHoras` (`twa`),
   * o el peor valor visto hasta ese instante (`minimo` en O₂, `maximo` en LEL).
   */
  acumulado: Array<[string, number]>;
  tipoAcumulado: "twa" | "minimo" | "maximo";
  /** Lo que de verdad duró el periodo medido, en minutos. */
  jornadaMin: number;
  /** Horas de la jornada del TWA tal cual vienen en el Excel, de la primera a la última lectura. */
  jornadaHoras: number;
  /** Horas entre las que se dividió la dosis: `jornadaHoras`, pero nunca menos de 8. */
  horasReparto: number;
  /** Factor de Brief & Scala aplicado al límite de TWA; 1 = sin ajustar. */
  factorJornada: number;
  /** El TWA configurado para el programa, antes de ajustarlo al turno; `umbral.twa` ya va ajustado. */
  twaNorma: number | null;
  /** Lo que registró el propio detector: alarmas, calibración, encendido. */
  eventos: Array<{
    t: string;
    evento: string;
    valor: number;
    esPrueba: boolean;
  }>;
  /**
   * Tramos de cadencia alta (≤ 15 s entre lecturas), por alarma o por rastreo
   * GPS en movimiento: es donde el gráfico tiene detalle de segundos.
   */
  rafagas: Array<{ inicio: string; fin: string; lecturas: number }>;
  /**
   * Tramos de más de 10 min sin ninguna lectura. `apagado` = empieza con el
   * "Logged off" del equipo; si no, estuvo encendido y no grabó (sin señal).
   */
  huecos: Hueco[];
  /**
   * Huecos de un archivo suelto que otro archivo cubre: en la serie combinada
   * no son hueco. P. ej. el Device Log deja tramos de 10-30 min que el
   * STEL.xlsx rellena cada 5 min.
   */
  huecosCubiertos: HuecoCubierto[];
  /** Qué aportó cada archivo importado a esta serie. */
  fuentes: FuenteSerie[];
  /** Una curva de lecturas crudas por archivo; `null` si no se pidió comparar. */
  comparacion: CurvaFuente[] | null;
}

export interface JornadaExposicion {
  fecha: string;
  inicio: string;
  fin: string;
  lecturas: number;
  jornadaMin: number;
  jornadaHoras: number;
  horasReparto: number;
  coberturaMin: number;
  factorJornada: number;
  limiteTwaBase: number | null;
  limiteTwa: number | null;
  twa: number | null;
  porcentajeDelLimite: number | null;
  confiable: boolean;
  aplicaExposicion: boolean;
  motivo: string | null;
  calidad: CalidadMedicion;
}

export interface Hueco {
  /** Última lectura antes del silencio. */
  inicio: string;
  /** Primera lectura después. */
  fin: string;
  minutos: number;
  apagado: boolean;
}

export interface HuecoCubierto {
  archivo: string;
  inicio: string;
  fin: string;
  minutos: number;
  /** Los archivos que sí traen lecturas en ese tramo. */
  cubiertoPor: string[];
}

/**
 * Presencia de un archivo en la serie. Los exports de Blackline se solapan, así
 * que lo que distingue a uno no es cuántas lecturas trae sino cuáles trae solo
 * él y cada cuánto muestrea.
 */
export interface FuenteSerie {
  importacionId: string;
  nombreArchivo: string;
  origen: OrigenLecturas;
  lecturas: number;
  /** Las que no están en ningún otro archivo: lo que se perdería al borrarlo. */
  exclusivas: number;
  desde: string | null;
  hasta: string | null;
  /** Mediana del salto entre lecturas (s): 60 delata al pivot por minuto. */
  intervaloMedianoSeg: number | null;
}

export interface CurvaFuente {
  importacionId: string;
  puntos: Array<[string, number]>;
}

export interface ParamsSerie {
  equipo: string;
  gas: string;
  desde?: string;
  hasta?: string;
  /** Trae además una curva por archivo de origen. */
  comparar?: boolean;
}

/** Límites y fuente aprobada para el programa activo. */
export type GuardarUmbralInput = Omit<
  Umbral,
  "gas" | "unidad" | "equipo" | "norma" | "fuenteNorma"
> & { fuenteNorma?: string | null };

const BASE = "/monitoreo/analisis-datos";

export function obtenerResumen(): Promise<Resumen> {
  return apiFetch<Resumen>(`${BASE}/resumen`);
}

export function obtenerSerie(params: ParamsSerie): Promise<Serie> {
  const q = new URLSearchParams({ equipo: params.equipo, gas: params.gas });
  if (params.desde) q.set("desde", params.desde);
  if (params.hasta) q.set("hasta", params.hasta);
  if (params.comparar) q.set("comparar", "1");
  return apiFetch<Serie>(`${BASE}/serie?${q.toString()}`);
}

export interface EstadoGas {
  gas: string;
  unidad: string;
  horasConDatos: number;
  horasFuera: number;
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
}

export function obtenerEstadoGases(params: {
  equipo: string;
  desde?: string;
  hasta?: string;
}): Promise<EstadoGas[]> {
  const q = new URLSearchParams({ equipo: params.equipo });
  if (params.desde) q.set("desde", params.desde);
  if (params.hasta) q.set("hasta", params.hasta);
  return apiFetch<EstadoGas[]>(`${BASE}/estado-gases?${q.toString()}`);
}

/** Serie del archivo recién importado con lecturas fuera de los límites del gas. */
export interface AlertaImportacion {
  equipo: string;
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  bajoLimite: number;
  sobreLimite: number;
  minimo: { valor: number; hora: string };
  maximo: { valor: number; hora: string };
  desde: string;
  hasta: string;
}

export interface ResultadoImportacion {
  importacion: Importacion;
  series: SerieDisponible[];
  alertas: AlertaImportacion[];
  /** Límites que el archivo declaraba, guardados como "lo que dice el equipo". */
  limitesEquipo: LimiteEquipoImportado[];
  /** Por qué un archivo válido no dejó lecturas (los pivots de la consola). */
  nota: string | null;
}

/** Subida de varios archivos de una jornada en una sola operación. */
export interface ResultadoLoteImportacion {
  archivos: ArchivoLote[];
  /** Excedencias de todo el lote, ya fusionadas por equipo + gas. */
  alertas: AlertaImportacion[];
  series: SerieDisponible[];
  limitesEquipo: LimiteEquipoImportado[];
  cobertura: Cobertura;
}

export interface ArchivoLote {
  nombreArchivo: string;
  importacion: Importacion | null;
  tipoExport: TipoExport;
  nota: string | null;
  error: string | null;
}

/** Qué cubre lo importado y qué falta. Informativo: nunca bloquea la subida. */
/**
 * Un equipo al que le falta alguno de los tres exports obligatorios de
 * Blackline, mirando todo lo importado. No es lo mismo que un aporte sin
 * cubrir: el Device Log y el Device Report aportan los dos lo mismo, así que
 * con uno solo el checklist de aportes sale entero y aun así se han perdido
 * las lecturas que solo traía el otro.
 */
export interface JornadaIncompleta {
  /** `null` solo si no hay ninguna lectura a la que atribuir el hueco. */
  equipo: string | null;
  faltan: TipoExport[];
  /** Los que faltan, con el nombre que les da la consola de Blackline. */
  nombres: string[];
}

export interface Cobertura {
  origen: OrigenLecturas;
  cubierto: AporteExport[];
  falta: AporteExport[];
  /** Vacío es lo normal. Con algo dentro, lo importado no está completo. */
  jornadasIncompletas: JornadaIncompleta[];
}

export interface LimiteEquipoImportado {
  gas: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  stel: number | null;
  twa: number | null;
  sobreLimite: number | null;
}

export function importarExcel(archivo: File): Promise<ResultadoImportacion> {
  const fd = new FormData();
  fd.append("archivo", archivo);
  return apiFetch(`${BASE}/importar`, {
    method: "POST",
    body: fd,
    isFormData: true,
  });
}

/**
 * Sube varios archivos de una jornada de una vez. Es la vía normal en
 * Blackline, que exporta cinco archivos del mismo turno: de uno en uno se
 * abrían cinco avisos seguidos contando la misma excedencia.
 */
export function importarLote(
  archivos: File[],
  confirmarCadencia = false,
  detectores: EleccionDetector[] = [],
): Promise<ResultadoLoteImportacion> {
  const fd = new FormData();
  for (const a of archivos) fd.append("archivos", a);
  fd.append("confirmarCadencia", String(confirmarCadencia));
  fd.append("detectores", JSON.stringify(detectores));
  return apiFetch(`${BASE}/importar-lote`, {
    method: "POST",
    body: fd,
    isFormData: true,
  });
}

/** Examina el lote sin persistir archivos ni lecturas. */
export function revisarCadenciaImportacion(
  archivos: File[],
  detectores: EleccionDetector[] = [],
): Promise<RevisionCadencia> {
  const fd = new FormData();
  for (const archivo of archivos) fd.append("archivos", archivo);
  fd.append("previsualizar", "true");
  fd.append("detectores", JSON.stringify(detectores));
  return apiFetch(`${BASE}/importar-lote`, {
    method: "POST",
    body: fd,
    isFormData: true,
  });
}

export interface EleccionDetector {
  clave: string;
  equipoId?: string;
  numeroSerie?: string;
  registrar?: boolean;
}
export interface DetectorCatalogo {
  id: string;
  numeroSerie: string;
  marca: string | null;
  nombreModelo: string | null;
  activo: boolean;
}
export interface RevisionDetectores {
  catalogo: DetectorCatalogo[];
  pendientes: Array<{
    clave: string;
    origen: OrigenLecturas;
    numeroSerie: string | null;
    archivos: string[];
  }>;
}
export function revisarDetectoresImportacion(
  archivos: File[],
): Promise<RevisionDetectores> {
  const fd = new FormData();
  for (const archivo of archivos) fd.append("archivos", archivo);
  return apiFetch(`${BASE}/revisar-detectores`, {
    method: "POST",
    body: fd,
    isFormData: true,
  });
}

export function obtenerCobertura(): Promise<Cobertura> {
  return apiFetch<Cobertura>(`${BASE}/cobertura`);
}

export function eliminarImportacion(id: string): Promise<void> {
  return apiFetch<void>(`${BASE}/importaciones/${id}`, { method: "DELETE" });
}

export interface EliminacionImportacion {
  id: string;
  importacionId: string;
  nombreArchivo: string;
  fecha: string;
  usuarioId: string | null;
  usuario: string | null;
  originalDisponible: boolean;
  originalSha256: string | null;
  originalTamanoBytes: number | null;
}
export function obtenerHistorialImportaciones(): Promise<
  EliminacionImportacion[]
> {
  return apiFetch(`${BASE}/importaciones/historial`);
}
export function descargarOriginalImportacion(
  id: string,
  nombreArchivo: string,
): Promise<void> {
  return descargar(
    `${BASE}/importaciones/${encodeURIComponent(id)}/original`,
    nombreArchivo,
  );
}

/**
 * Vacía el módulo entero. Devuelve cuántos archivos se fueron; los umbrales y
 * las notas de hora no se tocan, así que volver a subir el mismo día las
 * recupera donde estaban.
 */
export function limpiarImportaciones(): Promise<{ eliminadas: number }> {
  return apiFetch<{ eliminadas: number }>(`${BASE}/importaciones`, {
    method: "DELETE",
  });
}

export function guardarJustificacion(
  input: GuardarJustificacionInput,
): Promise<Justificacion> {
  return apiFetch<Justificacion>(`${BASE}/justificaciones`, {
    method: "PUT",
    body: input,
  });
}

/**
 * La alarma no está guardada en ninguna tabla —se recalcula sobre las
 * lecturas—, así que se identifica por dónde empezó. Texto vacío la borra.
 */
export interface GuardarJustificacionAlarmaInput {
  equipo: string;
  gas: string;
  nivel: "alta" | "baja";
  sentido: "sobre" | "bajo";
  /** `YYYY-MM-DDTHH:mm:ss`. */
  inicio: string;
  texto: string;
}

export interface JustificacionAlarma extends Omit<
  GuardarJustificacionAlarmaInput,
  "texto"
> {
  texto: string | null;
}

export function guardarJustificacionAlarma(
  input: GuardarJustificacionAlarmaInput,
): Promise<JustificacionAlarma> {
  return apiFetch<JustificacionAlarma>(`${BASE}/alarmas/justificaciones`, {
    method: "PUT",
    body: input,
  });
}

export function guardarUmbral(
  gas: string,
  input: GuardarUmbralInput,
): Promise<Umbral> {
  return apiFetch<Umbral>(`${BASE}/umbrales/${encodeURIComponent(gas)}`, {
    method: "PUT",
    body: input,
  });
}

/** Campo editable de los límites vigentes (los del equipo no se editan). */
export type CampoUmbral = Exclude<keyof GuardarUmbralInput, "fuenteNorma">;

/** Un cambio de los límites vigentes de un gas (HU-17). */
export interface CambioUmbral {
  fecha: string;
  usuario: string | null;
  cambios: Array<{
    campo: CampoUmbral;
    antes: number | null;
    despues: number | null;
  }>;
  cambioFuente: { antes: string | null; despues: string | null } | null;
}

/** Quién cambió los límites vigentes de un gas, cuándo y de cuánto a cuánto; el más reciente primero. */
export function historialUmbral(gas: string): Promise<CambioUmbral[]> {
  return apiFetch<CambioUmbral[]>(
    `${BASE}/umbrales/${encodeURIComponent(gas)}/historial`,
  );
}

// ── Configuración del módulo (HU-12) ─────────────────────────────────────────
// Solo con campo:gases_configurar: sin él el API responde 403.

/** Un cambio de configuración de cualquier gas del espacio. */
export interface CambioConfiguracionGas extends CambioUmbral {
  gas: string;
}

/** Todos los cambios de configuración de gases del espacio, el más reciente primero. */
export function obtenerHistorialConfiguracion(): Promise<CambioConfiguracionGas[]> {
  return apiFetch<CambioConfiguracionGas[]>(`${BASE}/configuracion/historial`);
}

/** Deriva de cero de una serie: lecturas bajo -tolerancia en el rango. */
export interface DerivaCeroSerie {
  equipo: string;
  gas: string;
  unidad: string;
  tolerancia: number;
  lecturas: number;
  /** Lecturas bajo cero, con o sin tolerancia. */
  negativas: number;
  /** Lecturas bajo -tolerancia: la deriva que se marca. */
  conDeriva: number;
  minimo: { valor: number; hora: string } | null;
}

export function obtenerDerivaCero(params: {
  desde?: string;
  hasta?: string;
}): Promise<DerivaCeroSerie[]> {
  const q = new URLSearchParams();
  if (params.desde) q.set("desde", params.desde);
  if (params.hasta) q.set("hasta", params.hasta);
  const consulta = q.toString();
  return apiFetch<DerivaCeroSerie[]>(
    `${BASE}/configuracion/deriva${consulta ? `?${consulta}` : ""}`,
  );
}

// ── Seguridad de la jornada ──────────────────────────────────────────────────
// Lo que pide registrar SSOst0026 y el export del detector no puede traer,
// porque no es dato del sensor sino de quien monitoreó.

/**
 * Una alarma: el tramo continuo en que un gas estuvo cruzando un nivel de
 * SSOst0026 §6.1.5.A. `nivel` es el del estándar —`alta` es el de evacuación y
 * `baja` el punto de ajuste donde hay que actuar— y `sentido` hace falta por
 * el O₂, que se sale por deficiencia.
 *
 * Es el hecho que el informe tiene que sustentar, y por eso viaja con sus dos
 * horas exactas: antes el backend agrupaba por día y una segunda alarma a las
 * 14:10 se perdía detrás de la de las 06:39.
 */
export interface EpisodioAlarma {
  gas: string;
  unidad: string;
  nivel: "alta" | "baja";
  sentido: "sobre" | "bajo";
  umbral: number;
  /**
   * Primera lectura que cruzó y primera que ya volvió, `YYYY-MM-DDTHH:mm:ss`.
   * Con segundos porque el detector baja a una lectura cada 10 s mientras
   * suena: la alarma del 2026-08-24 va de 06:39:14 a 06:39:28, cuando el
   * propio detector anotó "High threshold ended".
   */
  inicio: string;
  fin: string;
  /**
   * Qué tan seguro es `fin`:
   * - `medido`: la lectura de vuelta llegó a un minuto o menos de la última fuera.
   * - `aproximado`: llegó más tarde; la duración es un máximo.
   * - `sin-lectura`: no hubo lectura dentro en 10 min (detector apagado, fin
   *   del archivo); `fin` es la última fuera y la duración es un mínimo.
   */
  cierre: "medido" | "aproximado" | "sin-lectura";
  /** Segundos de `inicio` a `fin`. */
  duracionSeg: number;
  lecturas: number;
  /** El peor valor del tramo y el instante exacto en que se midió. */
  pico: number;
  picoEn: string;
  /** Lo que anotó el propio detector de principio a fin, en orden ("High threshold detected", "High threshold ended"). */
  eventos: string[];
  /** Lo escrito para esta alarma; `null` = sin justificar. */
  justificacion: string | null;
}

export interface RegistroSeguridad {
  version: number;
  estado: "borrador" | "cerrada";
  cerradoEn: string | null;
  /** `HH:MM`. La jornada declarada, no la primera lectura del archivo. */
  horaInicio: string | null;
  horaFin: string | null;
  /**
   * Quién llevó puesto el detector. Es el que cierra la jornada: en Cerro
   * Verde el equipo lo lleva el propio trabajador y no lo acompaña nadie.
   */
  monitorista: string | null;
  /** Quién acompañó (§6.1.4.D), si acompañó alguien. Opcional. */
  acompanante: string | null;
  evacuacion: boolean;
  evacuacionHora: string | null;
  comunicadoA: string | null;
  comunicacionHora: string | null;
  observaciones: string | null;
  actualizadoEn: string;
}

export interface JornadaSeguridad {
  calidadPorGas?: Array<{ gas: string; calidad: CalidadMedicion }>;
  /** `YYYY-MM-DD`. */
  fecha: string;
  gases: string[];
  lecturas: number;
  /** Primera y última lectura del archivo (`HH:MM`): no son la jornada. */
  primeraLectura: string;
  ultimaLectura: string;
  /** `null` mientras nadie haya registrado nada de ese día. */
  registro: RegistroSeguridad | null;
  /**
   * Alarmas del día, en orden de hora. Las de nivel `alta` obligan a registrar
   * la evacuación y todas hay que justificarlas para el informe.
   */
  alarmas: EpisodioAlarma[];
}

export interface GuardarRegistroSeguridadInput extends Partial<
  Omit<RegistroSeguridad, "cerradoEn" | "actualizadoEn" | "version">
> {
  version?: number | null;
  equipo: string;
  fecha: string;
}

export function obtenerSeguridad(params: {
  equipo: string;
  desde?: string;
  hasta?: string;
}): Promise<JornadaSeguridad[]> {
  const q = new URLSearchParams({ equipo: params.equipo });
  if (params.desde) q.set("desde", params.desde);
  if (params.hasta) q.set("hasta", params.hasta);
  return apiFetch<JornadaSeguridad[]>(`${BASE}/seguridad?${q.toString()}`);
}

/** Los niveles contra los que se decide cada alarma, para nombrar el límite violado. */
export interface LimitesAlarmaGas {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  fuenteNorma: string | null;
}

/**
 * Las alarmas que pasan por un rango horario (HU-02). Son los mismos
 * episodios del Registro de la jornada y del PDF: un tramo continuo fuera de
 * límite; si el gas vuelve a rango y sale de nuevo, es otra alarma.
 */
export interface AlarmasRango {
  /** El rango normalizado, `YYYY-MM-DDTHH:mm:ss`; `hasta` no se incluye. */
  desde: string;
  hasta: string;
  /** Límites vigentes de los gases con lecturas en el rango. */
  limites: LimitesAlarmaGas[];
  /**
   * En orden de inicio, con sus horas reales aunque empiecen antes del rango
   * o terminen después. Para contar por bloque, contar por `inicio`.
   */
  alarmas: EpisodioAlarma[];
  /** Se alcanzó el tope del servidor y faltan alarmas. */
  truncado: boolean;
}

/** `desde` y `hasta` con hora (`YYYY-MM-DDTHH:mm[:ss]`); `hasta` es el fin del bloque y no se incluye. */
export function obtenerAlarmasRango(params: {
  equipo: string;
  desde: string;
  hasta: string;
  gas?: string;
}): Promise<AlarmasRango> {
  const q = new URLSearchParams({
    equipo: params.equipo,
    desde: params.desde,
    hasta: params.hasta,
  });
  if (params.gas) q.set("gas", params.gas);
  return apiFetch<AlarmasRango>(`${BASE}/alarmas?${q.toString()}`);
}

export function guardarRegistroSeguridad(
  input: GuardarRegistroSeguridadInput,
): Promise<RegistroSeguridad> {
  return apiFetch<RegistroSeguridad>(`${BASE}/seguridad`, {
    method: "PUT",
    body: input,
  });
}

// ── Reporte técnico ejecutivo ────────────────────────────────────────────────

/**
 * Descarga el PDF con el formato del reporte de alarmas que hoy se entrega a
 * mano: portada, un bloque por equipo y la tabla minuto a minuto alrededor de
 * cada alarma. Sin `equipo` entra un bloque por cada uno con lecturas.
 */
export function descargarReporteTecnico(params: {
  equipo?: string;
  desde?: string;
  hasta?: string;
}): Promise<void> {
  const q = new URLSearchParams();
  if (params.equipo) q.set("equipo", params.equipo);
  if (params.desde) q.set("desde", params.desde);
  if (params.hasta) q.set("hasta", params.hasta);
  return descargar(
    `${BASE}/reporte?${q.toString()}`,
    "reporte-tecnico-monitoreo-gases.pdf",
  );
}

// ── Asistente IA ─────────────────────────────────────────────────────────────
// Espejo de `backend/src/modules/monitoreo/analisis-datos-asistente.service.ts`.

export type PrioridadRecomendacion = "alta" | "media" | "baja";
export type NivelRiesgo = "critico" | "alto" | "moderado" | "bajo";

export interface Recomendacion {
  prioridad: PrioridadRecomendacion;
  titulo: string;
  detalle: string;
}

export interface AnalisisAsistente {
  /** "ia" si lo redactó el modelo (Gemini o Claude); "reglas" si salió del motor local. */
  motor: "ia" | "reglas";
  modelo: string | null;
  /** Por qué se cayó a reglas (o null). */
  aviso: string | null;
  /** Advertencia del proveedor en nivel gratuito: solo datos de prueba. */
  privacidad: string | null;
  riesgo: NivelRiesgo;
  resumen: string;
  hallazgos: string[];
  recomendaciones: Recomendacion[];
  /** Una sola frase en imperativo. */
  decision: string;
  /** Verdadero cuando el texto venía guardado en BD: no costó una llamada a la IA. */
  cacheado: boolean;
  /** Cuándo se redactó el análisis guardado (ISO), o null si es recién hecho. */
  generadoEn: string | null;
  /** Modelo de la cadena que lo redactó ("A", "B"…); null si es de reglas o guardado. */
  letra?: string | null;
}

/** Cuota del día de un modelo. Es de la clave del servidor: la comparte toda la plataforma. */
export interface CuotaIA {
  usadasHoy: number;
  limiteDiario: number | null;
  /** Peticiones que quedan hoy; null si el proveedor no lo informa y no hay límite configurado. */
  restantes: number | null;
  /** "api": lo dijo el proveedor; "conteo": lo cuenta el servidor; "pendiente": el proveedor lo dirá en su primera respuesta. */
  fuente: "api" | "conteo" | "pendiente" | null;
  /** Agotado hasta esta hora (ISO). */
  agotadoHasta: string | null;
}

export interface ModeloIA {
  /** "A" el principal, "B" el respaldo… */
  letra: string;
  proveedor: "gemini" | "groq" | "anthropic";
  nombre: string;
  modelo: string;
  cuota: CuotaIA | null;
  preguntasRestantes: number | null;
}

export interface EstadoIA {
  modelos: ModeloIA[];
  /** Quién atiende la próxima pregunta; null: el motor de reglas (sin IA). */
  activo: string | null;
  llamadasPorPregunta: number;
}

/** Quién atiende y cuánto le queda. No llama a la IA. */
export function estadoAsistente(): Promise<EstadoIA> {
  return apiFetch<EstadoIA>(`${BASE}/asistente/estado`);
}

/** Resumen, hallazgos, recomendaciones y decisión sugerida de la serie. */
export function analisisGuardadoAsistente(
  params: ParamsSerie,
): Promise<AnalisisAsistente | null> {
  return apiFetch<AnalisisAsistente | null>(`${BASE}/asistente`, {
    method: "POST",
    body: { ...params, soloCache: true },
  });
}

export function analizarConAsistente(
  params: ParamsSerie,
  /** Ignora el análisis guardado y paga una llamada nueva a la IA. */
  refrescar = false,
): Promise<AnalisisAsistente> {
  return apiFetch<AnalisisAsistente>(`${BASE}/asistente`, {
    method: "POST",
    body: { ...params, refrescar },
  });
}

/** Una pregunta o respuesta del chat. El servidor no guarda el hilo: viaja entero. */
export interface MensajeChat {
  rol: "usuario" | "asistente";
  texto: string;
}

export interface RespuestaChat {
  motor: "ia" | "reglas";
  modelo: string | null;
  texto: string;
  aviso: string | null;
  privacidad: string | null;
  /** Herramientas de la plataforma que consultó el modelo: de ahí salen las cifras. */
  herramientas: string[];
  /** Lo que la persona podría responder a continuación, propuesto por la IA. */
  sugerencias: string[];
  /** La IA falló por algo pasajero: tiene sentido volver a preguntar. */
  reintentable: boolean;
  /** Modelo de la cadena que respondió ("A", "B"…); null si respondió el motor de reglas. */
  letra: string | null;
  /** Cómo queda la IA después de esta respuesta. */
  ia: EstadoIA;
}

/** Pregunta al asistente sobre el equipo y rango de la pantalla. */
export function conversarConAsistente(
  params: { equipo: string; gas?: string; desde?: string; hasta?: string },
  mensajes: MensajeChat[],
): Promise<RespuestaChat> {
  return apiFetch<RespuestaChat>(`${BASE}/asistente/chat`, {
    method: "POST",
    body: { ...params, mensajes },
  });
}

export type MotivoFlota =
  | "alarmas"
  | "fuera_limite"
  | "sin_registro"
  | "calibracion_vencida"
  | "sin_certificado";
export interface DetectorFlota {
  equipo: string;
  gas: string;
  gases: string[];
  alarmas: number;
  horasFueraLimite: number;
  jornadasSinRegistrar: number;
  estadoCalibracion: "vigente" | "por_vencer" | "vencida" | "sin_certificado";
  fechaProximaCalibracion: string | null;
  motivos: MotivoFlota[];
}
export interface FlotaGases {
  desde: string;
  hasta: string;
  totalEquipos: number;
  equiposConExcepciones: number;
  equipos: DetectorFlota[];
}
export function obtenerFlota(params: {
  desde: string;
  hasta: string;
  soloExcepciones: boolean;
}): Promise<FlotaGases> {
  const q = new URLSearchParams({
    desde: params.desde,
    hasta: params.hasta,
    soloExcepciones: String(params.soloExcepciones),
  });
  return apiFetch<FlotaGases>(BASE + "/flota?" + q);
}

export interface Detector {
  id: string;
  serie: string;
  marca: string | null;
  modelo: string | null;
  fechaCalibracion: string | null;
  fechaVencimiento: string | null;
  ultimoBump: string | null;
  ultimaCalibracionEvento: string | null;
  estado: "vigente" | "por_vencer" | "vencida" | "sin_certificado";
  pendienteCompletar: boolean;
}
export interface EntradaDetector {
  serie: string;
  marca: string;
  modelo: string;
  fechaCalibracion: string;
  fechaVencimiento: string;
  ultimoBump?: string | null;
}
export const obtenerDetectores = () =>
  apiFetch<Detector[]>(BASE + "/detectores");
export const guardarDetector = (datos: EntradaDetector, id?: string) =>
  apiFetch<Detector>(BASE + "/detectores" + (id ? "/" + id : ""), {
    method: id ? "PUT" : "POST",
    body: datos,
  });
