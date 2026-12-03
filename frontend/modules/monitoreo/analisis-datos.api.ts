import { apiFetch } from "@/lib/api";
import { fechasCalendarioDeJornadas } from "./rango-agrupacion";
import type { ConsultaAgrupacionJornadas, GrupoJornada } from "../../../backend/src/modules/analisis-gases/jornadas/agrupacion-jornadas";
export type { GrupoJornada };

import { descargar } from "./export.api";
import type {
  AlarmasRango,
  AlertaImportacion,
  AnalisisAsistente,
  AporteExport,
  ArchivoLote,
  AvisoCadencia,
  BloqueMalla,
  CalidadMedicion,
  CambioConfiguracionGas,
  CambioUmbral,
  CierreAlarma,
  Cobertura,
  CurvaFuente,
  DerivaCeroSerie,
  Detector,
  DetectorCatalogo,
  DetectorFlota,
  DetectorPendiente,
  EleccionDetector,
  EliminacionImportacion,
  EntradaDetector,
  EpisodioAlarma,
  EstadoCalibracion,
  EstadoGas,
  EstadoJornada,
  EstadoIA,
  Exposicion,
  FlotaGases,
  FuenteSerie,
  GasCriticoJornada,
  GuardarJustificacionAlarmaInput,
  GuardarJustificacionInput,
  GuardarRegistroSeguridadInput,
  GuardarUmbralInput,
  HoraAgregada,
  Hueco,
  HuecoCubierto,
  Importacion,
  JornadaExposicion,
  JornadaIncompleta,
  JornadaSeguridad,
  JornadasVeredicto,
  Justificacion,
  JustificacionAlarma,
  LimiteEquipoImportado,
  LimitesAlarmaGas,
  MensajeChat,
  MotivoFlota,
  NivelAlarma,
  NivelRiesgo,
  OrigenLecturas,
  ParamsSerie,
  PrioridadRecomendacion,
  Recomendacion,
  RegistroSeguridad,
  RespuestaChat,
  Resumen,
  ResultadoImportacion,
  ResultadoLoteImportacion,
  RevisionCadencia,
  RevisionDetectores,
  SentidoAlarma,
  Serie,
  SerieDisponible,
  TipoExport,
  Umbral,
  UmbralEquipo,
  UmbralNorma,
  VeredictoJornada,
  CampoUmbralEditable,
  CambioSimulado,
  EscenarioSimulado,
  SimulacionSerie,
  VariableSimulable,
  EstadoCuota,
  EstadoModeloIA,
} from "../../../backend/src/modules/analisis-gases/analisis-datos.contrato";

// Los tipos del API se definen una sola vez, en el contrato del backend
// (HT-88): aquí se reexportan tal cual. Antes eran una copia a mano y ya se
// habían separado. Solo tipos: el import desaparece al compilar y el frontend
// no arrastra nada del backend en tiempo de ejecución.
// Todas las fechas son wall-clock del detector (`YYYY-MM-DDTHH:mm:ss`, sin zona).
export type {
  AlarmasRango,
  AlertaImportacion,
  AnalisisAsistente,
  AporteExport,
  ArchivoLote,
  AvisoCadencia,
  BloqueMalla,
  CalidadMedicion,
  CambioConfiguracionGas,
  CambioUmbral,
  CierreAlarma,
  Cobertura,
  CurvaFuente,
  DerivaCeroSerie,
  Detector,
  DetectorCatalogo,
  DetectorFlota,
  DetectorPendiente,
  EleccionDetector,
  EliminacionImportacion,
  EntradaDetector,
  EpisodioAlarma,
  EstadoCalibracion,
  EstadoGas,
  EstadoJornada,
  EstadoIA,
  Exposicion,
  FlotaGases,
  FuenteSerie,
  GasCriticoJornada,
  GuardarJustificacionAlarmaInput,
  GuardarJustificacionInput,
  GuardarRegistroSeguridadInput,
  GuardarUmbralInput,
  HoraAgregada,
  Hueco,
  HuecoCubierto,
  Importacion,
  JornadaExposicion,
  JornadaIncompleta,
  JornadaSeguridad,
  JornadasVeredicto,
  Justificacion,
  JustificacionAlarma,
  LimiteEquipoImportado,
  LimitesAlarmaGas,
  MensajeChat,
  MotivoFlota,
  NivelAlarma,
  NivelRiesgo,
  OrigenLecturas,
  ParamsSerie,
  PrioridadRecomendacion,
  Recomendacion,
  RegistroSeguridad,
  RespuestaChat,
  Resumen,
  ResultadoImportacion,
  ResultadoLoteImportacion,
  RevisionCadencia,
  RevisionDetectores,
  SentidoAlarma,
  Serie,
  SerieDisponible,
  TipoExport,
  Umbral,
  UmbralEquipo,
  UmbralNorma,
  VeredictoJornada,
  CambioSimulado,
  EscenarioSimulado,
  SimulacionSerie,
  VariableSimulable,
};

/** Campo editable de los límites vigentes (los del equipo no se editan). */
export type CampoUmbral = CampoUmbralEditable;
/** Cuota del día de un modelo. Es de la clave del servidor: la comparte toda la plataforma. */
export type CuotaIA = EstadoCuota;
export type ModeloIA = EstadoModeloIA;

const BASE = "/monitoreo/analisis-datos";

export function obtenerJornadasAgrupadas(params: ConsultaAgrupacionJornadas) {
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(fechasCalendarioDeJornadas(params))) {
    if (valor !== undefined && valor !== "") q.set(clave, String(valor));
  }
  return apiFetch<GrupoJornada[]>(`${BASE}/jornadas/agrupadas?${q.toString()}`);
}

export function obtenerResumen(): Promise<Resumen> {
  return apiFetch<Resumen>(`${BASE}/resumen`);
}

/** Tope de días del endpoint de flota, contando ambos extremos. */
export const DIAS_MAX_FLOTA = 31;

/**
 * Periodo de flota que termina en la última lectura importada y no en hoy:
 * los archivos llegan por lotes y una ventana desde hoy saldría vacía.
 * Devuelve null si el programa aún no tiene lecturas.
 */
export function rangoHastaUltimaLectura(
  resumen: Resumen,
): { desde: string; hasta: string } | null {
  const hasta = resumen.series
    .reduce((max, s) => (s.hasta > max ? s.hasta : max), "")
    .slice(0, 10);
  if (!hasta) return null;
  const d = new Date(`${hasta}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (DIAS_MAX_FLOTA - 1));
  return { desde: d.toISOString().slice(0, 10), hasta };
}

export function obtenerSerie(params: ParamsSerie): Promise<Serie> {
  const q = new URLSearchParams({ equipo: params.equipo, gas: params.gas });
  if (params.desde) q.set("desde", params.desde);
  if (params.hasta) q.set("hasta", params.hasta);
  if (params.comparar) q.set("comparar", "1");
  // HU-18: el escenario solo viaja en la consulta; el backend no lo guarda.
  if (params.escenario) q.set("escenario", JSON.stringify(params.escenario));
  return apiFetch<Serie>(`${BASE}/serie?${q.toString()}`);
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

export function desactivarDetectorDuplicado(id: string): Promise<{ id: string; numeroSerie: string; activo: boolean }> {
  return apiFetch(`${BASE}/detectores-inventario/${encodeURIComponent(id)}/desactivar-duplicado`, { method: "PUT" });
}

export function obtenerCobertura(): Promise<Cobertura> {
  return apiFetch<Cobertura>(`${BASE}/cobertura`);
}

export function eliminarImportacion(id: string): Promise<void> {
  return apiFetch<void>(`${BASE}/importaciones/${id}`, { method: "DELETE" });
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

/** Quién cambió los límites vigentes de un gas, cuándo y de cuánto a cuánto; el más reciente primero. */
export function historialUmbral(gas: string): Promise<CambioUmbral[]> {
  return apiFetch<CambioUmbral[]>(
    `${BASE}/umbrales/${encodeURIComponent(gas)}/historial`,
  );
}

// ── Configuración del módulo (HU-12) ─────────────────────────────────────────
// Solo con campo:gases_configurar: sin él el API responde 403.

/** Todos los cambios de configuración de gases del espacio, el más reciente primero. */
export function obtenerHistorialConfiguracion(): Promise<
  CambioConfiguracionGas[]
> {
  return apiFetch<CambioConfiguracionGas[]>(`${BASE}/configuracion/historial`);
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

export const obtenerDetectores = () =>
  apiFetch<Detector[]>(BASE + "/detectores");
export const guardarDetector = (datos: EntradaDetector, id?: string) =>
  apiFetch<Detector>(BASE + "/detectores" + (id ? "/" + id : ""), {
    method: id ? "PUT" : "POST",
    body: datos,
  });

// ── Veredicto por jornada (HU-08) ────────────────────────────────────────────

/**
 * Una fila por jornada (equipo + día) con su estado. Sin fechas, el último mes
 * con lecturas; `equipo` y `trabajador` filtran sin cambiar las opciones.
 */
export function obtenerJornadas(
  params: {
    desde?: string;
    hasta?: string;
    equipo?: string;
    trabajador?: string;
  } = {},
): Promise<JornadasVeredicto> {
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(params))
    if (valor) q.set(clave, valor);
  const consulta = q.toString();
  return apiFetch<JornadasVeredicto>(
    `${BASE}/jornadas${consulta ? `?${consulta}` : ""}`,
  );
}
