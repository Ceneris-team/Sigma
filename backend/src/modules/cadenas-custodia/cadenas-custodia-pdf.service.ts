import { renderizarHtml, documentoHtml, escaparHtml as e } from '../../pdf-worker/html';
import { generarPdfRemoto } from '../../pdf-worker/cliente';
import { enWorkerPdf } from '../../pdf-worker/contexto';
import { optionalUploadPath } from '../../common/upload-path';
import { Injectable } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import PDFDocument = require('pdfkit');

const PAGE = { w: 595.28, h: 841.89, margin: 32 };
const USABLE_W = PAGE.w - PAGE.margin * 2;
/** Altura reservada al pie de la página 2 (nota + línea SIGMA). */
const PIE_PAGINA2_H = 42;
/** Límite vertical de contenido en página 2 (antes del pie fijo). */
const PAGE2_CONTENT_BOTTOM = PAGE.h - PAGE.margin - PIE_PAGINA2_H;
/** Límite vertical de contenido en página 1. */
const PAGE1_CONTENT_BOTTOM = PAGE.h - PAGE.margin - 8;
/** Altura del bloque de firmas en la ficha de dosimetría (página 2), usada para anclarlo al fondo. */
const FIRMAS2_H = 95;
/** Altura del bloque de firmas de la ficha de agentes químicos (hoja única). */
const QUIMICO_FIRMAS_H = 80;
/** Altura del bloque de firmas de vibración mano-brazo, usada para anclarlo al fondo de la hoja 2. */
const VMB_FIRMAS_H = 95;
/** Espacio que reserva el bloque de firmas de sonometría, usado para anclarlo al fondo de la hoja. */
const SONO_FIRMAS_H = 148;
/** Alto que necesita el perfil estadístico Ln (gráfico + título). Espeja el
 *  umbral de salto de página interno de `_drawPerfilLnSonometria`. */
const PERFIL_LN_H = 130 + 24;
/** Límite inferior de contenido (ficha disergonómicos, 3 hojas fijas). */
const FD_PAGE_BOTTOM = PAGE.h - PAGE.margin - 10;
/** Altura bloque de firmas en hoja 3 FD. */
const FD_FIRMAS_H = 74;
/** Ficha psicosocial: separación entre bloques (cabecera de datos y tablas). */
const PSICO_GAP = 12;
/** Ficha psicosocial: alto de la barra azul "APARTADO n". */
const PSICO_BAR_H = 16;
/** Ficha psicosocial: alto reservado a la línea "Elige una sola respuesta…". */
const PSICO_INSTRUCCION_H = 15;
/** Ficha psicosocial: ancho de la columna PREGUNTAS respecto del área útil. */
const PSICO_PREG_RATIO = 0.46;
/** Ficha psicosocial: alto de la franja superior "RESPUESTAS". */
const PSICO_TIER_H = 12;
/** Ficha psicosocial: alto mínimo/máximo de fila en las tablas tipo Likert. */
const PSICO_ROW_MIN = 22;
const PSICO_ROW_MAX = 44;
/** Ficha psicosocial: filas fijas de la tabla de tareas (igual que el formato en papel). */
const PSICO_TAREAS_FILAS = 8;
/** Grosor del marco exterior de las tablas de la ficha psicosocial. */
const PSICO_MARCO_LW = 1.1;

const PSICO_OPCIONES_FRECUENCIA: Array<{ key: string; label: string }> = [
  { key: 'siempre', label: 'Siempre' },
  { key: 'muchas_veces', label: 'Muchas veces' },
  { key: 'algunas_veces', label: 'Algunas veces' },
  { key: 'solo_alguna_vez', label: 'Solo alguna vez' },
  { key: 'nunca', label: 'Nunca' },
];

const PSICO_OPCIONES_PREOCUPACION: Array<{ key: string; label: string }> = [
  { key: 'muy_preocupado', label: 'Muy preocupado' },
  { key: 'bastante_preocup', label: 'Bastante preocup.' },
  { key: 'mas_o_menos_preocup', label: 'Más o menos preocup.' },
  { key: 'poco_preocup', label: 'Poco preocup.' },
  { key: 'nada_preocup', label: 'Nada preocup.' },
];

/**
 * Apartado 5. Se usa la redacción larga del formato en papel; `mas_mitad` no
 * aparece en el impreso pero se conserva porque el formulario de campo la ofrece
 * y hay fichas guardadas con ese valor.
 */
const PSICO_OPCIONES_DOMESTICO: Array<{ key: string; label: string }> = [
  {
    key: 'casi_todo',
    label: 'Soy la/el principal responsable y hago la mayor parte de las tareas familiares y domésticas',
  },
  { key: 'mas_mitad', label: 'Hago más de la mitad de las tareas familiares y domésticas' },
  { key: 'aprox_mitad', label: 'Hago aproximadamente la mitad de las tareas familiares y domésticas' },
  { key: 'menos_mitad', label: 'Hago más o menos una cuarta parte de las tareas familiares y domésticas' },
  { key: 'tareas_puntuales', label: 'Sólo hago tareas muy puntuales' },
  { key: 'nada', label: 'No hago ninguna o casi ninguna de estas tareas' },
];
/** Límite inferior de contenido en la hoja 1 de la ficha PVD (deja sitio al "Pág. X de 2"). */
const PVD_PAGE_BOTTOM = PAGE.h - PAGE.margin - 14;
/** Separación entre el bloque de firmas y el pie de la hoja 2 (ficha PVD). */
const PVD_FIRMAS_PIE_GAP = 10;
/** Altura bloque de firmas en ficha iluminación (2 hojas). */
const IL_FIRMAS_H = 66;
const IL_PAGE_BOTTOM = PAGE.h - PAGE.margin - PIE_PAGINA2_H - 2;
/** Separación vertical entre bloques en ficha iluminación. */
const IL_SECTION_GAP = 7;
/** Altura máxima del área de dibujo del gráfico referencial (pág. 2). */
const IL_GRAFICO_MAX_CONTENT_H = 205;
/** Separación entre el bloque de datos del colaborador y la fila de EQUIPO (ficha de gases). */
const GAS_DATOS_EQUIPO_GAP = 12;
/** Alto de fila del cuerpo de la ficha de gases. */
const GAS_ROW_H = 16;
/** Filas AGENTE EVALUADO / RESULTADO que trae el formato en papel. */
const GAS_MIN_FILAS_AGENTE = 4;
/** Alto mínimo y máximo de las filas del bloque de protección respiratoria. */
const GAS_EPP_ROW_H = 18;
const GAS_EPP_ROW_MAX_H = 34;
/** Altura del bloque de firmas de la ficha de gases (hoja 2). */
const GAS_FIRMAS_H = 88;
/** Separación entre el bloque de firmas y el pie de la hoja 2 (ficha de gases). */
const GAS_FIRMAS_PIE_GAP = 12;
/**
 * Proporciones de las tres columnas del bloque de protección respiratoria
 * (respirador / filtros / mascarilla), compartidas por las fichas de gases y de
 * humos metálicos. En humos metálicos el bloque de CARETA PARA SOLDAR / FUENTE
 * DE EXPOSICIÓN / MEDIDAS DE CONTROL usa la misma retícula.
 */
const EPP_RESPIRADOR_FRAC = 0.38;
const EPP_FILTRO_FRAC = 0.3;
/** Separación entre la cabecera, el bloque de datos y el cuerpo (humos metálicos). */
const HUMOS_BLOQUE_GAP = 12;
/** Alto de fila del cuerpo de la ficha de humos metálicos. */
const HUMOS_ROW_H = 16;
/** Alto de las filas cuyo valor es texto largo (TAREA, MARCA/MODELO de careta). */
const HUMOS_ROW_ALTA_H = 22;
/** Altura del bloque de firmas de la ficha de humos metálicos. */
const HUMOS_FIRMAS_H = 88;
/** Separación entre el bloque de firmas y el pie de página (humos metálicos). */
const HUMOS_FIRMAS_PIE_GAP = 12;
const UV_FIRMAS_H = 104;
const UV_PIE_H = 50;
const UV_FIRMAS_PIE_GAP = 12;
/** Separación entre la cabecera (COD. EVAL.) y el bloque de datos del colaborador. */
const UV_HEADER_DATOS_GAP = 12;
/** Alto de fila del bloque de datos del colaborador (permite etiquetas en dos líneas). */
const UV_DATOS_ROW_H = 20;
/**
 * Proporciones del bloque de datos del colaborador tomadas del formato en papel:
 * la columna EMPRESA/SEDE/FECHA y el corte con REGISTRO-HORARIO comparten la
 * misma retícula, por eso se expresan como fracción del ancho útil.
 */
const UV_DATOS_SPLIT = 0.632;
const UV_DATOS_SEDE_SPLIT = 0.414;
/** Ancho de la columna de etiquetas (izquierda) y de la etiqueta del bloque derecho. */
const UV_DATOS_LABEL_W = 104;
const UV_DATOS_RIGHT_LABEL_W = 70;
/** Fila horizontal EQUIPO (MARCA / MODELO) + N° DE SERIE. */
const UV_EQUIPO_LABEL_W = 140;
const UV_EQUIPO_COL_W = 319;
const UV_SERIE_LABEL_W = 90;
/** Columna de etiqueta de la tabla UVA (vertical, abarca cabecera y valores). */
const UV_UVA_LABEL_W = 93;
/** Columna de etiquetas de las secciones verticales (ambiente, exposición, medidas). */
const UV_SECCION_LABEL_W = 147;
/** Alto de la barra de título de cada sección y de sus filas. */
const UV_SECCION_TITULO_H = 14;
const UV_SECCION_ROW_H = 28;
const TAREAS_FILAS = 12;
const TAREA_ROW_H = 18;

/** Alto de fila de las celdas etiqueta/valor de la ficha de estrés térmico por frío. */
const ET_FRIO_ROW_H = 16;
/** Proporción del ancho que ocupa el bloque izquierdo (equipos / horas) en esa ficha. */
const ET_FRIO_COL_SPLIT = 0.62;
/** Ancho del recuadro de etiqueta en el bloque izquierdo (equipos / horas). */
const ET_FRIO_LABEL_W = 118;
/**
 * Ancho de la última columna del bloque de prenda. Lo comparten "Código para
 * Icl" y las casillas SÍ / NO para que su línea divisoria quede alineada.
 */
const ET_FRIO_ICL_COL_W = 66;
/** Alto del pie de la ficha (tres notas + separación). */
const ET_FRIO_PIE_H = 8.5 * 3 + 6;
/** Alto del bloque de firmas de la hoja 4, anclado al fondo de la página. */
const ET_FRIO_FIRMAS_H = 84;
/** Alto del bloque OBSERVACIONES Y/O COMENTARIOS (barra + área libre). */
const ET_FRIO_OBS_H = 104;
/** Límite inferior del contenido de la hoja 1 de esa ficha (deja sitio al pie). */
const ET_FRIO_PAGE1_BOTTOM = PAGE.h - PAGE.margin - ET_FRIO_PIE_H - 8;

/** Alto de fila de las celdas etiqueta/valor de la ficha de estrés térmico por calor. */
const ET_CALOR_ROW_H = 20;
/** Ancho del recuadro de etiqueta de las filas de esa ficha (columna izquierda). */
const ET_CALOR_LABEL_W = 118;
/** Ancho de la casilla de marcado al costado de cada opción. */
const ET_CALOR_CHECK_W = 22;
/** Tamaño de fuente de las etiquetas (negrita) en las filas de opciones. */
const ET_CALOR_LABEL_FS = 7.5;
/** Tamaño de fuente de las opciones. */
const ET_CALOR_OPTION_FS = 7.5;

const COLORS = {
  navy: '#0B2341',
  headerBg: '#D9D9D9',
  border: '#000000',
  text: '#111111',
  muted: '#555555',
};

/**
 * Claves de índice de fila (número correlativo) que el servicio siempre rellena
 * aunque la fila esté vacía. No cuentan como "dato ingresado": si contaran,
 * ninguna fila se omitiría nunca.
 */
const CLAVES_INDICE_FILA: readonly string[] = ['numero', 'item'];

/**
 * true si el texto de una celda es contenido real: no vacío, ni solo espacios,
 * ni un placeholder de guiones. El servicio normaliza las celdas vacías a '—' /
 * '---' antes de llegar aquí, así que esos guiones deben tratarse como vacío.
 */
function celdaConContenido(v: string): boolean {
  return !/^[\s–—-]*$/.test(v);
}

/**
 * true si la fila tiene al menos una celda con contenido real. Cuenta como dato
 * un texto con contenido (ver `celdaConContenido`) o un check marcado (`true`),
 * ignorando la columna de índice (`numero` / `item`) y los números, que en estas
 * tablas solo representan el correlativo de la fila, no un dato ingresado.
 */
function filaTieneDatos(fila: object): boolean {
  return Object.entries(fila).some(
    ([k, v]) =>
      !CLAVES_INDICE_FILA.includes(k) &&
      ((typeof v === 'string' && celdaConContenido(v)) || v === true),
  );
}

/**
 * Omite en el PDF las filas totalmente vacías de una tabla repetible: devuelve
 * solo las filas con datos (hasta `max`). Si ninguna tiene datos, deja una única
 * fila vacía para conservar el encabezado + una fila en blanco, sin romper el
 * formato de la tabla.
 */
function filasVisibles<T>(filas: readonly T[], filaVacia: T, max: number): T[] {
  const conDatos = filas.filter((f) => filaTieneDatos(f as object)).slice(0, max);
  return conDatos.length > 0 ? conDatos : [filaVacia];
}

/** "14:30" → "02:30pm". Deja pasar textos que no sean HH:MM (p. ej. "—"). */
function horaAmPm(valor: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(valor.trim());
  if (!m) return valor;
  const h = Number(m[1]);
  const min = m[2];
  if (h > 23 || Number(min) > 59) return valor;
  const sufijo = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${min}${sufijo}`;
}

/** Rango de operación de una fuente: "03:51am - 08:40pm" (o "—" si falta). */
function rangoHorarioAmPm(inicio: string, fin: string): string {
  const hi = inicio.trim();
  const hf = fin.trim();
  const vacio = (v: string) => !celdaConContenido(v);
  if (vacio(hi) && vacio(hf)) return '—';
  return `${vacio(hi) ? '—' : horaAmPm(hi)} - ${vacio(hf) ? '—' : horaAmPm(hf)}`;
}

/**
 * Convierte a am/pm un texto de hora ya armado, ya sea un rango "07:00 - 19:00"
 * o una hora suelta "07:00". Los textos que no son horas (p. ej. "---") pasan
 * intactos.
 */
function horaTextoAmPm(texto: string): string {
  const t = texto.trim();
  if (t.includes(' - ')) {
    return t
      .split(' - ')
      .map((p) => horaAmPm(p.trim()))
      .join(' - ');
  }
  return horaAmPm(t);
}

interface FirmaPdfData {
  rol: string;
  etiqueta: string;
  nombre: string | null;
  firmaImagenUrl: string | null;
}

export interface EvidenciaVisualFotoPdf {
  url: string;
  nombre: string | null;
}

export interface TareaMonitoreoPdf {
  numero: number;
  hora: string;
  descripcion: string;
  ubicacion: string;
  fuente: string;
}

export interface ProteccionAuditivaItemPdf {
  descripcionUso: string;
  marca: string;
  modelo: string;
  nrr: string;
  usoConstante: boolean;
}

/** Una fila de la tabla de protección auditiva (un protector con su detalle). */
export interface ProteccionAuditivaFilaPdf {
  /** Texto de la columna "PROTECTOR AUDITIVO" (OREJERAS / TAPONES / texto de "Otros"). */
  protector: string;
  descripcionUso: string;
  marca: string;
  modelo: string;
  nrr: string;
  usoConstante: boolean;
}

export interface ProteccionAuditivaPdf {
  orejeras: ProteccionAuditivaItemPdf;
  tapones: ProteccionAuditivaItemPdf;
  /**
   * EPP dinámico. `undefined` = ficha antigua sin este dato → se muestran ambas
   * filas (comportamiento heredado). `false` = no cuenta con protección auditiva.
   * `true` = solo se muestran las filas indicadas en `tipos`.
   */
  cuenta?: boolean | null;
  tipos?: string[];
  otrosDetalle?: string;
  /**
   * Formato nuevo (multi-selección): una fila por protector marcado, cada una con
   * su propio detalle. Si está presente, tiene prioridad sobre orejeras/tapones/tipos.
   */
  items?: ProteccionAuditivaFilaPdf[];
}

export interface FlujoCalibracionPdf {
  f1: string;
  f2: string;
  f3: string;
  promedio: string;
}

export interface TareaQuimicoPdf {
  numero: number;
  hora: string;
  descripcion: string;
  mayorGeneracion: string;
  ubicacion: string;
  esMayorGeneracion?: boolean;
  fuente?: string;
}

export interface CassetteMuestreoPdf {
  codigo: string;
  horaInicio: string;
  horaFin: string;
}

export interface ProteccionRespiratoriaPdf {
  cuentaRespirador: boolean;
  marcaModeloSerie: string;
  frecuenciaCambio: string;
  cuentaFiltro: boolean;
  filtroTipo: string;
  filtroCodigo: string;
  filtroFrecuencia: string;
  cuentaMascarilla: boolean;
  mascarillaModelo: string;
  mascarillaFrecuencia: string;
  mascarillaMarcaSerie?: string;
  cuentaOtros?: boolean;
  otrosEspecifique?: string;
  otrosMarcaSerie?: string;
  otrosFrecuencia?: string;
  cuentaCaretaSoldar?: boolean;
  caretaMarcaModeloSerie?: string;
}

export interface TareaHumosMetalicosPdf {
  numero: number;
  hora: string;
  descripcion: string;
  ubicacion: string;
}

export interface HumosMetalicosFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  agenteEvaluado: string;
  materialAporte: string;
  metalBase: string;
  tareaMonitoreo: string;
  tipoSoldadura: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  zonaLabora: string | null;
  horarioTrabajo: string;
  bombaMarcaModelo: string;
  bombaSerie: string;
  calibradorMarcaModelo: string;
  calibradorSerie: string;
  flujoEvaluacion: string;
  tiempoExposicion: string;
  cassettes: CassetteMuestreoPdf[];
  codigoCassette: string;
  horaInicio: string;
  horaFin: string;
  flujoPre: FlujoCalibracionPdf;
  flujoPost: FlujoCalibracionPdf;
  flujoPromedio: string;
  tareas: TareaHumosMetalicosPdf[];
  proteccionRespiratoria: ProteccionRespiratoriaPdf;
  fuenteExposicion: string;
  medidasControl: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  /** Evidencia visual opcional: si hay fotos o gráfica CSV la ficha usa hoja 2. */
  fotos?: EvidenciaVisualFotoPdf[];
  graficaCsvUrl?: string | null;
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface FilaAgenteGasesPdf {
  agenteEvaluado: string;
  resultado: string;
}

export interface GasesFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  horarioTrabajo: string;
  zonaLabora: string | null;
  equipoMarcaModelo: string;
  equipoSerie: string;
  horaMonitoreoInicio: string;
  horaMonitoreoFin: string;
  tiempoExposicion: string;
  filasAgentes: FilaAgenteGasesPdf[];
  materialCompuesto: string;
  frecuenciaTiempoUso: string;
  ubicacionMonitoreo: string;
  descripcionTareasMonitoreo: string;
  duracionFrecuenciaTarea: string;
  descripcionActividadesPuesto: string;
  descripcionAreaZona: string;
  proteccionRespiratoria: ProteccionRespiratoriaPdf;
  fuenteExposicion: string;
  medidasControl: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  fotos?: EvidenciaVisualFotoPdf[];
  graficaCsvUrl?: string | null;
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface FilaMuestraBiologicosPdf {
  numero: number;
  cantidad: string;
  hora: string;
  tipoMuestreo: string;
  codigoMuestra: string;
  eColi: boolean;
  salmonella: boolean;
}

export interface FilaMuestraBiologicosAirePdf {
  numero: number;
  cantidad: string;
  hora: string;
  tipoMuestreo: string;
  codigoMuestra: string;
  mohos: boolean;
  levaduras: boolean;
  aerobiosMesofilos: boolean;
}

export interface BiologicosFichaPdfDataBase {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  area: string | null;
  zonaEvaluada: string | null;
  horarioTrabajo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  colaboradorNoAplica: boolean;
  ventilacion: string;
  descripcionAmbiente: string;
  detallesDesinfeccion: string;
  observaciones: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  generadoEn: string;
  generadoPor?: string;
}

export interface BiologicosFichaPdfData extends BiologicosFichaPdfDataBase {
  muestras: FilaMuestraBiologicosPdf[];
}

export interface BiologicosAireFichaPdfData extends BiologicosFichaPdfDataBase {
  muestras: FilaMuestraBiologicosAirePdf[];
}

export interface MedidaTermicaPdf {
  tg: string;
  tbh: string;
  ta: string;
  humedad: string;
  viento: string;
}

export interface ZonaMedicionesTermicasPdf {
  dePie: { cabeza: MedidaTermicaPdf; abdomen: MedidaTermicaPdf; tobillos: MedidaTermicaPdf };
  sentado: { cabeza: MedidaTermicaPdf; abdomen: MedidaTermicaPdf; tobillos: MedidaTermicaPdf };
}

export interface ActividadEtPdf {
  numero: number;
  descripcion: string;
  ubicacion: string;
  tiempo: string;
}

export interface EstresTermicoCalorFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  zonaLabora: string | null;
  horarioTrabajo: string;
  equipoMarcaModelo: string;
  equipoSerie: string;
  horaMonitoreoInicio: string;
  horaMonitoreoFin: string;
  aclimatado: boolean;
  posicion: {
    sentado: boolean;
    andando: boolean;
    dePie: boolean;
    subidaPendiente: boolean;
  };
  tipoTrabajo: {
    manual: boolean;
    unBrazo: boolean;
    dosBrazos: boolean;
    cuerpo: boolean;
  };
  tipoPrenda: {
    mangaLarga: boolean;
    mamelucos: boolean;
    dobleTejido: boolean;
    barreraVapor: boolean;
    pocoPoroso: boolean;
    otros: string;
  };
  prendasAdicionales: string;
  bajoTecho: boolean;
  cargaSolar: boolean;
  hidratacionTipo: string;
  hidratacionFrecuencia: string;
  actividades: ActividadEtPdf[];
  descripcionAmbiente: string;
  trabajoDescansoPct: string;
  zonaDescanso: string;
  medicionesLabor: ZonaMedicionesTermicasPdf;
  medicionesDescanso: ZonaMedicionesTermicasPdf;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface FilaFactorDisergonomicoPdf {
  factor: string;
  texto: string;
  respuesta: 'si' | 'no' | null;
  mergeFactor: boolean;
}

export interface FilaTareaPuestoFdPdf {
  item: string;
  descripcion: string;
  duracion: string;
}

export interface FilaPosturaForzadaPdf {
  observacion: string;
  tiempo: string;
}

export interface FilaMobiliarioFdPdf {
  numero: string;
  descripcion: string;
}

export interface FilaTareaPsicosocialPdf {
  descripcion: string;
  duracionPct: string;
}

export interface FilaLikertPsicosocialPdf {
  id: string;
  texto: string;
  respuesta: string | null;
}

export interface PsicosocialFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  area: string | null;
  puestoTrabajo: string | null;
  horarioTrabajo: string;
  dni: string | null;
  nombreColaborador: string | null;
  tareasPuesto: FilaTareaPsicosocialPdf[];
  apartado1: FilaLikertPsicosocialPdf[];
  apartado2: FilaLikertPsicosocialPdf[];
  apartado3: FilaLikertPsicosocialPdf[];
  apartado4: FilaLikertPsicosocialPdf[];
  apartado5TrabajoDomestico: string | null;
  apartado5: FilaLikertPsicosocialPdf[];
  apartado6: FilaLikertPsicosocialPdf[];
  cambiosPuesto: string;
  observacionesCuestionario: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface FilaResultadoIluminacionPdf {
  numero: string;
  max: string;
  min: string;
  avg: string;
  puntoReferencial: string;
  observaciones: string;
}

export interface FilaPuestoIluminacionPdf {
  puesto: string;
  actividades: string;
}

export interface FilaTipoLuminariaPdf {
  key: string;
  label: string;
  seleccionado: boolean;
  observaciones: string;
  cantidad: string;
  especificar: string;
}

export interface DescripcionAmbienteIluminacionPdf {
  pared: string;
  ventana: string;
  puerta: string;
  observaciones: string;
}

export interface RadiacionUvFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string;
  dni: string;
  nombreColaborador: string;
  area: string;
  horarioTrabajo: string;
  zonaLabora: string;
  equipoMarcaModelo: string;
  equipoSerie: string;
  medicionesUva: {
    n1: string;
    n2: string;
    n3: string;
    n4: string;
    n5: string;
    n6: string;
    promedio: string;
  };
  antiguedadPuesto: string;
  tiempoExpDiaria: string;
  horaEvaluacion: string;
  descripcionAmbiente: { ubicacion: string; superficie: string; nubosidad: string };
  exposicion: {
    tareas: string;
    partesExpuestas: string;
    zonaDescanso: string;
    zonaIngesta: string;
  };
  medidasProteccion: { filtroSolar: string; prendas: string };
  /** EPP dinámico (catálogo) para los grupos sin equivalente legacy: cabeza, ojos y cara. */
  epp?: EppCatalogoItemPdf[];
  monitorista: string | null;
  firmas: FirmaPdfData[];
  generadoEn: string;
  generadoPor?: string;
}

export interface IluminacionFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  area: string;
  zonaEvaluacion: string;
  luxometroMarcaModelo: string;
  luxometroSerie: string;
  horaInicio: string;
  horaFin: string;
  resultados: FilaResultadoIluminacionPdf[];
  puestosArea: FilaPuestoIluminacionPdf[];
  tiposLuminaria: FilaTipoLuminariaPdf[];
  descripcionAmbiente: DescripcionAmbienteIluminacionPdf;
  graficoReferencialUrl: string | null;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface DisergonomicosFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  zonaLabora: string | null;
  horarioTrabajo: string;
  factores: FilaFactorDisergonomicoPdf[];
  tareasPuesto: FilaTareaPuestoFdPdf[];
  descripcionAreaTrabajo: string;
  posturasForzadas: FilaPosturaForzadaPdf[];
  tareasRepetitivas: Record<string, Record<string, string>>;
  manipulacionCarga: Record<string, string>;
  mobiliarioHerramientas: FilaMobiliarioFdPdf[];
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface UsoPantallasFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  zonaLabora: string | null;
  horarioTrabajo: string;
  tareasPuesto: Array<{ item: string; descripcion: string; duracion: string }>;
  condicionesMobiliario: string;
  observaciones: string;
  evaluacion: Array<{
    categoria: string;
    items: Array<{ texto: string; respuesta: 'si' | 'no' | null; observacion: string }>;
  }>;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

/** Fila aplanada de la tabla de evaluación ergonómica PVD (cabecera de categoría o ítem). */
type FilaEvaluacionPvd =
  | { tipo: 'categoria'; texto: string }
  | {
      tipo: 'item';
      numero: string;
      texto: string;
      respuesta: 'si' | 'no' | null;
      observacion: string;
    };

export interface EstresTermicoFrioFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  zonaLabora: string | null;
  horarioTrabajo: string;
  equipo1: { marcaModelo: string; serie: string } | null;
  equipo2: { marcaModelo: string; serie: string } | null;
  horaInicioMonitoreo: string;
  horaFinMonitoreo: string;
  tasaMetabolicaWm2: string;
  icl: string;
  condicionesAtmosfericas: string;
  lugarActividad: string;
  condicionTecho: string;
  calefaccionTipo: string;
  calefaccionFrecuencia: string;
  descripcionPrenda: string;
  partesNoCubiertas: string;
  prendaExteriorExterior: string;
  actividadesRealizadas: string;
  mediciones: Array<{ item: string; actividad: string; tasaMetabolica: string; ta: string; tg: string; v: string; hr: string }>;
  observaciones: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface AgentesQuimicosFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  agenteEvaluado: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  zonaLabora: string | null;
  horarioTrabajo: string;
  bombaMarcaModelo: string;
  bombaSerie: string;
  calibradorMarcaModelo: string;
  calibradorSerie: string;
  lmp: string | null;
  flujoEvaluacion: string;
  tiempoExposicion: string;
  cassettes: CassetteMuestreoPdf[];
  codigoCassette: string;
  horaInicio: string;
  horaFin: string;
  flujoPre: FlujoCalibracionPdf;
  flujoPost: FlujoCalibracionPdf;
  flujoPromedio: string;
  tareas: TareaQuimicoPdf[];
  proteccionRespiratoria: ProteccionRespiratoriaPdf;
  fuenteExposicion: string;
  medidasControl: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

/**
 * Datos del colaborador compartidos por las fichas de la familia de agentes
 * químicos (agentes químicos y humos metálicos): ambas dibujan el mismo bloque
 * de cabecera del formato en papel.
 */
type DatosColaboradorPdfData = Pick<
  AgentesQuimicosFichaPdfData,
  | 'empresa'
  | 'sede'
  | 'fechaCampo'
  | 'puestoTrabajo'
  | 'dni'
  | 'nombreColaborador'
  | 'area'
  | 'zonaLabora'
  | 'horarioTrabajo'
>;

/** Tasas de flujo pre / post calibración y promedio (bloque de tres columnas). */
type FlujosCalibracionPdfData = Pick<
  AgentesQuimicosFichaPdfData,
  'flujoPre' | 'flujoPost' | 'flujoPromedio'
>;

/** Datos mínimos del bloque de firmas de tres columnas. */
type FirmasTresPdfData = Pick<
  AgentesQuimicosFichaPdfData,
  'firmas' | 'nombreColaborador' | 'monitorista'
>;

export interface FilaEvaluacionSonometriaPdf {
  puesto: string;
  proteccionAuditiva: string;
}

export interface FilaFuenteSonometriaPdf {
  fuente: string;
  /** Horario de operación de la fuente (inicio, HH:MM 24h o "—"). */
  horaInicio: string;
  /** Horario de operación de la fuente (fin, HH:MM 24h o "—"). */
  horaFin: string;
  marca: string;
  modelo: string;
  serie: string;
  puestoExpuesto: string;
  jornada: string;
}

export interface SonometriaFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  sonometroMarcaModelo: string;
  sonometroSerie: string;
  calibradorMarcaModelo: string;
  calibradorSerie: string;
  tasaPonderacionRespuesta: string;
  ambiente: string;
  horaInicio: string;
  horaFin: string;
  precalibracion: string;
  postcalibracion: string;
  lMax: string;
  lMin: string;
  lPico: string;
  dosis: string;
  leq: string;
  twa12: string;
  areaEvaluada: string;
  filasEvaluacion: FilaEvaluacionSonometriaPdf[];
  filasFuente: FilaFuenteSonometriaPdf[];
  descripcionFuente1: string;
  descripcionFuente2: string;
  descripcionFuente3: string;
  descripcionFuente4: string;
  descripcionAmbiente: string;
  observaciones: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  fotos?: EvidenciaVisualFotoPdf[];
  graficaCsvUrl?: string | null;
  serieTemporal?: { minuto: number; nivel: number }[];
  percentiles?: { percentil: number; nivel: number }[];
  incluirGraficaPdf?: boolean;
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface FilaTareaVibracionPdf {
  horaInicio: string;
  horaFin: string;
  hora?: string;
  descripcion: string;
  ubicacion: string;
}

export interface FilaResultadoVibracionPdf {
  aeqx: string;
  aeqy: string;
  aeqz: string;
  aeqt: string;
  epp: string;
}

export interface EquipoVibracionPdf {
  equipo: string;
  marca: string;
  modelo: string;
  codigo: string;
  fechaFabricacion: string;
  fechaFuncionamiento: string;
  frecMantenimiento: string;
  fechaUltMantenimiento: string;
}

/** Un grupo del catálogo EPP (ej. "Protección para manos") con el ítem elegido. */
export interface EppCatalogoItemPdf {
  titulo: string;
  /** Nombre del producto seleccionado, o vacío/undefined si no se eligió ninguno. */
  label?: string;
}

export interface VibracionManoBrazoFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string;
  nombreColaborador: string;
  area: string;
  zonaLabora: string;
  dni: string;
  jornadaLaboral: string;
  horarioTrabajo: string;
  vibrometroMarcaModelo: string;
  vibrometroSerie: string;
  horaInicio: string;
  horaFin: string;
  tipoAdaptador: string;
  coefFrecX: string;
  coefFrecY: string;
  coefFrecZ: string;
  factorKX: string;
  factorKY: string;
  factorKZ: string;
  tiempoExpCont: string;
  tiempoExpDiaria: string;
  filasTareas: FilaTareaVibracionPdf[];
  filasResultados: FilaResultadoVibracionPdf[];
  descripcionCiclos: string;
  equipoVibracion: EquipoVibracionPdf;
  descripcionAmbiente: string;
  observaciones: string;
  /** EPP dinámico (catálogo). Cada entrada es un grupo con su ítem seleccionado. */
  epp?: EppCatalogoItemPdf[];
  monitorista: string | null;
  firmas: FirmaPdfData[];
  fotos?: EvidenciaVisualFotoPdf[];
  graficaCsvUrl?: string | null;
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface ResultadosCuerpoCompletoPdf {
  aeqx: string;
  aeqy: string;
  aeqz: string;
  aeqv: string;
  vdv: string;
  mtvv: string;
}

export interface VibracionCuerpoCompletoFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string;
  dni: string;
  nombreColaborador: string;
  jornadaLaboral: string;
  area: string;
  horarioTrabajo: string;
  zonaLabora: string;
  vibrometroMarcaModelo: string;
  vibrometroSerie: string;
  horaInicio: string;
  horaFin: string;
  posicionSensor: string;
  coefFrecX: string;
  coefFrecY: string;
  coefFrecZ: string;
  factorKX: string;
  factorKY: string;
  factorKZ: string;
  tiempoExpCont: string;
  tiempoExpDiaria: string;
  filasTareas: FilaTareaVibracionPdf[];
  resultados: ResultadosCuerpoCompletoPdf;
  descripcionCondicionesAsiento: string;
  equipoTrabajo: EquipoVibracionPdf;
  zonaTransito: string;
  tipoSuperficie: string;
  descripcionAmbiente: string;
  observaciones: string;
  /** EPP dinámico (catálogo). Cada entrada es un grupo con su ítem seleccionado. */
  epp?: EppCatalogoItemPdf[];
  monitorista: string | null;
  firmas: FirmaPdfData[];
  fotos?: EvidenciaVisualFotoPdf[];
  graficaCsvUrl?: string | null;
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

interface PieFichaPdfData {
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

export interface DosimetriaFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  /** Fecha de revisión del formato (encabezado), no la fecha de campo */
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  horarioTrabajo: string;
  zonaLabora: string | null;
  horasExposicion: string | null;
  tiempoEvaluacion: string | null;
  horaInicio: string;
  horaFin: string;
  lmp: string | null;
  tasaPonderacionRespuesta: string;
  dosimetroMarcaModelo: string;
  dosimetroSerie: string;
  calibradorMarcaModelo: string;
  calibradorSerie: string;
  tareas: TareaMonitoreoPdf[];
  precalibracion: string;
  postcalibracion: string;
  valorMax: string;
  valorMin: string;
  valorPico: string;
  dosis: string;
  leq: string;
  valorTwa: string;
  twa12: string;
  proteccionAuditiva: ProteccionAuditivaPdf;
  descripcionAmbiente: string;
  puestosLaboresConjuntas: string;
  informacionAdicional: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  fotos?: EvidenciaVisualFotoPdf[];
  graficaCsvUrl?: string | null;
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

@Injectable()
export class CadenasCustodiaPdfService {
  async generarDosimetria(data: DosimetriaFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarDosimetria', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderPagina1(doc, data);
        if (doc.bufferedPageRange().count > 1) {
          doc.switchToPage(0);
        }
        doc.addPage();
        this._renderPagina2(doc, data);

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarAgentesQuimicos(data: AgentesQuimicosFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarAgentesQuimicos', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // La ficha de agentes químicos se exporta en una sola hoja.
        this._renderQuimicoFicha(doc, data);

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarHumosMetalicos(data: HumosMetalicosFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarHumosMetalicos', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // La hoja 2 solo existe si la ficha trae análisis gráfico CSV o
        // evidencia visual; si no, todo entra en una sola hoja.
        const conAnexos = this._humosTieneAnexos(data);
        this._renderHumosMetalicosPagina1(doc, data, conAnexos);
        if (conAnexos) {
          doc.addPage();
          this._renderHumosMetalicosPagina2(doc, data);
        }

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarGases(data: GasesFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarGases', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // La hoja 2 solo existe si hay análisis gráfico CSV o evidencia visual;
        // si no, la ficha entra completa en una sola hoja.
        const conAnexos = this._gasesTieneAnexos(data);
        this._renderGasesPagina1(doc, data, conAnexos);
        if (conAnexos) {
          doc.addPage();
          this._renderGasesPagina2(doc, data);
        }

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarBiologicos(data: BiologicosFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarBiologicos', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderBiologicosPagina1(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarBiologicosAire(data: BiologicosAireFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarBiologicosAire', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderBiologicosAirePagina1(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarEstresTermicoCalor(data: EstresTermicoCalorFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarEstresTermicoCalor', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderEtCalorPagina1(doc, data);
        doc.addPage();
        this._renderEtCalorPagina2(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarEstresTermicoFrio(data: EstresTermicoFrioFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarEstresTermicoFrio', [data]);
    const raw = await new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // Pág 1: Datos generales, equipos, entorno y vestimenta
        this._renderEstresTermicoFrioPagina1(doc, data);
        // Pág 2: Tabla N° 07 ICL — referencia estática
        doc.addPage();
        doc.switchToPage(1);
        this._renderEstresTermicoFrioPagina2TablaIcl(doc, data);
        // Pág 3: Tabla N° 06 Tasa Metabólica — referencia estática
        doc.addPage();
        doc.switchToPage(2);
        this._renderEstresTermicoFrioPagina3TasaMetabolica(doc, data);
        // Pág 4: Resultados de mediciones, observaciones y firmas
        doc.addPage();
        doc.switchToPage(3);
        this._renderEstresTermicoFrioPagina4(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return this._trimPdfToMaxPages(raw, 4);
  }

  async generarDisergonomicos(data: DisergonomicosFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarDisergonomicos', [data]);
    const raw = await new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderDisergonomicosPagina1(doc, data);
        doc.addPage();
        doc.switchToPage(1);
        this._renderDisergonomicosPagina2(doc, data);
        doc.addPage();
        doc.switchToPage(2);
        this._renderDisergonomicosPagina3(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return this._trimPdfToMaxPages(raw, 3);
  }

  async generarUsoPantallas(data: UsoPantallasFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarUsoPantallas', [data]);
    const raw = await new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const evaluacionRestante = this._renderUsoPantallasPagina1(doc, data);
        doc.addPage();
        this._renderUsoPantallasPagina2(doc, data, evaluacionRestante);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return this._trimPdfToMaxPages(raw, 2);
  }

  async generarPsicosocial(data: PsicosocialFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarPsicosocial', [data]);
    const raw = await new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderPsicosocialPagina1(doc, data);
        doc.addPage();
        doc.switchToPage(1);
        this._renderPsicosocialPagina2(doc, data);
        doc.addPage();
        doc.switchToPage(2);
        this._renderPsicosocialPagina3(doc, data);
        doc.addPage();
        doc.switchToPage(3);
        this._renderPsicosocialPagina4(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return this._trimPdfToMaxPages(raw, 4);
  }

  async generarIluminacion(data: IluminacionFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarIluminacion', [data]);
    let paginasDatos = 1;
    const raw = await new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        paginasDatos = this._renderIluminacionPagina1(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return this._trimPdfToMaxPages(raw, paginasDatos);
  }

  async generarRadiacionUv(data: RadiacionUvFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarRadiacionUv', [data]);
    const raw = await new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        this._renderRadiacionUv(doc, data);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return this._trimPdfToMaxPages(raw, 1);
  }

  /** Elimina hojas en blanco extra que PDFKit puede generar por desbordamiento de texto. */
  private async _trimPdfToMaxPages(buffer: Buffer, maxPages: number): Promise<Buffer> {
    const { PDFDocument: PdfLibDocument } = await import('pdf-lib');
    const src = await PdfLibDocument.load(buffer);
    if (src.getPageCount() <= maxPages) return buffer;
    const dst = await PdfLibDocument.create();
    const copied = await dst.copyPages(
      src,
      Array.from({ length: maxPages }, (_, i) => i),
    );
    copied.forEach((p) => dst.addPage(p));
    return Buffer.from(await dst.save());
  }

  async generarSonometria(data: SonometriaFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarSonometria', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // La hoja 2 solo existe si la ficha trae análisis gráfico CSV o
        // evidencia visual; si no, las firmas bajan a la hoja 1 y la ficha
        // entra completa en una sola hoja.
        const conAnexos = this._sonometriaTieneAnexos(data);
        this._renderSonometriaPagina1(doc, data, conAnexos);
        if (conAnexos) {
          doc.addPage();
          this._renderSonometriaPagina2(doc, data);
        }

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarVibracionManoBrazo(data: VibracionManoBrazoFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarVibracionManoBrazo', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // La hoja 2 solo existe si la ficha trae análisis gráfico CSV o
        // evidencia visual; si no, las firmas bajan a la hoja 1 y la ficha
        // entra completa en una sola hoja.
        const conAnexos = this._manoBrazoTieneAnexos(data);
        this._renderVibracionPagina1(doc, data, conAnexos);
        if (conAnexos) {
          doc.addPage();
          this._renderVibracionPagina2(doc, data);
        }

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generarVibracionCuerpoCompleto(data: VibracionCuerpoCompletoFichaPdfData): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generarVibracionCuerpoCompleto', [data]);
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // La hoja 2 solo existe si la ficha trae análisis gráfico CSV o
        // evidencia visual; si no, las firmas bajan a la hoja 1 y la ficha
        // entra completa en una sola hoja.
        const conAnexos = this._cuerpoCompletoTieneAnexos(data);
        this._renderCuerpoCompletoPagina1(doc, data, conAnexos);
        if (conAnexos) {
          doc.addPage();
          this._renderCuerpoCompletoPagina2(doc, data);
        }

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generar(cadena: {
    codigo: string;
    proyectoCodigo: string | null;
    proyectoNombre: string;
    sedeNombre: string | null;
    agenteNombre: string;
    periodoInicio: string;
    periodoFin: string;
    items: Array<{
      numeroMuestra: number;
      fechaMuestra: string;
      nombreTrabajador: string | null;
      valorTwa: string | null;
      unidad: string;
    }>;
  }): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('cadena', 'generar', [cadena]);
    return renderizarHtml(documentoHtml('CADENA DE CUSTODIA',
      '<h1>CADENA DE CUSTODIA</h1><p>SIGMA · ' + e(cadena.codigo) + '</p>' +
      '<p>' + e(cadena.proyectoCodigo) + ' · ' + e(cadena.proyectoNombre) + '</p>' +
      '<p>Sede: ' + e(cadena.sedeNombre) + ' · Agente: ' + e(cadena.agenteNombre) + '</p>' +
      '<p>Periodo: ' + e(cadena.periodoInicio) + ' — ' + e(cadena.periodoFin) + '</p>' +
      '<table><thead><tr><th>Muestra</th><th>Fecha</th><th>Trabajador</th><th>TWA</th><th>Unidad</th></tr></thead><tbody>' +
      cadena.items.map(i => '<tr><td>' + e(i.numeroMuestra) + '</td><td>' + e(i.fechaMuestra) + '</td><td>' + e(i.nombreTrabajador ?? '-') + '</td><td>' + e(i.valorTwa ?? '-') + '</td><td>' + e(i.unidad) + '</td></tr>').join('') +
      '</tbody></table>'));
  }

  /* ── PÁGINA 1: datos generales, equipos, tareas, resultados ─────────── */

  private _renderPagina1(doc: PDFKit.PDFDocument, d: DosimetriaFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - DOSIMETRÍA DE RUIDO", 14);

    y = this._drawCodigoEvalRight(doc, y, d.codigoEvaluacion);
    y += 12;
    y = this._drawRow3Inline(doc, y, 'EMPRESA', d.empresa, 'SEDE', d.sede, 'FECHA', this._fmtDate(d.fechaCampo));
    y += 14;
    y = this._drawRow2StackedRight(
      doc,
      y,
      'PUESTO DE TRABAJO',
      d.puestoTrabajo ?? '—',
      'APELLIDOS Y NOMBRES DEL COLABORADOR',
      d.nombreColaborador ?? '—',
      'REGISTRO / D.N.I.',
      d.dni ?? '—',
    );
    y = this._drawRow2StackedRight(
      doc,
      y,
      'ÁREA A LA QUE PERTENECE',
      d.area ?? '—',
      'ZONA DONDE LABORA',
      d.zonaLabora ?? '—',
      'HORARIO DE TRABAJO',
      d.horarioTrabajo,
    );
    y += 12;
    y = this._drawRow2MergedLeftStackedRightInline(
      doc,
      y,
      'HORAS DE EXPOSICIÓN',
      d.horasExposicion ?? '—',
      'TIEMPO DE EVALUACIÓN',
      d.tiempoEvaluacion ?? '—',
      'HORA DE INICIO',
      d.horaInicio,
      'HORA DE FINALIZACIÓN',
      d.horaFin,
    );
    y = this._drawRow2Inline(
      doc,
      y,
      'L.M.P.',
      d.lmp ? `${d.lmp} dB(A)` : '—',
      Math.round(USABLE_W * 0.28),
      36,
      'TASA DE CAMBIO / PONDERACIÓN / RESPUESTA',
      d.tasaPonderacionRespuesta,
      140,
    );
    y = this._drawEquipoRowInline(doc, y, 'DOSÍMETRO (MARCA / MODELO)', d.dosimetroMarcaModelo, d.dosimetroSerie);
    y = this._drawEquipoRowInline(doc, y, 'CALIBRADOR (MARCA / MODELO)', d.calibradorMarcaModelo, d.calibradorSerie);

    y = this._drawTareasTable(doc, y, d.tareas);
    y += 12;
    const proteccionH = this._medirProteccionAuditiva(doc, d.proteccionAuditiva);
    if (y + 46 + proteccionH <= PAGE1_CONTENT_BOTTOM) {
      y = this._drawResultadosEvaluacion(doc, y, d);
      this._drawProteccionAuditiva(doc, y, d.proteccionAuditiva);
    } else if (y + 46 <= PAGE1_CONTENT_BOTTOM) {
      this._drawResultadosEvaluacion(doc, y, d);
    }
  }

  /* ── PÁGINA 2: observaciones, firmas ────────────────────────────────── */

  private _renderPagina2(doc: PDFKit.PDFDocument, d: DosimetriaFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - DOSIMETRÍA DE RUIDO", 14);
    y = this._drawCodigoEvalRight(doc, y, d.codigoEvaluacion);
    y += 12;
    y = this._drawRow2(
      doc,
      y,
      'DESCRIPCIÓN DEL AMBIENTE / OBSERVACIONES',
      d.descripcionAmbiente,
      'PUESTOS DE LABORES CONJUNTAS',
      d.puestosLaboresConjuntas || '—',
      40,
      52,
    );
    const tieneGrafica =
      !!d.graficaCsvUrl && existsSync(this._resolveUploadPath(d.graficaCsvUrl));
    const tieneFotos = !!d.fotos && d.fotos.length > 0;

    y = this._drawRow1Centrado(doc, y, 'INFORMACIÓN ADICIONAL', d.informacionAdicional, 80);

    if (tieneGrafica || tieneFotos) {
      y = this._drawGraficaCsv(doc, y, d.graficaCsvUrl, PAGE2_CONTENT_BOTTOM);
      y = this._drawEvidenciaVisual(doc, y, d.fotos, PAGE2_CONTENT_BOTTOM);
    }

    const firmasY = PAGE2_CONTENT_BOTTOM - FIRMAS2_H - 8;
    this._drawFirmasDos(doc, Math.max(y, firmasY), d, PAGE2_CONTENT_BOTTOM);
    this._drawPiePagina2(doc, d);
  }

  /* ── AGENTES QUÍMICOS (Sílice y similares) — 2 páginas ──────────────── */

  private _renderQuimicoFicha(doc: PDFKit.PDFDocument, d: AgentesQuimicosFichaPdfData) {
    let y = PAGE.margin;
    // El código de evaluación va en el recuadro de CÓDIGO / VERSIÓN / FECHA.
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - AGENTES QUÍMICOS", 16, d.codigoEvaluacion);
    // Datos generales en un solo contenedor horizontal, como la ficha en papel.
    // Se separa del bloque de equipos (BOMBA / N° DE SERIE) para que ZONA DONDE
    // LABORA y HORARIO DE TRABAJO no queden pegados a la fila de la bomba.
    y = this._drawQuimicoBloqueDatos(doc, y, d) + 12;
    // Equipos, muestreo, flujos, tareas, protección respiratoria y fuente /
    // medidas de control comparten un único contenedor continuo.
    y = this._drawQuimicoBloqueContenido(doc, y, d);

    // Firmas ancladas al fondo de la hoja (la ficha entra en una sola página).
    const firmasY = Math.max(y + 4, PAGE2_CONTENT_BOTTOM - QUIMICO_FIRMAS_H);
    this._drawFirmasQuimico(doc, firmasY - 8, d, PAGE2_CONTENT_BOTTOM);
    this._drawPiePagina2(doc, d);
  }

  /**
   * Cuerpo de la ficha de agentes químicos: todos los bloques se dibujan
   * pegados uno al siguiente para que se vean como un solo contenedor, igual
   * que en la ficha en papel.
   */
  private _drawQuimicoBloqueContenido(
    doc: PDFKit.PDFDocument,
    y: number,
    d: AgentesQuimicosFichaPdfData,
  ): number {
    y = this._drawQuimicoFilaEquipo(doc, y, 'BOMBA (MARCA / MODELO)', d.bombaMarcaModelo, d.bombaSerie);
    y = this._drawQuimicoFilaEquipo(doc, y, 'CALIBRADOR (MARCA / MODELO)', d.calibradorMarcaModelo, d.calibradorSerie);
    y = this._drawMuestreoQuimico(doc, y, d);
    y = this._drawFlujoCalibracion(doc, y, d);
    const esParticulasRespirables = d.agenteEvaluado === 'P.R.';
    const esSilice = d.agenteEvaluado === 'Sílice';
    y = this._drawTareasQuimico(doc, y, d.tareas, {
      descripcionLabel: esParticulasRespirables || esSilice ? 'TAREAS DEL PUESTO MONITOREADO' : undefined,
      mostrarFuente: esParticulasRespirables,
    });
    y = this._drawProteccionRespiratoria(doc, y, d.proteccionRespiratoria);
    y = this._drawRow2(
      doc,
      y,
      'FUENTE DE EXPOSICIÓN',
      d.fuenteExposicion,
      'MEDIDAS DE CONTROL / OBSERVACIONES',
      d.medidasControl,
      36,
      44,
    );
    return y;
  }

  /** Fila de equipo en horizontal: etiqueta / valor y N° DE SERIE a la derecha. */
  private _drawQuimicoFilaEquipo(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
  ): number {
    const rowH = 16;
    const rightW = USABLE_W * 0.28;
    const leftW = USABLE_W - rightW;

    this._drawCeldaHorizontalFrio(doc, PAGE.margin, y, leftW, rowH, label, marcaModelo || '—', 145, 'center');
    this._drawCeldaHorizontalFrio(doc, PAGE.margin + leftW, y, rightW, rowH, 'N° DE SERIE', serie || '—', 78, 'center');

    return y + rowH;
  }

  /**
   * Datos generales de la ficha de agentes químicos en un único contenedor:
   * EMPRESA / SEDE / FECHA arriba y, debajo, los datos del colaborador con
   * REGISTRO / D.N.I. y HORARIO DE TRABAJO abarcando dos filas cada uno
   * (igual que la ficha en papel).
   */
  private _drawQuimicoBloqueDatos(
    doc: PDFKit.PDFDocument,
    y: number,
    d: DatosColaboradorPdfData,
  ): number {
    const rowH = 16;
    const rightW = USABLE_W * 0.28;
    const leftW = USABLE_W - rightW;
    const leftLabelW = 145;
    const rightLabelW = 78;
    const x0 = PAGE.margin;
    const xr = x0 + leftW;

    // Fila superior: EMPRESA y SEDE reparten el ancho izquierdo y FECHA queda
    // alineada con la columna derecha del bloque del colaborador.
    const empresaW = leftW * 0.62;
    this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, rowH, 'EMPRESA', d.empresa, 48, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, leftW - empresaW, rowH, 'SEDE', d.sede, 32, 'center');
    this._drawCeldaHorizontalFrio(doc, xr, y, rightW, rowH, 'FECHA', this._fmtDate(d.fechaCampo), rightLabelW, 'center');

    const yCol = y + rowH;
    const filas: Array<[string, string]> = [
      ['PUESTO DE TRABAJO', d.puestoTrabajo ?? '—'],
      ['APELLIDOS Y NOMBRES DEL COLABORADOR', d.nombreColaborador ?? '—'],
      ['ÁREA A LA QUE PERTENECE', d.area ?? '—'],
      ['ZONA DONDE LABORA', d.zonaLabora ?? '—'],
    ];
    filas.forEach(([label, valor], i) => {
      this._drawCeldaHorizontalFrio(doc, x0, yCol + i * rowH, leftW, rowH, label, valor, leftLabelW, 'center');
    });

    // Columna derecha: cada dato abarca dos filas de la izquierda.
    this._drawCeldaHorizontalFrio(doc, xr, yCol, rightW, rowH * 2, 'REGISTRO / D.N.I.', d.dni ?? '—', rightLabelW, 'center');
    this._drawCeldaHorizontalFrio(doc, xr, yCol + rowH * 2, rightW, rowH * 2, 'HORARIO DE TRABAJO', d.horarioTrabajo, rightLabelW, 'center');

    return yCol + rowH * 4;
  }

  /** Hay hoja 2 solo si la ficha trae análisis gráfico CSV o evidencia visual. */
  private _humosTieneAnexos(d: HumosMetalicosFichaPdfData): boolean {
    const grafica = d.graficaCsvUrl ? this._resolveUploadPath(d.graficaCsvUrl) : null;
    return (!!grafica && existsSync(grafica)) || (d.fotos?.length ?? 0) > 0;
  }

  private _renderHumosMetalicosPagina1(
    doc: PDFKit.PDFDocument,
    d: HumosMetalicosFichaPdfData,
    conAnexos = true,
  ) {
    let y = PAGE.margin;
    // El código de evaluación va dentro del recuadro CÓDIGO / VERSIÓN / FECHA,
    // no en un banner aparte.
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - HUMOS METÁLICOS',
      16,
      d.codigoEvaluacion,
    );
    // Contenedor 1: datos generales del colaborador (mismo bloque que la ficha
    // de agentes químicos), separado de la cabecera.
    y = this._drawQuimicoBloqueDatos(doc, y + HUMOS_BLOQUE_GAP, d) + HUMOS_BLOQUE_GAP;
    // Contenedor 2: equipos, muestreo, flujos, tareas, EPP y fuente / medidas
    // pegados uno al siguiente, como en la ficha en papel.
    y = this._drawHumosFilaEquipo(doc, y, 'BOMBA (MARCA / MODELO)', d.bombaMarcaModelo, d.bombaSerie);
    y = this._drawHumosFilaEquipo(doc, y, 'CALIBRADOR (MARCA / MODELO)', d.calibradorMarcaModelo, d.calibradorSerie);
    y = this._drawHumosFilasMuestreo(doc, y, d);
    y = this._drawHumosFilasCassettes(doc, y, d);
    y = this._drawFlujoCalibracion(doc, y, d);
    y = this._drawTareasHumosMetalicos(doc, y, d.tareas);
    y = this._drawGasesBloqueEpp(doc, y, d.proteccionRespiratoria);
    y = this._drawHumosBloqueCareta(doc, y, d);

    if (!conAnexos) {
      // Ficha de una sola hoja: las firmas se anclan al fondo, a 12px del pie.
      const firmasBottom = PAGE2_CONTENT_BOTTOM - HUMOS_FIRMAS_PIE_GAP;
      const firmasY = Math.max(y, firmasBottom - HUMOS_FIRMAS_H);
      this._drawFirmasHumosMetalicos(doc, firmasY, d, firmasBottom);
      this._drawPiePagina2(doc, d);
    }
  }

  /**
   * Fila de equipo en horizontal: etiqueta, marca y modelo en celdas separadas
   * (como el "/" de la ficha en papel) y N° DE SERIE a la derecha.
   */
  private _drawHumosFilaEquipo(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
  ): number {
    const h = HUMOS_ROW_H;
    const x0 = PAGE.margin;
    const serieW = USABLE_W * 0.3;
    const equipoW = USABLE_W - serieW;
    const labelW = 128;
    // "SKC / 5020" se reparte en dos celdas: marca a la izquierda y modelo a la
    // derecha. Si el equipo no trae modelo, la marca ocupa las dos celdas.
    const corte = marcaModelo.indexOf('/');
    const marca = corte >= 0 ? marcaModelo.slice(0, corte).trim() : marcaModelo.trim();
    const modelo = corte >= 0 ? marcaModelo.slice(corte + 1).trim() : '';
    const valorW = (equipoW - labelW) / 2;

    doc.fillColor(COLORS.headerBg).rect(x0, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x0, y, labelW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    const labelH = doc.heightOfString(label, { width: labelW - 6 });
    doc.text(label, x0 + 3, y + Math.max(1, (h - labelH) / 2), {
      width: labelW - 6,
      height: h - 2,
      align: 'center',
      ellipsis: true,
    });

    const celdas = modelo ? [marca, modelo] : [marca || '—', ''];
    celdas.forEach((valor, i) => {
      const cx = x0 + labelW + i * valorW;
      doc.strokeColor(COLORS.border).rect(cx, y, valorW, h).stroke();
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      doc.text(valor, cx + 3, y + (h - 8) / 2, {
        width: valorW - 6,
        align: 'center',
        lineBreak: false,
        ellipsis: true,
      });
    });

    this._drawCeldaHorizontalFrio(doc, x0 + equipoW, y, serieW, h, 'N° DE SERIE', serie || '—', 62, 'center');
    return y + h;
  }

  /**
   * Filas horizontales del muestreo tal cual el formato en papel: agente y
   * material de aporte, flujo y metal base, tiempo de exposición y tarea.
   */
  private _drawHumosFilasMuestreo(
    doc: PDFKit.PDFDocument,
    y: number,
    d: HumosMetalicosFichaPdfData,
  ): number {
    const x0 = PAGE.margin;
    const leftW = USABLE_W * 0.52;
    const rightW = USABLE_W - leftW;

    this._drawCeldaHorizontalFrio(doc, x0, y, leftW, HUMOS_ROW_H, 'AGENTE EVALUADO', d.agenteEvaluado, 108, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + leftW, y, rightW, HUMOS_ROW_H, 'MATERIAL DE APORTE', d.materialAporte, 104, 'center');
    y += HUMOS_ROW_H;

    this._drawCeldaHorizontalFrio(doc, x0, y, leftW, HUMOS_ROW_H, 'FLUJO DE EVALUACIÓN', d.flujoEvaluacion, 108, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + leftW, y, rightW, HUMOS_ROW_H, 'METAL BASE', d.metalBase, 104, 'center');
    y += HUMOS_ROW_H;

    // La tarea es texto largo: la fila es más alta y el valor se ajusta al alto
    // de la celda en vez de recortarse.
    this._drawCeldaHorizontalFrio(doc, x0, y, leftW, HUMOS_ROW_ALTA_H, 'TIEMPO DE EXPOSICIÓN / DÍA', d.tiempoExposicion, 108, 'center', true);
    this._drawCeldaHorizontalFrio(doc, x0 + leftW, y, rightW, HUMOS_ROW_ALTA_H, 'TAREA', d.tareaMonitoreo, 44, 'center', true);
    y += HUMOS_ROW_ALTA_H;

    // El tipo de soldadura no aparece en el formato en papel, pero sí se
    // registra en campo: solo se dibuja cuando la ficha lo trae.
    const tipoSoldadura = d.tipoSoldadura?.trim();
    if (tipoSoldadura && tipoSoldadura !== '—') {
      this._drawCeldaHorizontalFrio(doc, x0, y, USABLE_W, HUMOS_ROW_H, 'TIPO DE SOLDADURA', tipoSoldadura, 108, 'center');
      y += HUMOS_ROW_H;
    }

    return y;
  }

  /** CÓDIGO DE CASSETTE / HORA DE INICIO / HORA DE FINALIZACIÓN, una fila por cassette. */
  private _drawHumosFilasCassettes(
    doc: PDFKit.PDFDocument,
    y: number,
    d: HumosMetalicosFichaPdfData,
  ): number {
    const cassettes = d.cassettes?.length
      ? d.cassettes
      : [{ codigo: d.codigoCassette ?? '—', horaInicio: d.horaInicio ?? '—', horaFin: d.horaFin ?? '—' }];
    const x0 = PAGE.margin;
    const codigoW = USABLE_W * 0.4;
    const inicioW = USABLE_W * 0.28;
    const finW = USABLE_W - codigoW - inicioW;

    cassettes.forEach((cassette) => {
      this._drawCeldaHorizontalFrio(doc, x0, y, codigoW, HUMOS_ROW_H, 'CÓDIGO DE CASSETTE', cassette.codigo || '—', 92, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + codigoW, y, inicioW, HUMOS_ROW_H, 'HORA DE INICIO', cassette.horaInicio || '—', 68, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + codigoW + inicioW, y, finW, HUMOS_ROW_H, 'HORA DE FINALIZACIÓN', cassette.horaFin || '—', 96, 'center');
      y += HUMOS_ROW_H;
    });

    return y;
  }

  /**
   * Último bloque de la ficha: CARETA PARA SOLDAR (con su SI / NO y marca) a la
   * izquierda y, en la misma retícula del bloque de protección respiratoria,
   * FUENTE DE EXPOSICIÓN y MEDIDAS DE CONTROL / OBSERVACIONES.
   */
  private _drawHumosBloqueCareta(
    doc: PDFKit.PDFDocument,
    y: number,
    d: HumosMetalicosFichaPdfData,
  ): number {
    const headerH = 20;
    const siNoH = HUMOS_ROW_H + 2;
    const marcaH = HUMOS_ROW_ALTA_H;
    const bodyH = siNoH + marcaH;
    const caretaW = USABLE_W * EPP_RESPIRADOR_FRAC;
    const fuenteW = USABLE_W * EPP_FILTRO_FRAC;
    const medidasW = USABLE_W - caretaW - fuenteW;
    const x0 = PAGE.margin;
    const xf = x0 + caretaW;
    const xm = xf + fuenteW;

    this._drawGasesEppTitulo(doc, x0, y, caretaW, headerH, 'CUENTA CON CARETA PARA SOLDAR');
    this._drawGasesEppTitulo(doc, xf, y, fuenteW, headerH, 'FUENTE DE EXPOSICIÓN');
    this._drawGasesEppTitulo(doc, xm, y, medidasW, headerH, 'MEDIDAS DE CONTROL / OBSERVACIONES');

    const p = d.proteccionRespiratoria;
    const yBody = y + headerH;
    this._drawGasesSiNo(doc, x0, yBody, caretaW, siNoH, Boolean(p.cuentaCaretaSoldar));
    const careta = p.caretaMarcaModeloSerie?.trim();
    this._drawCeldaHorizontalFrio(
      doc,
      x0,
      yBody + siNoH,
      caretaW,
      marcaH,
      'MARCA/MODELO / N° SERIE',
      careta && careta !== '—' ? careta : '—',
      92,
      'center',
      true,
    );

    // FUENTE y MEDIDAS son texto libre: ocupan de una sola celda todo el alto.
    ([
      [xf, fuenteW, d.fuenteExposicion],
      [xm, medidasW, d.medidasControl],
    ] as Array<[number, number, string]>).forEach(([x, w, valor]) => {
      doc.strokeColor(COLORS.border).rect(x, yBody, w, bodyH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      doc.text(valor || '—', x + 4, yBody + 4, {
        width: w - 8,
        height: bodyH - 6,
        ellipsis: true,
      });
    });

    return yBody + bodyH;
  }

  /** Hay hoja 2 solo si la ficha trae análisis gráfico CSV o evidencia visual. */
  private _cuerpoCompletoTieneAnexos(d: VibracionCuerpoCompletoFichaPdfData): boolean {
    const grafica = d.graficaCsvUrl ? this._resolveUploadPath(d.graficaCsvUrl) : null;
    return (!!grafica && existsSync(grafica)) || (d.fotos?.length ?? 0) > 0;
  }

  private _renderCuerpoCompletoPagina1(
    doc: PDFKit.PDFDocument,
    d: VibracionCuerpoCompletoFichaPdfData,
    conAnexos = true,
  ) {
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - VIBRACIÓN CUERPO ENTERO',
      16,
      d.codigoEvaluacion,
    );
    y += 12;
    y = this._drawDatosGeneralesVibracion(doc, y, d, 0);
    y += 12;
    y = this._drawRow2Inline(
      doc,
      y,
      'VIBRÓMETRO (MARCA / MODELO)',
      d.vibrometroMarcaModelo,
      Math.round(USABLE_W * 0.62),
      126,
      'N° DE SERIE',
      d.vibrometroSerie,
      64,
    );
    y = this._drawRow2Inline(
      doc,
      y,
      'HORA DE INICIO',
      d.horaInicio,
      Math.round(USABLE_W * 0.5),
      126,
      'HORA DE FINALIZACIÓN',
      d.horaFin,
      104,
    );
    y = this._drawVibracionMedicionGrid(doc, y, {
      tituloIzq: 'POSICIÓN DEL SENSOR',
      valorIzq: d.posicionSensor,
      opcionesIzq: ['ASIENTO', 'PIES', 'RESPALDAR'],
      coef: [d.coefFrecX, d.coefFrecY, d.coefFrecZ],
      factorK: [d.factorKX, d.factorKY, d.factorKZ],
      tiempoExpCont: d.tiempoExpCont,
      tiempoExpDiaria: d.tiempoExpDiaria,
      anchoIzq: 118,
    });
    y = this._drawTareasVibracion(doc, y, d.filasTareas, 12);
    y = this._drawResultadosCuerpoCompleto(doc, y, d.resultados);
    y = this._drawAsientoYAmbienteCuerpo(doc, y, {
      asiento: d.descripcionCondicionesAsiento,
      zonaTransito: d.zonaTransito,
      tipoSuperficie: d.tipoSuperficie,
    });
    y = this._drawEquipoVibracionConAmbiente(
      doc,
      y,
      d.equipoTrabajo,
      [
        {
          titulo: 'DESCRIPCIÓN DEL AMBIENTE / OBSERVACIONES',
          texto: [d.descripcionAmbiente, d.observaciones]
            .map((t) => t?.trim())
            .filter((t) => t && t !== '—')
            .join('\n'),
        },
      ],
      'DETALLES DEL EQUIPO O HERRAMIENTA DE TRABAJO',
    );

    if (!conAnexos) {
      // Ficha de una sola hoja: las firmas son obligatorias, así que se anclan
      // al fondo de la hoja 1 igual que harían al pie de la hoja 2.
      const firmasBottom = PAGE2_CONTENT_BOTTOM - 12;
      const firmasY = Math.max(y, firmasBottom - VMB_FIRMAS_H - 8);
      this._drawFirmasVibracionCuerpo(doc, firmasY, d, firmasBottom + 4);
      this._drawPiePagina2(doc, d);
    }
  }

  private _renderCuerpoCompletoPagina2(doc: PDFKit.PDFDocument, d: VibracionCuerpoCompletoFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - VIBRACIÓN CUERPO ENTERO',
      16,
      d.codigoEvaluacion,
    );
    y += 12;
    y = this._drawGraficaCsv(doc, y, d.graficaCsvUrl, PAGE2_CONTENT_BOTTOM);
    y = this._drawEvidenciaVisual(doc, y, d.fotos, PAGE2_CONTENT_BOTTOM);

    // Las firmas se anclan al fondo de la hoja dejando 12px libres antes del pie.
    // `_drawFirmasVibracionCuerpo` añade 8px de aire propio, de ahí el desplazamiento.
    const firmasBottom = PAGE2_CONTENT_BOTTOM - 12;
    const firmasY = firmasBottom - VMB_FIRMAS_H - 8;
    this._drawFirmasVibracionCuerpo(doc, Math.max(y, firmasY), d, firmasBottom + 4);
    this._drawPiePagina2(doc, d);
  }

  private _drawResultadosCuerpoCompleto(
    doc: PDFKit.PDFDocument,
    y: number,
    r: ResultadosCuerpoCompletoPdf,
  ): number {
    const titleH = 16;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text('RESULTADOS DE EVALUACIÓN', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH;

    const headers = ['Aeqx', 'Aeqy', 'Aeqz', 'Aeqv', 'VDV', 'MTVV'];
    const vals = [r.aeqx, r.aeqy, r.aeqz, r.aeqv, r.vdv, r.mtvv];
    const colW = USABLE_W / headers.length;
    const headH = 13;
    const valH = 16;
    let x = PAGE.margin;
    headers.forEach((h, i) => {
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, headH).fill();
      doc.strokeColor(COLORS.border).rect(x, y, colW, headH).stroke();
      doc.strokeColor(COLORS.border).rect(x, y + headH, colW, valH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(h, x + 2, y + 4, { width: colW - 4, align: 'center' });
      doc.font('Helvetica').fontSize(7);
      doc.text(vals[i] || '—', x + 2, y + headH + 4.5, { width: colW - 4, align: 'center' });
      x += colW;
    });
    return y + headH + valH;
  }

  /**
   * Fila del formato en papel: CONDICIONES DEL ASIENTO a la izquierda y
   * DESCRIPCIÓN DEL AMBIENTE DE TRABAJO a la derecha, que agrupa "Zona de
   * tránsito" (etiqueta y valor en la misma línea) y "Tipo de superficie y
   * condiciones de vías" (etiqueta sobre su valor).
   */
  private _drawAsientoYAmbienteCuerpo(
    doc: PDFKit.PDFDocument,
    y: number,
    d: { asiento: string; zonaTransito: string; tipoSuperficie: string },
  ): number {
    const colW = Math.round(USABLE_W / 2);
    const totalH = 56;
    // Ambas cabeceras comparten alto para que la línea horizontal que las cierra
    // sea continua entre las dos columnas.
    const tituloH = 28;
    const xRight = PAGE.margin + colW;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, colW, tituloH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, colW, tituloH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text(
      'DESCRIPCIÓN DE CONDICIONES DEL ASIENTO (tipo de material,\nfecha de mantenimiento, otros)',
      PAGE.margin + 3,
      y + 7,
      { width: colW - 6, align: 'center' },
    );
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y + tituloH, colW, totalH - tituloH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(6.5);
    doc.text(d.asiento?.trim() || '—', PAGE.margin + 4, y + tituloH + 3, {
      width: colW - 8,
      height: totalH - tituloH - 5,
      ellipsis: true,
    });

    doc.fillColor(COLORS.headerBg).rect(xRight, y, colW, tituloH).fill();
    doc.strokeColor(COLORS.border).rect(xRight, y, colW, tituloH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text('DESCRIPCIÓN DEL AMBIENTE DE TRABAJO', xRight + 3, y + tituloH / 2 - 3, {
      width: colW - 6,
      align: 'center',
      lineBreak: false,
    });

    // Dos filas sin divisor vertical: la etiqueta termina en ":" y el valor
    // continúa en la misma línea, igual que el formato manuscrito.
    const filasAmbiente: Array<[string, string]> = [
      ['Zona de tránsito:', d.zonaTransito],
      ['Tipo de superficie y condiciones de vías:', d.tipoSuperficie],
    ];
    const filaH = (totalH - tituloH) / filasAmbiente.length;
    filasAmbiente.forEach(([label, valor], i) => {
      const yy = y + tituloH + filaH * i;
      doc.strokeColor(COLORS.border).rect(xRight, yy, colW, filaH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(label, xRight + 3, yy + 4, { width: colW - 6, lineBreak: false });
      const labelW = doc.widthOfString(label) + 6;
      doc.font('Helvetica').fontSize(6.5);
      doc.text(valor?.trim() || '—', xRight + labelW + 2, yy + 4, {
        width: colW - labelW - 6,
        height: filaH - 6,
        ellipsis: true,
      });
    });

    return y + totalH;
  }

  private _drawFirmasVibracionCuerpo(
    doc: PDFKit.PDFDocument,
    y: number,
    d: VibracionCuerpoCompletoFichaPdfData,
    maxBottom: number,
  ): number {
    return this._drawFirmasVibracionTres(doc, y, {
      nombreColaborador: d.nombreColaborador,
      monitorista: d.monitorista,
      firmas: d.firmas,
    }, maxBottom);
  }

  /** Hay hoja 2 solo si la ficha trae análisis gráfico CSV o evidencia visual. */
  private _manoBrazoTieneAnexos(d: VibracionManoBrazoFichaPdfData): boolean {
    const grafica = d.graficaCsvUrl ? this._resolveUploadPath(d.graficaCsvUrl) : null;
    return (!!grafica && existsSync(grafica)) || (d.fotos?.length ?? 0) > 0;
  }

  private _renderVibracionPagina1(
    doc: PDFKit.PDFDocument,
    d: VibracionManoBrazoFichaPdfData,
    conAnexos = true,
  ) {
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - VIBRACIÓN MANO-BRAZO',
      16,
      d.codigoEvaluacion,
    );
    y += 12;
    y = this._drawDatosGeneralesVibracion(doc, y, d, 12);
    y += 12;
    y = this._drawRow2Inline(
      doc,
      y,
      'VIBRÓMETRO (MARCA / MODELO)',
      d.vibrometroMarcaModelo,
      Math.round(USABLE_W * 0.62),
      126,
      'N° DE SERIE',
      d.vibrometroSerie,
      64,
    );
    y = this._drawRow2Inline(
      doc,
      y,
      'HORA DE INICIO',
      d.horaInicio,
      Math.round(USABLE_W * 0.5),
      126,
      'HORA DE FINALIZACIÓN',
      d.horaFin,
      104,
    );
    y = this._drawVibracionMedicionGrid(doc, y, {
      tituloIzq: 'TIPO DE ADAPTADOR',
      valorIzq: d.tipoAdaptador,
      coef: [d.coefFrecX, d.coefFrecY, d.coefFrecZ],
      factorK: [d.factorKX, d.factorKY, d.factorKZ],
      tiempoExpCont: d.tiempoExpCont,
      tiempoExpDiaria: d.tiempoExpDiaria,
    });
    y = this._drawTareasVibracion(doc, y, d.filasTareas, 0);
    y = this._drawResultadosVibracion(doc, y, d.filasResultados);
    y = this._drawRow1(doc, y, 'DESCRIPCIÓN DE CICLOS DE TRABAJO', d.descripcionCiclos, 32, 56, true);
    y = this._drawEquipoVibracionConAmbiente(doc, y, d.equipoVibracion, [
      {
        titulo: 'DESCRIPCIÓN DEL AMBIENTE / OBSERVACIONES',
        texto: [d.descripcionAmbiente, d.observaciones]
          .map((t) => t?.trim())
          .filter((t) => t && t !== '—')
          .join('\n'),
      },
    ]);

    if (!conAnexos) {
      // Ficha de una sola hoja: las firmas son obligatorias, así que se anclan
      // al fondo de la hoja 1 igual que harían al pie de la hoja 2.
      const firmasBottom = PAGE2_CONTENT_BOTTOM - 12;
      const firmasY = Math.max(y, firmasBottom - VMB_FIRMAS_H - 8);
      this._drawFirmasVibracion(doc, firmasY, d, firmasBottom + 4);
      this._drawPiePagina2(doc, d);
    }
  }

  private _renderVibracionPagina2(doc: PDFKit.PDFDocument, d: VibracionManoBrazoFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - VIBRACIÓN MANO-BRAZO',
      16,
      d.codigoEvaluacion,
    );
    y += 12;
    y = this._drawGraficaCsv(doc, y, d.graficaCsvUrl, PAGE2_CONTENT_BOTTOM);
    y = this._drawEvidenciaVisual(doc, y, d.fotos, PAGE2_CONTENT_BOTTOM);

    // Las firmas se anclan al fondo de la hoja dejando 12px libres antes del pie.
    // `_drawFirmasVibracion` añade 8px de aire propio, de ahí el desplazamiento.
    const firmasBottom = PAGE2_CONTENT_BOTTOM - 12;
    const firmasY = firmasBottom - VMB_FIRMAS_H - 8;
    this._drawFirmasVibracion(doc, Math.max(y, firmasY), d, firmasBottom + 4);
    this._drawPiePagina2(doc, d);
  }

  /**
   * Rejilla mixta del formato en papel: la primera columna (TIPO DE ADAPTADOR en
   * mano-brazo, POSICIÓN DEL SENSOR en cuerpo entero) ocupa el alto completo,
   * COEFICIENTE DE FRECUENCIA / FACTOR K se subdividen en tres filas (EJE X/Y/Z) y
   * la columna derecha alterna TIEMPO DE EXP. CONT. / DIARIA.
   *
   * `opcionesIzq` convierte la columna izquierda en una lista marcable (ASIENTO /
   * PIES / RESPALDAR). `valorIzq` puede traer varias opciones unidas por " / "
   * (la posición del sensor es multiselección), así que se marca cada una que
   * aparezca como token del valor.
   */
  private _drawVibracionMedicionGrid(
    doc: PDFKit.PDFDocument,
    y: number,
    g: {
      tituloIzq: string;
      valorIzq: string;
      opcionesIzq?: string[];
      coef: [string, string, string];
      factorK: [string, string, string];
      tiempoExpCont: string;
      tiempoExpDiaria: string;
      anchoIzq?: number;
    },
  ): number {
    const subH = 14;
    const headH = 13;
    const totalH = headH + subH * 3;
    const colAdapt = g.anchoIzq ?? 108;
    const colCoef = 150;
    const colFactor = 150;
    const colTiempo = USABLE_W - colAdapt - colCoef - colFactor;
    const xAdapt = PAGE.margin;
    const xCoef = xAdapt + colAdapt;
    const xFactor = xCoef + colCoef;
    const xTiempo = xFactor + colFactor;

    const headCell = (x: number, w: number, texto: string) => {
      doc.fillColor(COLORS.headerBg).rect(x, y, w, headH).fill();
      doc.strokeColor(COLORS.border).rect(x, y, w, headH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(texto, x + 2, y + 4, { width: w - 4, align: 'center', lineBreak: false });
    };
    headCell(xAdapt, colAdapt, g.tituloIzq);
    headCell(xCoef, colCoef, 'COEFICIENTE DE FRECUENCIA');
    headCell(xFactor, colFactor, 'FACTOR K');
    headCell(xTiempo, colTiempo, 'TIEMPO DE EXP. CONT.');

    const yBody = y + headH;
    if (g.opcionesIzq?.length) {
      const optLabelW = Math.round(colAdapt * 0.62);
      const normaliza = (t: string) =>
        (t || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();
      // `valorIzq` llega como "ASIENTO / PIES" cuando se marcó más de una posición.
      const seleccionadas = new Set(
        (g.valorIzq || '')
          .split('/')
          .map((t) => normaliza(t))
          .filter((t) => t && t !== '—'),
      );
      g.opcionesIzq.slice(0, 3).forEach((opt, i) => {
        const yy = yBody + subH * i;
        doc.fillColor(COLORS.headerBg).rect(xAdapt, yy, optLabelW, subH).fill();
        doc.strokeColor(COLORS.border).rect(xAdapt, yy, optLabelW, subH).stroke();
        doc.strokeColor(COLORS.border).rect(xAdapt + optLabelW, yy, colAdapt - optLabelW, subH).stroke();
        doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
        doc.text(opt, xAdapt + 2, yy + 4, { width: optLabelW - 4, align: 'center', lineBreak: false });
        if (seleccionadas.has(normaliza(opt))) {
          doc.font('Helvetica-Bold').fontSize(8);
          doc.text('X', xAdapt + optLabelW + 2, yy + 3, {
            width: colAdapt - optLabelW - 4,
            align: 'center',
            lineBreak: false,
          });
        }
      });
    } else {
      doc.strokeColor(COLORS.border).rect(xAdapt, yBody, colAdapt, subH * 3).stroke();
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7.5);
      doc.text(g.valorIzq || '—', xAdapt + 3, yBody + subH * 1.5 - 5, {
        width: colAdapt - 6,
        align: 'center',
        lineBreak: false,
      });
    }

    const ejes = ['EJE X', 'EJE Y', 'EJE Z'];
    const coefVals = g.coef;
    const factorVals = g.factorK;
    const ejeLabelW = 52;

    const parCeldas = (x: number, w: number, vals: string[]) => {
      vals.forEach((v, i) => {
        const yy = yBody + subH * i;
        doc.fillColor(COLORS.headerBg).rect(x, yy, ejeLabelW, subH).fill();
        doc.strokeColor(COLORS.border).rect(x, yy, ejeLabelW, subH).stroke();
        doc.strokeColor(COLORS.border).rect(x + ejeLabelW, yy, w - ejeLabelW, subH).stroke();
        doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
        doc.text(ejes[i], x + 2, yy + 4, { width: ejeLabelW - 4, align: 'center', lineBreak: false });
        doc.font('Helvetica').fontSize(7);
        doc.text(v || '—', x + ejeLabelW + 3, yy + 4, {
          width: w - ejeLabelW - 6,
          align: 'center',
          lineBreak: false,
        });
      });
    };
    parCeldas(xCoef, colCoef, coefVals);
    parCeldas(xFactor, colFactor, factorVals);

    // Columna derecha: valor de EXP. CONT. (cuya etiqueta está en la cabecera),
    // luego etiqueta + valor de EXP. DIARIA en las dos filas restantes.
    doc.strokeColor(COLORS.border).rect(xTiempo, yBody, colTiempo, subH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
    doc.text(g.tiempoExpCont || '—', xTiempo + 3, yBody + 4, {
      width: colTiempo - 6,
      align: 'center',
      lineBreak: false,
    });

    const yDiariaLabel = yBody + subH;
    doc.fillColor(COLORS.headerBg).rect(xTiempo, yDiariaLabel, colTiempo, subH).fill();
    doc.strokeColor(COLORS.border).rect(xTiempo, yDiariaLabel, colTiempo, subH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    doc.text('TIEMPO DE EXP DIARIA', xTiempo + 2, yDiariaLabel + 4, {
      width: colTiempo - 4,
      align: 'center',
      lineBreak: false,
    });

    const yDiariaVal = yDiariaLabel + subH;
    doc.strokeColor(COLORS.border).rect(xTiempo, yDiariaVal, colTiempo, subH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
    doc.text(g.tiempoExpDiaria || '—', xTiempo + 3, yDiariaVal + 4, {
      width: colTiempo - 6,
      align: 'center',
      lineBreak: false,
    });

    return y + totalH;
  }

  private _drawTareasVibracion(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaTareaVibracionPdf[],
    gapFinal = 4,
  ): number {
    const headers = [
      'N°',
      'HORA INICIO',
      'HORA FIN',
      'DESCRIPCIÓN DE TAREAS DEL PUESTO MONITOREADO',
      'UBICACIÓN',
    ];
    const widths = [22, 48, 48, USABLE_W - 22 - 48 - 48 - 88, 88];
    const headerH = 18;
    const filasCount = 3;
    const rowH = 18;
    const rows = filasVisibles<FilaTareaVibracionPdf>(
      filas,
      { horaInicio: '', horaFin: '', descripcion: '', ubicacion: '' },
      filasCount,
    );
    const totalH = headerH + rowH * rows.length;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    doc.font('Helvetica').fontSize(6);
    rows.forEach((row, idx) => {
      const cells = [
        String(idx + 1).padStart(2, '0'),
        row.horaInicio || (row.hora?.split(' - ')[0] ?? ''),
        row.horaFin || (row.hora?.split(' - ')[1] ?? ''),
        row.descripcion,
        row.ubicacion,
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '—', x + 2, y + 4, { width: widths[i] - 4, lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    });
    return y + gapFinal;
  }

  private _drawResultadosVibracion(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaResultadoVibracionPdf[],
  ): number {
    const titleH = 16;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text('RESULTADOS DE EVALUACIÓN', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH;

    const headers = ['N°', 'Aeqx', 'Aeqy', 'Aeqz', 'Aeqt', 'EQUIPO DE PROTECCIÓN UTILIZADO'];
    const widths = [22, 52, 52, 52, 52, USABLE_W - 22 - 52 * 4];
    const headerH = 18;
    const filasCount = 3;
    const rowH = 18;
    const rows = filasVisibles<FilaResultadoVibracionPdf>(
      filas,
      { aeqx: '', aeqy: '', aeqz: '', aeqt: '', epp: '' },
      filasCount,
    );
    const totalH = headerH + rowH * rows.length;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    doc.font('Helvetica').fontSize(6);
    rows.forEach((row, idx) => {
      const cells = [
        String(idx + 1).padStart(2, '0'),
        row.aeqx,
        row.aeqy,
        row.aeqz,
        row.aeqt,
        row.epp,
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '—', x + 2, y + 4, { width: widths[i] - 4, lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  /**
   * Bloque del formato en papel donde el equipo se lista en vertical (etiqueta a la
   * izquierda, valor a la derecha) y la columna derecha se reparte entre una o más
   * secciones de texto libre (ambiente, observaciones, zona de tránsito…).
   *
   * `tituloIzq` añade una fila de título que abarca las dos celdas de la izquierda
   * (DETALLES DEL EQUIPO O HERRAMIENTA DE TRABAJO en cuerpo entero).
   */
  private _drawEquipoVibracionConAmbiente(
    doc: PDFKit.PDFDocument,
    y: number,
    eq: EquipoVibracionPdf,
    secciones: Array<{ titulo: string; texto: string }>,
    tituloIzq?: string,
  ): number {
    const filas: Array<[string, string]> = [
      ['EQUIPO', eq.equipo],
      ['MARCA', eq.marca],
      ['MODELO', eq.modelo],
      ['CÓDIGO', eq.codigo],
      ['FECHA DE FABRICACIÓN', eq.fechaFabricacion],
      ['FECHA DE FUNCIONAMIENTO', eq.fechaFuncionamiento],
      ['FRECUENCIA DE MANTENIMIENTO', eq.frecMantenimiento],
      ['FECHA DE ULTIMO MANTENIMIENTO', eq.fechaUltMantenimiento],
    ];
    const rowH = 15;
    const tituloH = tituloIzq ? rowH : 0;
    const totalH = tituloH + rowH * filas.length;
    const leftW = Math.round(USABLE_W / 2);
    const labelW = Math.round(leftW * 0.58);
    const rightW = USABLE_W - leftW;
    const xRight = PAGE.margin + leftW;

    if (tituloIzq) {
      doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, leftW, tituloH).fill();
      doc.strokeColor(COLORS.border).rect(PAGE.margin, y, leftW, tituloH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(tituloIzq, PAGE.margin + 3, y + 4.5, {
        width: leftW - 6,
        align: 'center',
        lineBreak: false,
      });
    }

    filas.forEach(([label, valor], i) => {
      const yy = y + tituloH + rowH * i;
      doc.fillColor(COLORS.headerBg).rect(PAGE.margin, yy, labelW, rowH).fill();
      doc.strokeColor(COLORS.border).rect(PAGE.margin, yy, labelW, rowH).stroke();
      doc.strokeColor(COLORS.border).rect(PAGE.margin + labelW, yy, leftW - labelW, rowH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(label, PAGE.margin + 3, yy + 4.5, {
        width: labelW - 6,
        align: 'center',
        lineBreak: false,
      });
      // El valor debe caber en una sola línea: se reduce la fuente hasta 5pt y,
      // si aún desborda, se recorta con elipsis para no invadir la fila siguiente.
      const valorTexto = valor?.trim() || '—';
      const valueW = leftW - labelW - 6;
      let fs = 7;
      doc.font('Helvetica');
      while (fs > 5 && doc.fontSize(fs).widthOfString(valorTexto) > valueW) fs -= 0.25;
      doc.fontSize(fs);
      doc.text(valorTexto, PAGE.margin + labelW + 3, yy + (rowH - fs) / 2, {
        width: valueW,
        height: rowH - 4,
        lineBreak: false,
        ellipsis: true,
      });
    });

    const headH = 14;
    const seccionH = totalH / Math.max(1, secciones.length);
    secciones.forEach((sec, i) => {
      const yy = y + seccionH * i;
      doc.fillColor(COLORS.headerBg).rect(xRight, yy, rightW, headH).fill();
      doc.strokeColor(COLORS.border).rect(xRight, yy, rightW, headH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(sec.titulo, xRight + 3, yy + 4, {
        width: rightW - 6,
        align: 'center',
        lineBreak: false,
      });

      const bodyY = yy + headH;
      const bodyH = seccionH - headH;
      doc.strokeColor(COLORS.border).rect(xRight, bodyY, rightW, bodyH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(6.5);
      doc.text(sec.texto?.trim() || '—', xRight + 4, bodyY + 3, {
        width: rightW - 8,
        height: Math.max(6, bodyH - 5),
        ellipsis: true,
      });
    });

    return y + totalH;
  }

  private _drawFirmasVibracion(
    doc: PDFKit.PDFDocument,
    y: number,
    d: VibracionManoBrazoFichaPdfData,
    maxBottom: number,
  ): number {
    return this._drawFirmasVibracionTres(doc, y, {
      nombreColaborador: d.nombreColaborador,
      monitorista: d.monitorista,
      firmas: d.firmas,
    }, maxBottom);
  }

  private _drawFirmasVibracionTres(
    doc: PDFKit.PDFDocument,
    y: number,
    d: { nombreColaborador: string; monitorista: string | null; firmas: FirmaPdfData[] },
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    const blockH = Math.min(95, Math.max(72, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    const soma = d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');

    const bloques = [
      { titulo: 'COLABORADOR', nombre: trabajador?.nombre ?? d.nombreColaborador, url: trabajador?.firmaImagenUrl },
      { titulo: 'MONITORISTA', nombre: monitorista?.nombre ?? d.monitorista, url: monitorista?.firmaImagenUrl },
      { titulo: 'JEFE SSOMAC / SUPERVISOR', nombre: soma?.nombre, url: soma?.firmaImagenUrl },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center' });

      const imgY = y + 18;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: 40, fit: [colW - 12, 40] });
          } catch {
            doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 22, { width: colW - 8 });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 12, { width: colW - 8 });
    });

    return y + blockH;
  }

  /**
   * Hay hoja 2 solo si la ficha trae análisis gráfico CSV o evidencia visual.
   * La evolución temporal cuenta también: es el respaldo que la hoja 2 dibuja
   * cuando el SVG del análisis gráfico no está en disco, así que sin ella en la
   * condición se perdería el gráfico al colapsar la ficha a una sola hoja.
   */
  private _sonometriaTieneAnexos(d: SonometriaFichaPdfData): boolean {
    const grafica = d.graficaCsvUrl ? this._resolveUploadPath(d.graficaCsvUrl) : null;
    if (!!grafica && existsSync(grafica)) return true;
    if ((d.fotos?.length ?? 0) > 0) return true;
    return !!d.incluirGraficaPdf && (d.serieTemporal?.length ?? 0) >= 2;
  }

  private _renderSonometriaPagina1(
    doc: PDFKit.PDFDocument,
    d: SonometriaFichaPdfData,
    conAnexos = true,
  ) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoEvaluacion, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - SONOMETRÍA DE RUIDO");
    y = this._drawRow3Inline(doc, y, 'EMPRESA', d.empresa, 'SEDE', d.sede, 'FECHA', this._fmtDate(d.fechaCampo));
    y += 12;
    y = this._drawEquipoRowLR(doc, y, 'SONÓMETRO\n(MARCA / MODELO)', d.sonometroMarcaModelo, d.sonometroSerie);
    y = this._drawEquipoRowLR(doc, y, 'CALIBRADOR\n(MARCA / MODELO)', d.calibradorMarcaModelo, d.calibradorSerie);
    y = this._drawRow2LR(doc, y, 'TASA DE CAMBIO /\nPONDERACIÓN / RESPUESTA', d.tasaPonderacionRespuesta, 'AMBIENTE (CERRO/ABIERTO)', d.ambiente);
    y += 12;
    y = this._drawHoraCodigoRow(doc, y, d);
    y = this._drawBanner2(doc, y, '', 'RESULTADOS DE EVALUACIÓN');
    y = this._drawResultadosSonometria(doc, y, d);
    y += 12;
    y = this._drawBanner2(doc, y, '', 'DATOS DE EVALUACIÓN');
    y = this._drawEvaluacionSonometria(doc, y, d);
    y += 12;
    y = this._drawBanner2(doc, y, '', 'DATOS DE LA(S) FUENTE(S)');
    y = this._drawFuentesSonometriaPag2(doc, y, d.filasFuente);
    y = this._drawBanner2(doc, y, '', 'DESCRIPCIÓN DE LA(S) FUENTE(S) DE RUIDO');
    y = this._drawDescripcionFuenteHorizontal(doc, y, 'FUENTE 1', d.descripcionFuente1);
    y = this._drawDescripcionFuenteHorizontal(doc, y, 'FUENTE 2', d.descripcionFuente2);
    y = this._drawDescripcionFuenteHorizontal(doc, y, 'FUENTE 3', d.descripcionFuente3);
    y += 12;
    y = this._drawRow2(
      doc,
      y,
      'DESCRIPCIÓN DEL AMBIENTE',
      d.descripcionAmbiente,
      'OBSERVACIONES',
      d.observaciones,
      40,
      56,
    );
    const percentiles = d.percentiles ?? [];
    const hayPerfil = !!d.incluirGraficaPdf && percentiles.length >= 2;

    if (conAnexos) {
      if (hayPerfil) this._drawPerfilLnSonometria(doc, y, percentiles, PAGE1_CONTENT_BOTTOM);
      return;
    }

    // Ficha de una sola hoja: las firmas son obligatorias en la hoja 1, así que
    // se anclan al fondo primero y el perfil Ln se conforma con el hueco que
    // quede por encima.
    const firmasY = PAGE2_CONTENT_BOTTOM - SONO_FIRMAS_H;
    const perfilCabe = hayPerfil && y + PERFIL_LN_H <= firmasY;
    if (perfilCabe) this._drawPerfilLnSonometria(doc, y, percentiles, firmasY);
    this._drawFirmasSonometria(doc, firmasY, d, PAGE2_CONTENT_BOTTOM);
    this._drawPiePagina2(doc, d);

    // Si el perfil no entra junto a las firmas se va a una hoja propia; mover
    // las firmas fuera de la primera hoja no es opción.
    if (hayPerfil && !perfilCabe) {
      doc.addPage();
      const y2 = this._drawHeader(
        doc,
        PAGE.margin,
        d.codigoEvaluacion,
        d.versionDocumento,
        d.fechaDocumento,
        undefined,
        'FICHA DE CAMPO - SONOMETRÍA DE RUIDO',
      );
      this._drawPerfilLnSonometria(doc, y2 + 4, percentiles, PAGE2_CONTENT_BOTTOM);
      this._drawPiePagina2(doc, d);
    }
  }

  private _renderSonometriaPagina2(doc: PDFKit.PDFDocument, d: SonometriaFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoEvaluacion, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - SONOMETRÍA DE RUIDO");
    y += 4;
    const yAntesGrafica = y;
    y = this._drawGraficaCsv(doc, y, d.graficaCsvUrl, PAGE2_CONTENT_BOTTOM);
    // "ANÁLISIS GRÁFICO (CSV)" y "EVOLUCIÓN TEMPORAL" se generan de la MISMA
    // serie (`generarGraficaExposicionSvg(serieTemporal)`), así que dibujar ambos
    // repetía el gráfico. La evolución temporal solo se dibuja como respaldo
    // cuando no hay gráfica CSV disponible (p. ej. su archivo SVG no está en disco).
    const graficaCsvDibujada = y !== yAntesGrafica;
    if (
      !graficaCsvDibujada &&
      d.incluirGraficaPdf &&
      d.serieTemporal &&
      d.serieTemporal.length >= 2
    ) {
      y = this._drawEvolucionTemporalSonometria(doc, y, d.serieTemporal, PAGE2_CONTENT_BOTTOM);
    }
    y = this._drawEvidenciaVisual(doc, y, d.fotos, PAGE2_CONTENT_BOTTOM - 158);
    const firmasY = PAGE2_CONTENT_BOTTOM - 148;
    this._drawFirmasSonometria(doc, firmasY, d, PAGE2_CONTENT_BOTTOM);
    this._drawPiePagina2(doc, d);
  }

  private _drawHoraCodigoRow(doc: PDFKit.PDFDocument, y: number, d: SonometriaFichaPdfData): number {
    const h = 22;
    const col1W = Math.round(USABLE_W * 0.38);
    const col2W = Math.round(USABLE_W * 0.38);
    const col3W = USABLE_W - col1W - col2W;
    const labelFontSize = 6.5;
    const valueFontSize = 7.5;
    const labelW1 = 80;
    const labelW2 = 110;
    const labelW3 = 30;

    const x1 = PAGE.margin;
    const x2 = x1 + col1W;
    const x3 = x2 + col2W;

    doc.fillColor(COLORS.headerBg).rect(x1, y, labelW1, h).fill();
    doc.fillColor(COLORS.headerBg).rect(x2, y, labelW2, h).fill();
    doc.fillColor(COLORS.headerBg).rect(x3, y, labelW3, h).fill();

    doc.strokeColor(COLORS.border).rect(x1, y, col1W, h).stroke();
    doc.strokeColor(COLORS.border).rect(x2, y, col2W, h).stroke();
    doc.strokeColor(COLORS.border).rect(x3, y, col3W, h).stroke();

    const textY = y + (h / 2) - 3;

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(labelFontSize);
    doc.text('HORA DE INICIO', x1 + 4, textY, { width: labelW1 - 8, lineBreak: false });
    doc.font('Helvetica').fontSize(valueFontSize);
    doc.text(d.horaInicio || '—', x1 + labelW1 + 4, textY, { width: col1W - labelW1 - 8, lineBreak: false });

    doc.font('Helvetica-Bold').fontSize(labelFontSize);
    doc.text('HORA DE FINALIZACIÓN', x2 + 4, textY, { width: labelW2 - 8, lineBreak: false });
    doc.font('Helvetica').fontSize(valueFontSize);
    doc.text(d.horaFin || '—', x2 + labelW2 + 4, textY, { width: col2W - labelW2 - 8, lineBreak: false });

    doc.font('Helvetica-Bold').fontSize(labelFontSize);
    doc.text('COD.', x3 + 4, textY, { width: labelW3 - 8, lineBreak: false });
    doc.font('Helvetica').fontSize(valueFontSize);
    doc.text('SO -', x3 + labelW3 + 4, textY, { width: col3W - labelW3 - 8, lineBreak: false });

    return y + h;
  }

  private _drawResultadosSonometria(doc: PDFKit.PDFDocument, y: number, d: SonometriaFichaPdfData): number {
    const headers = [
      'PRE-CALIBRACIÓN',
      'POST-CALIBRACIÓN',
      'L máx.',
      'L min.',
      'L pico',
      'DOSIS',
      'Leq.',
      'TWA (12)',
    ];
    const vals = [
      d.precalibracion,
      d.postcalibracion,
      d.lMax,
      d.lMin,
      d.lPico,
      d.dosis,
      d.leq,
      d.twa12,
    ];
    const colW = USABLE_W / headers.length;
    const h = 36;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, 14).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((hdr, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + h).stroke(COLORS.border);
      doc.text(hdr, x + 2, y + 2, { width: colW - 4, align: 'center' });
      x += colW;
    });
    x = PAGE.margin;
    doc.font('Helvetica').fontSize(7);
    vals.forEach((v, i) => {
      doc.text(v || '—', x + 2, y + 18, { width: colW - 4, align: 'center' });
      x += colW;
    });
    return y + h + 4;
  }

  private _drawEvaluacionSonometria(doc: PDFKit.PDFDocument, y: number, d: SonometriaFichaPdfData): number {
    const headers = ['ÁREA EVALUADA', 'PUESTOS QUE LABORAN DENTRO DEL ÁREA EVALUADA', 'PROTECCIÓN AUDITIVA (detallar)'];
    const areaW = Math.round(USABLE_W * 0.22);
    const puestoW = Math.round(USABLE_W * 0.45);
    const protW = USABLE_W - areaW - puestoW;
    const headerH = 18;
    const filas = 4;
    const rowH = 20;
    const rows = filasVisibles(
      d.filasEvaluacion,
      { puesto: '', proteccionAuditiva: '' },
      filas,
    );
    const bodyH = rowH * rows.length;
    const totalH = headerH + bodyH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text(headers[0], PAGE.margin + 3, y + 4, { width: areaW - 6, align: 'center' });
    doc.text(headers[1], PAGE.margin + areaW + 3, y + 4, { width: puestoW - 6, align: 'center' });
    doc.text(headers[2], PAGE.margin + areaW + puestoW + 3, y + 4, { width: protW - 6, align: 'center' });
    doc.moveTo(PAGE.margin + areaW, y).lineTo(PAGE.margin + areaW, y + totalH).stroke(COLORS.border);
    doc.moveTo(PAGE.margin + areaW + puestoW, y).lineTo(PAGE.margin + areaW + puestoW, y + totalH).stroke(COLORS.border);
    y += headerH;

    doc.font('Helvetica').fontSize(6.5);
    const areaText = d.areaEvaluada || '—';
    const areaTextY = y + (bodyH / 2) - 4;
    doc.text(areaText, PAGE.margin + 3, areaTextY, { width: areaW - 6 });

    for (const row of rows) {
      doc.rect(PAGE.margin + areaW, y, puestoW + protW, rowH).stroke(COLORS.border);
      doc.text(row.puesto || '—', PAGE.margin + areaW + 3, y + 5, { width: puestoW - 6 });
      doc.text(row.proteccionAuditiva || '—', PAGE.margin + areaW + puestoW + 3, y + 5, { width: protW - 6 });
      doc.moveTo(PAGE.margin + areaW + puestoW, y).lineTo(PAGE.margin + areaW + puestoW, y + rowH).stroke(COLORS.border);
      y += rowH;
    }
    return y + 4;
  }

  private _drawFuentesSonometria(doc: PDFKit.PDFDocument, y: number, filas: FilaFuenteSonometriaPdf[]): number {
    const headers = [
      'FUENTE(S) DE RUIDO',
      'HORARIO DE OPERACIÓN',
      'MARCA',
      'MODELO',
      'N° SERIE',
      'PUESTO EXPUESTO DIRECTAMENTE',
      'JORNADA LABORAL',
    ];
    const widths = [90, 70, 60, 60, 60, USABLE_W - 90 - 70 - 60 - 60 - 60 - 60, 60];
    const headerH = 18;
    const filasCount = 4;
    const rowH = 20;
    const rows = filasVisibles<FilaFuenteSonometriaPdf>(
      filas,
      { fuente: '', horaInicio: '', horaFin: '', marca: '', modelo: '', serie: '', puestoExpuesto: '', jornada: '' },
      filasCount,
    );
    const totalH = headerH + rowH * rows.length;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    doc.font('Helvetica').fontSize(6);
    for (const row of rows) {
      if (y + rowH > PAGE1_CONTENT_BOTTOM) break;
      const cells = [
        row.fuente,
        rangoHorarioAmPm(row.horaInicio, row.horaFin),
        row.marca,
        row.modelo,
        row.serie,
        row.puestoExpuesto,
        row.jornada,
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '—', x + 2, y + 5, { width: widths[i] - 4, lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    }
    return y;
  }

  private _drawFuentesSonometriaPag2(doc: PDFKit.PDFDocument, y: number, filas: FilaFuenteSonometriaPdf[]): number {
    const headers = [
      'FUENTE(S) DE RUIDO',
      'HORA\nINICIO',
      'HORA\nFIN',
      'MARCA',
      'MODELO',
      'N° SERIE',
      'PUESTO EXPUESTO\nDIRECTAMENTE',
      'JORNADA\nLABORAL',
    ];
    const widths = [92, 40, 40, 66, 58, 58, USABLE_W - 92 - 40 - 40 - 66 - 58 - 58 - 55, 55];
    const headerH = 22;
    const filasCount = 4;
    const rowH = 18;
    const rows = filasVisibles<FilaFuenteSonometriaPdf>(
      filas,
      { fuente: '', horaInicio: '', horaFin: '', marca: '', modelo: '', serie: '', puestoExpuesto: '', jornada: '' },
      filasCount,
    );
    const totalH = headerH + rowH * rows.length;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 3, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    doc.font('Helvetica').fontSize(6);
    for (const row of rows) {
      const cells = [
        row.fuente,
        row.horaInicio,
        row.horaFin,
        row.marca,
        row.modelo,
        row.serie,
        row.puestoExpuesto,
        row.jornada,
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '—', x + 2, y + 4, { width: widths[i] - 4, lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    }
    return y;
  }

  private _drawDescripcionFuenteHorizontal(doc: PDFKit.PDFDocument, y: number, label: string, value: string): number {
    const h = 20;
    const labelW = 60;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.moveTo(PAGE.margin + labelW, y).lineTo(PAGE.margin + labelW, y + h).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, PAGE.margin + 4, y + 6, { width: labelW - 8, lineBreak: false });
    doc.font('Helvetica').fontSize(7);
    doc.text(value || '—', PAGE.margin + labelW + 4, y + 6, { width: USABLE_W - labelW - 8, lineBreak: false });
    return y + h;
  }

  private _drawPerfilLnSonometria(
    doc: PDFKit.PDFDocument,
    y: number,
    pts: { percentil: number; nivel: number }[],
    maxBottom: number,
  ): number {
    if (pts.length < 2) return y;

    const height = 130;
    if (y + height + 24 > maxBottom) {
      doc.addPage();
      y = PAGE.margin;
    }

    const titleH = 16;
    y += 6;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7.5);
    doc.text('PERFIL ESTADÍSTICO Ln', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH + 4;

    const padL = 32;
    const padR = 8;
    const padT = 8;
    const padB = 14;
    const x = PAGE.margin;
    const plotX = x + padL;
    const plotY = y + padT;
    const plotW = USABLE_W - padL - padR;
    const plotH = height - padT - padB;

    doc.roundedRect(x, y, USABLE_W, height, 3).fillAndStroke('#0e1c2f', COLORS.border);

    const xs = pts.map((p) => p.percentil);
    const ys = pts.map((p) => p.nivel);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    let yMin = Math.min(...ys);
    let yMax = Math.max(...ys);
    if (yMax <= yMin) yMax = yMin + 10;
    const yPad = (yMax - yMin) * 0.05;
    yMin -= yPad;
    yMax += yPad;

    const toX = (v: number) => plotX + ((v - xMin) / (xMax - xMin || 1)) * plotW;
    const toY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    doc.font('Helvetica-Bold').fontSize(6).fillColor('#94a3b8');
    doc.text('dB(A)', x + USABLE_W - 28, y + 2, { width: 26, align: 'right', lineBreak: false });

    const yTicks = 4;
    doc.font('Helvetica').fontSize(5.5).fillColor('#94a3b8');
    for (let i = 0; i <= yTicks; i++) {
      const val = yMin + ((yMax - yMin) * i) / yTicks;
      const yPx = toY(val);
      doc.moveTo(plotX, yPx).lineTo(plotX + plotW, yPx).lineWidth(0.4).stroke('#1e2d40');
      const labelY = i === yTicks ? yPx + 1 : yPx - 3;
      doc.text(val.toFixed(1), x + 1, labelY, { width: padL - 4, align: 'left', lineBreak: false });
    }

    const xTicks = 5;
    for (let i = 0; i <= xTicks; i++) {
      const val = xMin + ((xMax - xMin) * i) / xTicks;
      const xPx = toX(val);
      const label = `L${Math.round(val)}`;
      doc.text(label, xPx - 12, y + height - padB + 3, { width: 24, align: 'center', lineBreak: false });
    }

    doc.moveTo(toX(pts[0].percentil), toY(pts[0].nivel));
    for (let i = 1; i < pts.length; i++) {
      doc.lineTo(toX(pts[i].percentil), toY(pts[i].nivel));
    }
    doc.lineWidth(1.5).stroke('#22d3ee');

    return y + height + 6;
  }

  private _drawEvolucionTemporalSonometria(
    doc: PDFKit.PDFDocument,
    y: number,
    pts: { minuto: number; nivel: number }[],
    maxBottom: number,
  ): number {
    if (pts.length < 2) return y;

    const height = 130;
    if (y + height + 24 > maxBottom) {
      doc.addPage();
      y = PAGE.margin;
    }

    const titleH = 16;
    y += 6;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7.5);
    doc.text('EVOLUCIÓN TEMPORAL', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH + 4;

    const padL = 32;
    const padR = 8;
    const padT = 8;
    const padB = 14;
    const x = PAGE.margin;
    const plotX = x + padL;
    const plotY = y + padT;
    const plotW = USABLE_W - padL - padR;
    const plotH = height - padT - padB;

    doc.roundedRect(x, y, USABLE_W, height, 3).fillAndStroke('#0e1c2f', COLORS.border);

    const xs = pts.map((p) => p.minuto);
    const ys = pts.map((p) => p.nivel);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    let yMin = Math.min(...ys);
    let yMax = Math.max(...ys);
    if (yMax <= yMin) yMax = yMin + 10;
    const yPad = (yMax - yMin) * 0.05;
    yMin -= yPad;
    yMax += yPad;

    const toX = (v: number) => plotX + ((v - xMin) / (xMax - xMin || 1)) * plotW;
    const toY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    doc.font('Helvetica-Bold').fontSize(6).fillColor('#94a3b8');
    doc.text('dB(A)', x + USABLE_W - 28, y + 2, { width: 26, align: 'right', lineBreak: false });

    const yTicks = 4;
    doc.font('Helvetica').fontSize(5.5).fillColor('#94a3b8');
    for (let i = 0; i <= yTicks; i++) {
      const val = yMin + ((yMax - yMin) * i) / yTicks;
      const yPx = toY(val);
      doc.moveTo(plotX, yPx).lineTo(plotX + plotW, yPx).lineWidth(0.4).stroke('#1e2d40');
      const labelY = i === yTicks ? yPx + 1 : yPx - 3;
      doc.text(val.toFixed(1), x + 1, labelY, { width: padL - 4, align: 'left', lineBreak: false });
    }

    const xTicks = 5;
    for (let i = 0; i <= xTicks; i++) {
      const val = xMin + ((xMax - xMin) * i) / xTicks;
      const xPx = toX(val);
      const label = `${Math.round(val)}min`;
      doc.text(label, xPx - 12, y + height - padB + 3, { width: 24, align: 'center', lineBreak: false });
    }

    doc.moveTo(toX(pts[0].minuto), toY(pts[0].nivel));
    for (let i = 1; i < pts.length; i++) {
      doc.lineTo(toX(pts[i].minuto), toY(pts[i].nivel));
    }
    doc.lineWidth(1.5).stroke('#22d3ee');

    return y + height + 6;
  }

  private _drawFirmasSonometria(
    doc: PDFKit.PDFDocument,
    y: number,
    d: SonometriaFichaPdfData,
    _maxBottom: number,
  ): number {
    y += 12;
    const colW = USABLE_W / 3;

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    const soma =
      d.firmas.find((f) => (f.rol === 'soma' || f.rol === 'cliente') && f.firmaImagenUrl) ??
      d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');

    const bloques = [
      { titulo: 'COLABORADOR', noAplica: !trabajador, nombre: trabajador?.nombre ?? 'NO APLICA', url: trabajador?.firmaImagenUrl, pieLabel: 'Firma' },
      { titulo: 'MONITORISTA', noAplica: false, nombre: monitorista?.nombre ?? d.monitorista, url: monitorista?.firmaImagenUrl, pieLabel: 'Firma' },
      { titulo: 'JEFE SSOMAC/SUPERVISOR', noAplica: false, nombre: soma?.nombre, url: soma?.firmaImagenUrl, pieLabel: 'Firma/sello' },
    ];

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.text(b.titulo, x + 4, y, { width: colW - 8, align: 'center' });
    });
    y += 12;

    const labelW = 80;
    const imgFitW = colW * 0.55;
    const imgFitH = 55;
    const lineOffsetFromTop = 80;

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      const lineY = y + lineOffsetFromTop;

      if (b.noAplica) {
        doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(9);
        doc.text('NO APLICA', x + 4, y + 20, { width: colW - 8, align: 'center' });
      } else {
        const imgStartY = y + lineOffsetFromTop - imgFitH - 2;
        doc.fillColor(COLORS.text).font('Helvetica-Oblique').fontSize(7);
        doc.text('Apellidos y nombres:', x + 4, imgStartY - 14, { width: labelW, lineBreak: false });
        doc.font('Helvetica').fontSize(7.5);
        doc.text(b.nombre || '', x + 4 + labelW, imgStartY - 15, { width: colW - labelW - 8, lineBreak: false });

        if (b.url) {
          const imgPath = this._resolveUploadPath(b.url);
          if (existsSync(imgPath)) {
            try {
              const imgX = x + (colW - imgFitW) / 2;
              doc.image(imgPath, imgX, imgStartY, { fit: [imgFitW, imgFitH], align: 'center', valign: 'center' });
            } catch {
              /* sin imagen */
            }
          }
        }
      }

      doc.strokeColor(COLORS.border).moveTo(x + 6, lineY).lineTo(x + colW - 6, lineY).stroke();
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      doc.text(b.pieLabel, x + 4, lineY + 5, { width: colW - 8, align: 'center' });
    });

    y += lineOffsetFromTop + 20;

    return y + 12;
  }

  private _renderHumosMetalicosPagina2(doc: PDFKit.PDFDocument, d: HumosMetalicosFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - HUMOS METÁLICOS");
    y += 4;
    // Las firmas quedan ancladas al fondo, a 12px del pie de página; el análisis
    // gráfico y la evidencia visual ocupan el espacio que queda por encima.
    const firmasBottom = PAGE2_CONTENT_BOTTOM - HUMOS_FIRMAS_PIE_GAP;
    const firmasY = firmasBottom - HUMOS_FIRMAS_H;
    y = this._drawGraficaCsv(doc, y, d.graficaCsvUrl, firmasY);
    this._drawEvidenciaVisual(doc, y, d.fotos, firmasY);
    this._drawFirmasHumosMetalicos(doc, firmasY, d, firmasBottom);
    this._drawPiePagina2(doc, d);
  }

  /** Hay hoja 2 solo si la ficha trae análisis gráfico CSV o evidencia visual. */
  private _gasesTieneAnexos(d: GasesFichaPdfData): boolean {
    const grafica = d.graficaCsvUrl ? this._resolveUploadPath(d.graficaCsvUrl) : null;
    return (!!grafica && existsSync(grafica)) || (d.fotos?.length ?? 0) > 0;
  }

  private _renderGasesPagina1(doc: PDFKit.PDFDocument, d: GasesFichaPdfData, conAnexos = true) {
    let y = PAGE.margin;
    // El código de evaluación va en el recuadro de CÓDIGO / VERSIÓN / FECHA,
    // no en un banner aparte con "Lectura directa".
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      "FICHA DE CAMPO - COV's Y GASES",
      16,
      d.codigoEvaluacion,
    ) + 4;
    // Cabecera según la ficha en papel: etiqueta y valor en horizontal, con
    // REGISTRO / D.N.I. y HORARIO DE TRABAJO a la derecha abarcando dos filas.
    y = this._drawGasesBloqueDatos(doc, y, d) + GAS_DATOS_EQUIPO_GAP;
    // A partir de aquí todo el cuerpo va en un único contenedor continuo, igual
    // que el formato en papel: equipo, horas, agentes, tareas, EPP y fuente.
    y = this._drawGasesFilaEquipo(doc, y, d);
    y = this._drawGasesFilaHoras(doc, y, d);
    y = this._drawGasesFilasAgentes(doc, y, d.filasAgentes);
    y = this._drawGasesFilaMaterial(doc, y, d);
    y = this._drawGasesBloqueTareas(doc, y, d);
    y = this._drawGasesBloqueDescripciones(doc, y, d);
    y = this._drawGasesBloqueEpp(doc, y, d.proteccionRespiratoria);
    y = this._drawGasesBloqueFuente(doc, y, d);

    if (!conAnexos) {
      // Ficha de una sola hoja: las firmas quedan siempre ancladas al pie,
      // igual que en la hoja 2, con un espacio libre por encima que separa
      // FUENTE DE EXPOSICIÓN / MEDIDAS DE CONTROL del bloque de firmas.
      const firmasBottom = PAGE2_CONTENT_BOTTOM - GAS_FIRMAS_PIE_GAP;
      const firmasY = firmasBottom - GAS_FIRMAS_H - 8;
      this._drawFirmasGases(doc, Math.max(y, firmasY), d, firmasBottom);
      this._drawPiePagina2(doc, d);
    }
  }

  private _renderBiologicosPagina1(doc: PDFKit.PDFDocument, d: BiologicosFichaPdfData) {
    const pieReserve = 52;
    const firmasReserve = 84;
    const bottomLimit = PAGE.h - PAGE.margin - pieReserve;

    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - BIOLÓGICOS (SUPERFICIE)", 16, d.codigoEvaluacion);
    y += 12;
    {
      const rowH = 18;
      const x0 = PAGE.margin;
      const empresaW = USABLE_W * 0.42;
      const sedeW = USABLE_W * 0.32;
      const fechaW = USABLE_W - empresaW - sedeW;
      this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, rowH, 'EMPRESA', d.empresa, 48, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, sedeW, rowH, 'SEDE', d.sede, 32, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + empresaW + sedeW, y, fechaW, rowH, 'FECHA', this._fmtDate(d.fechaCampo), 36, 'center');
      y += rowH;
      const areaW = USABLE_W * 0.42;
      const zonaW = USABLE_W - areaW;
      this._drawCeldaHorizontalFrio(doc, x0, y, areaW, rowH, 'ÁREA', d.area ?? '—', 36, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + areaW, y, zonaW, rowH, 'ZONA EVALUADA', d.zonaEvaluada ?? '—', 72, 'center');
      y += rowH;
    }
    y += 12;
    y = this._drawTablaMuestrasBiologicos(doc, y, d.muestras);

    const gridRows: Array<{ left: { label: string; value: string }; right: { label: string; value: string } }> = [
      {
        left: { label: 'VENTILACIÓN', value: d.ventilacion },
        right: { label: 'DESCRIPCIÓN DEL AMBIENTE / FUENTES DE EXPOSICIÓN', value: d.descripcionAmbiente },
      },
      {
        left: { label: 'DETALLES DE DESINFECCIÓN (horario, frecuencia, insumos)', value: d.detallesDesinfeccion },
        right: { label: 'OBSERVACIONES', value: d.observaciones },
      },
    ];
    const maxYBeforeFirmas = bottomLimit - firmasReserve;
    const remaining = Math.max(0, maxYBeforeFirmas - y);
    const rowH = Math.min(34, Math.max(22, Math.floor(remaining / gridRows.length)));
    const colW = Math.floor(USABLE_W / 2);

    for (const row of gridRows) {
      doc.rect(PAGE.margin, y, colW, rowH).stroke(COLORS.border);
      this._labelValueClip(doc, PAGE.margin, y, colW, row.left.label, row.left.value, rowH);
      doc.rect(PAGE.margin + colW, y, USABLE_W - colW, rowH).stroke(COLORS.border);
      this._labelValueClip(doc, PAGE.margin + colW, y, USABLE_W - colW, row.right.label, row.right.value, rowH);
      y += rowH;
    }

    y = this._drawFirmasBiologicos(doc, y, d, bottomLimit);
    this._drawPieBiologicos(doc);
  }

  private _drawTablaMuestrasBiologicos(
    doc: PDFKit.PDFDocument,
    y: number,
    muestras: FilaMuestraBiologicosPdf[],
  ): number {
    const halfW = Math.floor(USABLE_W / 2);
    const idColWidths = [22, 34, 36, 80];
    const codMuestraW = halfW - idColWidths.reduce((a, b) => a + b, 0);
    const eColiW = Math.floor((USABLE_W - halfW) / 2);
    const salmonellaW = USABLE_W - halfW - eColiW;
    const widths = [...idColWidths, codMuestraW, eColiW, salmonellaW];
    const headers = [
      'N°',
      'CANTIDAD',
      'HORA',
      'TIPO DE MUESTREO',
      'CÓDIGO DE LA MUESTRA',
      'E. COLI',
      'SALMONELLA',
    ];
    const groupH = 14;
    const headerH = 24;
    const rowH = 20;
    const filas = filasVisibles(
      muestras,
      {
        numero: 1,
        cantidad: '',
        hora: '',
        tipoMuestreo: '',
        codigoMuestra: '',
        eColi: false,
        salmonella: false,
      },
      4,
    );
    const totalH = groupH + headerH + rowH * filas.length;
    const idW = halfW;
    const bioW = USABLE_W - halfW;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, groupH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, idW, groupH).stroke();
    doc.strokeColor(COLORS.border).rect(PAGE.margin + idW, y, bioW, groupH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text('IDENTIFICACIÓN DE MUESTRA', PAGE.margin + 2, y + 3, { width: idW - 4, align: 'center' });
    doc.text('BIOLÓGICOS SUPERFICIE', PAGE.margin + idW + 2, y + 3, { width: bioW - 4, align: 'center' });
    y += groupH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH + rowH * filas.length).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH + rowH * filas.length).stroke(COLORS.border);
      doc.text(h, x + 2, y + 6, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    filas.forEach((row) => {
      const cells = [
        String(row.numero).padStart(2, '0'),
        row.cantidad || '---',
        row.hora || '---',
        row.tipoMuestreo || '---',
        row.codigoMuestra || '---',
        '',
        '',
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.font('Helvetica').fontSize(6);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        if (i === 5) {
          if (row.eColi) this._drawCheckCelda(doc, x, y, widths[i], rowH);
          else this._drawXCelda(doc, x, y, widths[i], rowH);
        } else if (i === 6) {
          if (row.salmonella) this._drawCheckCelda(doc, x, y, widths[i], rowH);
          else this._drawXCelda(doc, x, y, widths[i], rowH);
        } else {
          doc.text(c, x + 2, y + 6, {
            width: widths[i] - 4,
            align: i === 0 ? 'center' : 'left',
            lineBreak: false,
          });
        }
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  private _renderBiologicosAirePagina1(doc: PDFKit.PDFDocument, d: BiologicosAireFichaPdfData) {
    const pieReserve = 52;
    const firmasReserve = 84;
    const bottomLimit = PAGE.h - PAGE.margin - pieReserve;

    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - BIOLÓGICOS (AIRE)", 16, d.codigoEvaluacion);
    y += 10;
    {
      const rowH = 22;
      const x0 = PAGE.margin;
      const empresaW = USABLE_W * 0.42;
      const sedeW = USABLE_W * 0.32;
      const fechaW = USABLE_W - empresaW - sedeW;
      this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, rowH, 'EMPRESA', d.empresa, 52, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, sedeW, rowH, 'SEDE', d.sede, 36, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + empresaW + sedeW, y, fechaW, rowH, 'FECHA', this._fmtDate(d.fechaCampo), 40, 'center');
      y += rowH;
      const areaW = USABLE_W * 0.42;
      const zonaW = USABLE_W - areaW;
      this._drawCeldaHorizontalFrio(doc, x0, y, areaW, rowH, 'ÁREA', d.area ?? '—', 40, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + areaW, y, zonaW, rowH, 'ZONA EVALUADA', d.zonaEvaluada ?? '—', 76, 'center');
      y += rowH;
    }
    y += 10;
    y = this._drawTablaMuestrasBiologicosAire(doc, y, d.muestras);

    const gridRows: Array<{ left: { label: string; value: string }; right: { label: string; value: string } }> = [
      {
        left: { label: 'VENTILACIÓN', value: d.ventilacion },
        right: { label: 'DESCRIPCIÓN DEL AMBIENTE / FUENTES DE EXPOSICIÓN', value: d.descripcionAmbiente },
      },
      {
        left: { label: 'DETALLES DE DESINFECCIÓN (horario, frecuencia, insumos)', value: d.detallesDesinfeccion },
        right: { label: 'OBSERVACIONES', value: d.observaciones },
      },
    ];
    const maxYBeforeFirmas = bottomLimit - firmasReserve;
    const remaining = Math.max(0, maxYBeforeFirmas - y);
    const rowH = Math.min(60, Math.max(40, Math.floor(remaining / gridRows.length)));
    const colW = Math.floor(USABLE_W / 2);

    for (const row of gridRows) {
      doc.rect(PAGE.margin, y, colW, rowH).stroke(COLORS.border);
      this._labelValueClip(doc, PAGE.margin, y, colW, row.left.label, row.left.value, rowH);
      doc.rect(PAGE.margin + colW, y, USABLE_W - colW, rowH).stroke(COLORS.border);
      this._labelValueClip(doc, PAGE.margin + colW, y, USABLE_W - colW, row.right.label, row.right.value, rowH);
      y += rowH;
    }

    y = this._drawFirmasBiologicos(doc, y, d, bottomLimit);
    this._drawPieBiologicos(doc);
  }

  private _drawTablaMuestrasBiologicosAire(
    doc: PDFKit.PDFDocument,
    y: number,
    muestras: FilaMuestraBiologicosAirePdf[],
  ): number {
    const halfW = Math.floor(USABLE_W / 2);
    const idColWidths = [22, 34, 36, 80];
    const codMuestraW = halfW - idColWidths.reduce((a, b) => a + b, 0);
    const bioW = USABLE_W - halfW;
    const mohosW = Math.floor(bioW / 3);
    const levadurasW = Math.floor(bioW / 3);
    const aerobiosW = bioW - mohosW - levadurasW;
    const widths = [...idColWidths, codMuestraW, mohosW, levadurasW, aerobiosW];
    const headers = [
      'N°',
      'CANTIDAD',
      'HORA',
      'TIPO DE MUESTREO',
      'CÓDIGO DE LA MUESTRA',
      'MOHOS',
      'LEVADURA',
      'AEROBEO MESÓFILOS',
    ];
    const groupH = 18;
    const headerH = 28;
    const rowH = 24;
    const filas = filasVisibles(
      muestras,
      {
        numero: 1,
        cantidad: '',
        hora: '',
        tipoMuestreo: '',
        codigoMuestra: '',
        mohos: false,
        levaduras: false,
        aerobiosMesofilos: false,
      },
      4,
    );
    const totalH = groupH + headerH + rowH * filas.length;
    const idW = halfW;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, groupH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, idW, groupH).stroke();
    doc.strokeColor(COLORS.border).rect(PAGE.margin + idW, y, bioW, groupH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text('IDENTIFICACIÓN DE MUESTRA', PAGE.margin + 2, y + 3, { width: idW - 4, align: 'center' });
    doc.text('BIOLÓGICOS AIRE', PAGE.margin + idW + 2, y + 3, { width: bioW - 4, align: 'center' });
    y += groupH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH + rowH * filas.length).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH + rowH * filas.length).stroke(COLORS.border);
      doc.text(h, x + 2, y + 6, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    filas.forEach((row) => {
      const cells = [
        String(row.numero).padStart(2, '0'),
        row.cantidad || '---',
        row.hora || '---',
        row.tipoMuestreo || '---',
        row.codigoMuestra || '---',
        '',
        '',
        '',
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.font('Helvetica').fontSize(6);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        if (i === 5) {
          if (row.mohos) this._drawCheckCelda(doc, x, y, widths[i], rowH);
          else this._drawXCelda(doc, x, y, widths[i], rowH);
        } else if (i === 6) {
          if (row.levaduras) this._drawCheckCelda(doc, x, y, widths[i], rowH);
          else this._drawXCelda(doc, x, y, widths[i], rowH);
        } else if (i === 7) {
          if (row.aerobiosMesofilos) this._drawCheckCelda(doc, x, y, widths[i], rowH);
          else this._drawXCelda(doc, x, y, widths[i], rowH);
        } else {
          doc.text(c, x + 2, y + 6, {
            width: widths[i] - 4,
            align: i === 0 ? 'center' : 'left',
            lineBreak: false,
          });
        }
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  private _drawCheckCelda(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    const size = Math.min(width, height) * 0.55;
    const cx = x + width / 2;
    const cy = y + height / 2;
    doc.save();
    doc.strokeColor(COLORS.text).lineWidth(1).lineCap('round').lineJoin('round');
    doc
      .moveTo(cx - size * 0.45, cy)
      .lineTo(cx - size * 0.1, cy + size * 0.35)
      .lineTo(cx + size * 0.45, cy - size * 0.35)
      .stroke();
    doc.restore();
  }

  private _drawXCelda(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    const size = Math.min(width, height) * 0.4;
    const cx = x + width / 2;
    const cy = y + height / 2;
    doc.save();
    doc.strokeColor(COLORS.text).lineWidth(1).lineCap('round').lineJoin('round');
    doc.moveTo(cx - size / 2, cy - size / 2).lineTo(cx + size / 2, cy + size / 2).stroke();
    doc.moveTo(cx + size / 2, cy - size / 2).lineTo(cx - size / 2, cy + size / 2).stroke();
    doc.restore();
  }

  private _drawRow3Clip(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3: string,
    v3: string,
    cellH = 30,
  ): number {
    const colW = USABLE_W / 3;
    const labels = [l1, l2, l3];
    const vals = [v1, v2, v3];
    for (let i = 0; i < 3; i++) {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, cellH).stroke(COLORS.border);
      this._labelValueClip(doc, x, y, colW, labels[i], vals[i], cellH);
    }
    return y + cellH;
  }

  private _drawRow2Clip(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    cellH = 28,
  ): number {
    const colW = USABLE_W / 2;
    doc.rect(PAGE.margin, y, colW, cellH).stroke(COLORS.border);
    doc.rect(PAGE.margin + colW, y, colW, cellH).stroke(COLORS.border);
    this._labelValueClip(doc, PAGE.margin, y, colW, l1, v1, cellH);
    this._labelValueClip(doc, PAGE.margin + colW, y, colW, l2, v2, cellH);
    return y + cellH;
  }

  private _drawRow1Clip(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    value: string,
    cellH = 28,
  ): number {
    doc.rect(PAGE.margin, y, USABLE_W, cellH).stroke(COLORS.border);
    this._labelValueClip(doc, PAGE.margin, y, USABLE_W, label, value, cellH);
    return y + cellH;
  }

  private _drawRow1Biologicos(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    value: string,
    cellH: number,
  ): number {
    doc.rect(PAGE.margin, y, USABLE_W, cellH).stroke(COLORS.border);
    this._labelValueClip(doc, PAGE.margin, y, USABLE_W, label, value, cellH);
    return y + cellH;
  }

  private _drawFirmasBiologicos(
    doc: PDFKit.PDFDocument,
    y: number,
    d: BiologicosFichaPdfDataBase,
    maxBottom: number,
  ): number {
    const pieStartY = PAGE.h - PAGE.margin - 46;
    const blockH = 78;
    const gap = 10;
    y = pieStartY - blockH - gap;
    const colW = USABLE_W / 3;

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    // El panel de firmas unificado captura el tercer firmante bajo el rol 'cliente';
    // 'soma' es el rol legacy con el que se crea el pendiente para esta plantilla.
    const soma =
      d.firmas.find((f) => f.rol === 'soma' && f.firmaImagenUrl) ??
      d.firmas.find((f) => f.rol === 'cliente' && f.firmaImagenUrl) ??
      d.firmas.find((f) => f.rol === 'soma');

    const bloques = [
      {
        titulo: 'COLABORADOR',
        noAplica: d.colaboradorNoAplica,
        nombre: trabajador?.nombre ?? d.nombreColaborador,
        url: trabajador?.firmaImagenUrl,
      },
      {
        titulo: 'MONITORISTA',
        noAplica: false,
        nombre: monitorista?.nombre ?? d.monitorista,
        url: monitorista?.firmaImagenUrl,
      },
      {
        titulo: 'JEFE SSOMAC / SUPERVISOR',
        noAplica: false,
        nombre: soma?.nombre,
        url: soma?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center', lineBreak: false });

      if (b.noAplica) {
        doc.font('Helvetica-Bold').fontSize(8);
        doc.text('NO APLICA', x + 3, y + (blockH - 8) / 2, {
          width: colW - 6,
          align: 'center',
          lineBreak: false,
        });
        return;
      }

      const imgY = y + 18;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: 36, fit: [colW - 12, 36] });
          } catch {
            doc.moveTo(x + 6, imgY + 36).lineTo(x + colW - 6, imgY + 36).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 36).lineTo(x + colW - 6, imgY + 36).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 36).lineTo(x + colW - 6, imgY + 36).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 22, {
        width: colW - 8,
        lineBreak: false,
      });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 12, { width: colW - 8, lineBreak: false });
    });

    return y + blockH;
  }

  private _drawPieBiologicos(doc: PDFKit.PDFDocument) {
    const startY = PAGE.h - PAGE.margin - 46;
    doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(6.5);
    const lines = [
      'Las firmas en el presente registro da conformidad y veracidad de la actividad evaluada.',
      'GLOBAL GRUPO S.A.C no se responsabiliza por la omisión de información una vez validado el registro.',
      'La firma del colaborador podrá ser excluyente dependiendo la disponibilidad y accesibilidad a este.',
    ];
    lines.forEach((line, i) => {
      doc.text(line, PAGE.margin, startY + i * 9, { width: USABLE_W, align: 'center', lineBreak: false });
    });
    doc.font('Helvetica').fontSize(6);
    doc.text('Pág. 1 de 1', PAGE.margin, PAGE.h - PAGE.margin - 6, {
      width: USABLE_W,
      height: 10,
      align: 'right',
      lineBreak: false,
    });
  }

  private _renderEtCalorPagina1(doc: PDFKit.PDFDocument, d: EstresTermicoCalorFichaPdfData) {
    let y = PAGE.margin;
    // El código de evaluación va en el recuadro de CÓDIGO / VERSIÓN / FECHA,
    // no en un banner aparte sobre EMPRESA / SEDE / FECHA.
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - ESTRÉS TÉRMICO POR CALOR", 16, d.codigoEvaluacion) + 12;
    // Cabecera según la ficha en papel: etiqueta y valor en horizontal, en dos
    // contenedores (empresa/sede/fecha y datos del colaborador).
    y = this._drawEtCalorBloqueEmpresa(doc, y, d) + 12;
    y = this._drawEtCalorBloqueColaborador(doc, y, d) + 12;
    // Bloque de equipo, horas y condiciones: etiqueta y valor en horizontal.
    y = this._drawEtCalorEquipo(doc, y, d);
    y = this._drawEtCalorHorasConsideracion(doc, y, d);
    // Filas de opciones: etiqueta vertical a la izquierda y las alternativas en
    // celdas horizontales, cada una con su casilla de marcado al costado.
    y = this._drawEtCalorFilaOpciones(doc, y, 'POSICIÓN Y MOVIMIENTO', [
      [
        { label: 'Sentado', checked: d.posicion.sentado },
        { label: 'Andando', checked: d.posicion.andando },
        { label: 'De pie', checked: d.posicion.dePie },
        { label: 'Subida de una pendiente andando', checked: d.posicion.subidaPendiente },
      ],
    ]);
    y = this._drawEtCalorFilaOpciones(doc, y, 'TIPO DE TRABAJO', [
      [
        { label: 'Trabajo Manual', checked: d.tipoTrabajo.manual },
        { label: 'Trabajo con un brazo', checked: d.tipoTrabajo.unBrazo },
        { label: 'Trabajo con dos brazos', checked: d.tipoTrabajo.dosBrazos },
        { label: 'Trabajo con el cuerpo', checked: d.tipoTrabajo.cuerpo },
      ],
    ]);
    y = this._drawEtCalorFilaOpciones(doc, y, 'TIPO DE PRENDA DE TRABAJO', [
      [
        {
          label: 'Ropa de trabajo (manga larga en camisa y pantalón)',
          checked: d.tipoPrenda.mangaLarga,
        },
        { label: 'Mamelucos (material tejido)', checked: d.tipoPrenda.mamelucos },
        { label: 'Ropa de doble tejido', checked: d.tipoPrenda.dobleTejido },
      ],
      [
        {
          label: 'Ropa de trabajo de uso limitado que sirve de barrera al paso del vapor',
          checked: d.tipoPrenda.barreraVapor,
        },
        { label: 'Ropa térmica poco poroso', checked: d.tipoPrenda.pocoPoroso },
        {
          label: `Otros: ${d.tipoPrenda.otros?.trim() || ''}`,
          checked: !!d.tipoPrenda.otros?.trim(),
        },
      ],
    ]);
    y = this._drawCeldaHorizontalEtCalor(
      doc,
      PAGE.margin,
      y,
      USABLE_W,
      ET_CALOR_ROW_H,
      "PRENDAS ADICIONALES (EPP'S)",
      d.prendasAdicionales,
      ET_CALOR_LABEL_W,
      'center',
    );
    y = this._drawEtCalorLugarHidratacion(doc, y, d);
    // Se separa la tabla de actividades del bloque de descripción y observaciones.
    y = this._drawTablaActividadesEt(doc, y, d.actividades) + 12;
    y = this._drawEtCalorAmbienteObservaciones(doc, y, d);
  }

  private _renderEtCalorPagina2(doc: PDFKit.PDFDocument, d: EstresTermicoCalorFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - ESTRÉS TÉRMICO POR CALOR");
    y += 4;
    y = this._drawTituloSeccion(doc, y, 'RESULTADOS DE MEDICIONES EN ZONA DE LABOR');
    y = this._drawTablaMedicionesTermicas(doc, y, d.medicionesLabor);
    y += 6;
    y = this._drawTituloSeccion(doc, y, 'RESULTADOS DE MEDICIONES EN ZONA DE DESCANSO');
    y = this._drawTablaMedicionesTermicas(doc, y, d.medicionesDescanso);

    // Bloque de firmas anclado al fondo de la hoja.
    const firmasH = 84;
    const firmasY = PAGE2_CONTENT_BOTTOM - firmasH;
    this._drawFirmasEtCalor(doc, firmasY - 8, d, PAGE2_CONTENT_BOTTOM);
    this._drawPiePagina2(doc, d, { ocultarNota: true });
  }

  private _renderEstresTermicoFrioPagina1(doc: PDFKit.PDFDocument, d: EstresTermicoFrioFichaPdfData) {
    let y = PAGE.margin;
    // El código de evaluación va en el recuadro de CÓDIGO / VERSIÓN / FECHA.
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - ESTRÉS TÉRMICO POR FRÍO", 16, d.codigoEvaluacion);
    // Cabecera según la ficha en papel: etiqueta y valor en horizontal, en dos
    // contenedores (empresa/sede/fecha y datos del colaborador).
    y = this._drawEtFrioBloqueEmpresa(doc, y, d) + 12;
    y = this._drawEtFrioBloqueColaborador(doc, y, d) + 12;
    // Equipos y horas: etiqueta y valor en horizontal, con CONSIDERACIÓN al costado.
    y = this._drawEtFrioEquipos(doc, y, d);
    y = this._drawEtFrioHorasConsideracion(doc, y, d);
    // Sección: DESCRIPCIÓN DEL LUGAR DE TRABAJO
    y = this._drawTituloSeccionFrio(doc, y, 'DESCRIPCIÓN DEL LUGAR DE TRABAJO', '(si es necesario, use el reverso de esta página para hacer un dibujo del lugar)');
    y = this._drawCeldaVerticalAnchoFrio(doc, y, 52, 'Condiciones atmosféricas externas:', d.condicionesAtmosfericas);
    y = this._drawLugarCalefaccionFrio(doc, y, d);
    // Sección: TIPO DE PRENDA
    y = this._drawTituloSeccionFrio(doc, y, 'TIPO DE PRENDA DE TRAJE UTILIZADA DURANTE EVALUACIÓN', '(Ver Tabla N° 07 de CEN-PY-PR-06-I-01)');
    y = this._drawEtFrioPrendaDescripcion(doc, y, d);
    y = this._drawPrendaIclFrio(doc, y, d);
    // Sección: TIPO DE ACTIVIDADES REALIZADAS — ocupa el resto de la hoja.
    y = this._drawTituloSeccionFrio(doc, y, 'TIPO DE ACTIVIDADES REALIZADAS', '(Ver Tabla N° 06 de CEN-PY-PR-06-I-01)');
    this._drawCeldaVerticalAnchoFrio(
      doc,
      y,
      Math.max(60, ET_FRIO_PAGE1_BOTTOM - y),
      'Descripción detallada (indicar todas las actividades y su tiempo de exposición):',
      d.actividadesRealizadas,
    );
    this._drawPieFichaCampoFrio(doc, 1, 4);
  }

  /**
   * Celda etiqueta+valor en horizontal: la etiqueta ocupa un recuadro sombreado
   * a la izquierda y el valor el resto del ancho, como en la ficha en papel.
   */
  private _drawCeldaHorizontalFrio(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
    labelW: number,
    alignLabel: 'left' | 'center' = 'left',
    ajustarValor = false,
  ) {
    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, labelW, h).stroke();
    doc.strokeColor(COLORS.border).rect(x + labelW, y, w - labelW, h).stroke();
    // Las etiquetas largas ocupan dos líneas: se centran verticalmente según su
    // alto real para que no se salgan del recuadro.
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    const labelTextW = labelW - 6;
    const labelH = doc.heightOfString(label, { width: labelTextW });
    doc.text(label, x + 3, y + Math.max(1, (h - labelH) / 2), {
      width: labelTextW,
      height: h - 2,
      align: alignLabel,
      ellipsis: true,
    });
    const valueTextW = w - labelW - 8;
    const texto = value || '—';
    // `ajustarValor` reduce el cuerpo del texto hasta que el valor completo
    // entra en la celda (en vez de recortarlo con puntos suspensivos).
    let valueFs = 7;
    doc.font('Helvetica').fontSize(valueFs);
    if (ajustarValor) {
      while (valueFs > 5 && doc.heightOfString(texto, { width: valueTextW }) > h - 4) {
        valueFs -= 0.5;
        doc.fontSize(valueFs);
      }
    }
    const valueH = doc.heightOfString(texto, { width: valueTextW });
    doc.text(texto, x + labelW + 4, y + Math.max(1, (h - valueH) / 2), {
      width: valueTextW,
      height: h - 2,
      ellipsis: true,
    });
  }

  /**
   * Celda "vertical": la etiqueta va arriba a la izquierda y el valor debajo,
   * ocupando el resto del recuadro (como los campos de descripción libre de la
   * ficha en papel).
   */
  private _drawCeldaVerticalFrio(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
    labelFs = 6,
    valueFs = 7,
  ) {
    doc.strokeColor(COLORS.border).rect(x, y, w, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(labelFs);
    const labelH = doc.heightOfString(label, { width: w - 6 });
    doc.text(label, x + 3, y + 3, { width: w - 6 });
    doc.font('Helvetica').fontSize(valueFs);
    const valueY = y + 3 + labelH + 2;
    doc.text(value || '', x + 4, valueY, {
      width: w - 8,
      height: Math.max(8, y + h - valueY - 2),
      ellipsis: true,
    });
  }

  /** Contenedor EMPRESA / SEDE / FECHA en una sola fila horizontal. */
  private _drawEtFrioBloqueEmpresa(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const h = 16;
    const empresaW = USABLE_W * 0.42;
    const sedeW = USABLE_W * 0.26;
    const fechaW = USABLE_W - empresaW - sedeW;
    const x0 = PAGE.margin;

    this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, h, 'EMPRESA', d.empresa, 44);
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, sedeW, h, 'SEDE', d.sede, 30);
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW + sedeW, y, fechaW, h, 'FECHA', this._fmtDate(d.fechaCampo), 34);

    return y + h;
  }

  /**
   * Contenedor con los datos del colaborador: cuatro filas etiqueta/valor a la
   * izquierda y, a la derecha, REGISTRO / D.N.I. y HORARIO DE TRABAJO abarcando
   * dos filas cada uno (igual que la ficha en papel).
   */
  private _drawEtFrioBloqueColaborador(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const rowH = 16;
    const rightW = USABLE_W * 0.28;
    const leftW = USABLE_W - rightW;
    const leftLabelW = 145;
    const rightLabelW = 78;
    const x0 = PAGE.margin;
    const xr = x0 + leftW;

    const filas: Array<[string, string]> = [
      ['PUESTO DE TRABAJO', d.puestoTrabajo ?? '—'],
      ['APELLIDOS Y NOMBRES DEL COLABORADOR', d.nombreColaborador ?? '—'],
      ['ÁREA A LA QUE PERTENECE', d.area ?? '—'],
      ['ZONA DONDE LABORA', d.zonaLabora ?? '—'],
    ];
    filas.forEach(([label, valor], i) => {
      this._drawCeldaHorizontalFrio(doc, x0, y + i * rowH, leftW, rowH, label, valor, leftLabelW);
    });

    // Columna derecha: cada dato abarca dos filas de la izquierda.
    this._drawCeldaHorizontalFrio(doc, xr, y, rightW, rowH * 2, 'REGISTRO / D.N.I.', d.dni ?? '—', rightLabelW);
    this._drawCeldaHorizontalFrio(doc, xr, y + rowH * 2, rightW, rowH * 2, 'HORARIO DE TRABAJO', d.horarioTrabajo, rightLabelW);

    return y + rowH * 4;
  }

  /** Contenedor EMPRESA / SEDE / FECHA en una sola fila horizontal. */
  private _drawEtCalorBloqueEmpresa(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoCalorFichaPdfData): number {
    const h = 16;
    const empresaW = USABLE_W * 0.46;
    const sedeW = USABLE_W * 0.26;
    const fechaW = USABLE_W - empresaW - sedeW;
    const x0 = PAGE.margin;

    this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, h, 'EMPRESA', d.empresa, 48, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, sedeW, h, 'SEDE', d.sede, 32, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW + sedeW, y, fechaW, h, 'FECHA', this._fmtDate(d.fechaCampo), 36, 'center');

    return y + h;
  }

  /**
   * Contenedor con los datos del colaborador: cuatro filas etiqueta/valor a la
   * izquierda y, a la derecha, REGISTRO / D.N.I. y HORARIO DE TRABAJO abarcando
   * dos filas cada uno (igual que la ficha en papel).
   */
  private _drawEtCalorBloqueColaborador(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoCalorFichaPdfData): number {
    const rowH = 16;
    const rightW = USABLE_W * 0.28;
    const leftW = USABLE_W - rightW;
    const leftLabelW = 145;
    const rightLabelW = 78;
    const x0 = PAGE.margin;
    const xr = x0 + leftW;

    const filas: Array<[string, string]> = [
      ['PUESTO DE TRABAJO', d.puestoTrabajo ?? '—'],
      ['APELLIDOS Y NOMBRES DEL COLABORADOR', d.nombreColaborador ?? '—'],
      ['ÁREA A LA QUE PERTENECE', d.area ?? '—'],
      ['ZONA DONDE LABORA', d.zonaLabora ?? '—'],
    ];
    filas.forEach(([label, valor], i) => {
      this._drawCeldaHorizontalFrio(doc, x0, y + i * rowH, leftW, rowH, label, valor, leftLabelW, 'center');
    });

    // Columna derecha: cada dato abarca dos filas de la izquierda.
    this._drawCeldaHorizontalFrio(doc, xr, y, rightW, rowH * 2, 'REGISTRO / D.N.I.', d.dni ?? '—', rightLabelW, 'center');
    this._drawCeldaHorizontalFrio(doc, xr, y + rowH * 2, rightW, rowH * 2, 'HORARIO DE TRABAJO', d.horarioTrabajo, rightLabelW, 'center');

    return y + rowH * 4;
  }

  /** Celda etiqueta+valor horizontal que devuelve la Y final de la fila. */
  private _drawCeldaHorizontalEtCalor(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
    labelW: number,
    alignLabel: 'left' | 'center' = 'left',
  ): number {
    this._drawCeldaHorizontalFrio(doc, x, y, w, h, label, value, labelW, alignLabel);
    return y + h;
  }

  /** Aspa de marcado (el recuadro lo aporta el borde de la propia celda). */
  private _drawEtCalorAspa(doc: PDFKit.PDFDocument, cx: number, cy: number, size = 7): void {
    doc.save();
    doc
      .strokeColor(COLORS.text)
      .lineWidth(0.9)
      .lineCap('round')
      .lineJoin('round')
      .moveTo(cx - size * 0.4, cy)
      .lineTo(cx - size * 0.1, cy + size * 0.38)
      .lineTo(cx + size * 0.45, cy - size * 0.4)
      .stroke();
    doc.restore();
  }

  /**
   * Opción de una fila de alternativas: el texto ocupa la celda y la casilla de
   * marcado queda en una columna angosta a su derecha, como en la ficha en papel.
   */
  private _drawEtCalorOpcion(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    checked: boolean,
  ): void {
    doc.strokeColor(COLORS.border).rect(x, y, w, h).stroke();
    const textW = w - ET_CALOR_CHECK_W - 6;
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(ET_CALOR_OPTION_FS);
    const textH = doc.heightOfString(label, { width: textW, align: 'center' });
    doc.text(label, x + 3, y + Math.max(1, (h - textH) / 2), {
      width: textW,
      height: h - 2,
      align: 'center',
      ellipsis: true,
    });
    const cx = x + w - ET_CALOR_CHECK_W;
    doc.strokeColor(COLORS.border).moveTo(cx, y).lineTo(cx, y + h).stroke();
    if (checked) this._drawEtCalorAspa(doc, cx + ET_CALOR_CHECK_W / 2, y + h / 2);
  }

  /**
   * Fila de alternativas: etiqueta sombreada a la izquierda abarcando todas las
   * filas de opciones, y las opciones repartidas horizontalmente a su derecha.
   */
  private _drawEtCalorFilaOpciones(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    filas: Array<Array<{ label: string; checked: boolean }>>,
  ): number {
    const x0 = PAGE.margin;
    const contentX = x0 + ET_CALOR_LABEL_W;
    const contentW = USABLE_W - ET_CALOR_LABEL_W;

    doc.font('Helvetica').fontSize(ET_CALOR_OPTION_FS);
    const cols = Math.max(...filas.map((f) => f.length));
    const colW = contentW / cols;
    const textW = colW - ET_CALOR_CHECK_W - 6;
    const alturas = filas.map((fila) => {
      const maxH = Math.max(
        ...fila.map((op) => doc.heightOfString(op.label, { width: textW, align: 'center' })),
      );
      return Math.max(ET_CALOR_ROW_H, maxH + 8);
    });
    if (filas.length > 1) {
      const uniformH = Math.max(...alturas);
      alturas.fill(uniformH);
    }
    const totalH = alturas.reduce((a, b) => a + b, 0);

    doc.fillColor(COLORS.headerBg).rect(x0, y, ET_CALOR_LABEL_W, totalH).fill();
    doc.strokeColor(COLORS.border).rect(x0, y, ET_CALOR_LABEL_W, totalH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(ET_CALOR_LABEL_FS);
    const labelH = doc.heightOfString(label, { width: ET_CALOR_LABEL_W - 6 });
    doc.text(label, x0 + 3, y + Math.max(1, (totalH - labelH) / 2), {
      width: ET_CALOR_LABEL_W - 6,
      align: 'center',
    });

    let filaY = y;
    filas.forEach((fila, i) => {
      fila.forEach((op, c) => {
        this._drawEtCalorOpcion(doc, contentX + c * colW, filaY, colW, alturas[i], op.label, op.checked);
      });
      filaY += alturas[i];
    });

    return y + totalH;
  }

  /** Fila EQUIPO (MARCA / MODELO) + N° DE SERIE, etiqueta y valor en horizontal. */
  private _drawEtCalorEquipo(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoCalorFichaPdfData): number {
    const h = ET_CALOR_ROW_H;
    const izqW = USABLE_W * 0.62;
    this._drawCeldaHorizontalFrio(doc, PAGE.margin, y, izqW, h, 'EQUIPO (MARCA / MODELO)', d.equipoMarcaModelo, ET_CALOR_LABEL_W, 'center');
    this._drawCeldaHorizontalFrio(doc, PAGE.margin + izqW, y, USABLE_W - izqW, h, 'N° DE SERIE', d.equipoSerie, 66, 'center');
    return y + h;
  }

  /**
   * HORA DE INICIO / HORA DE FINALIZACIÓN a la izquierda y, a la derecha,
   * CONSIDERACIÓN abarcando las dos filas con las opciones de aclimatación.
   */
  private _drawEtCalorHorasConsideracion(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoCalorFichaPdfData): number {
    const rowH = ET_CALOR_ROW_H;
    const totalH = rowH * 2;
    const izqW = USABLE_W * 0.5;
    const considW = 76;
    const x0 = PAGE.margin;

    this._drawCeldaHorizontalFrio(doc, x0, y, izqW, rowH, 'HORA DE INICIO', d.horaMonitoreoInicio || '—', ET_CALOR_LABEL_W, 'center');
    this._drawCeldaHorizontalFrio(doc, x0, y + rowH, izqW, rowH, 'HORA DE FINALIZACIÓN', d.horaMonitoreoFin || '—', ET_CALOR_LABEL_W, 'center');

    // CONSIDERACIÓN: una sola celda sombreada que abarca las dos filas.
    const cx = x0 + izqW;
    doc.fillColor(COLORS.headerBg).rect(cx, y, considW, totalH).fill();
    doc.strokeColor(COLORS.border).rect(cx, y, considW, totalH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(ET_CALOR_LABEL_FS);
    doc.text('CONSIDERACIÓN', cx + 3, y + totalH / 2 - 5, { width: considW - 6, align: 'center', lineBreak: false });

    const ox = cx + considW;
    const oW = USABLE_W - izqW - considW;
    this._drawEtCalorOpcion(doc, ox, y, oW, rowH, 'Aclimatado (mayor de 7 días)', d.aclimatado);
    this._drawEtCalorOpcion(doc, ox, y + rowH, oW, rowH, 'No Aclimatado', !d.aclimatado);

    return y + totalH;
  }

  /** Celda con etiqueta sombreada y casilla de marcado (sin valor de texto). */
  private _drawEtCalorCeldaMarca(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    checked: boolean,
    labelW: number,
  ): void {
    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, labelW, h).stroke();
    doc.strokeColor(COLORS.border).rect(x + labelW, y, w - labelW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(ET_CALOR_LABEL_FS);
    const labelH = doc.heightOfString(label, { width: labelW - 6 });
    doc.text(label, x + 3, y + Math.max(1, (h - labelH) / 2), {
      width: labelW - 6,
      height: h - 2,
      align: 'center',
      ellipsis: true,
    });
    if (checked) this._drawEtCalorAspa(doc, x + labelW + (w - labelW) / 2, y + h / 2);
  }

  /**
   * Contenedor doble: a la izquierda LUGAR DONDE REALIZA LA ACTIVIDAD con sus
   * casillas de marcado y a la derecha HIDRATACIÓN con tipo y frecuencia.
   */
  private _drawEtCalorLugarHidratacion(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoCalorFichaPdfData): number {
    const headerH = 14;
    const rowH = ET_CALOR_ROW_H;
    const mitad = USABLE_W / 2;
    const x0 = PAGE.margin;
    const xm = x0 + mitad;
    const labelW = ET_CALOR_LABEL_W;

    // Cabeceras sombreadas de los dos contenedores.
    doc.fillColor(COLORS.headerBg).rect(x0, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(x0, y, mitad, headerH).stroke();
    doc.strokeColor(COLORS.border).rect(xm, y, USABLE_W - mitad, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(ET_CALOR_LABEL_FS);
    doc.text('LUGAR DONDE REALIZA LA ACTIVIDAD', x0 + 4, y + 3, { width: mitad - 8, lineBreak: false });
    doc.text('HIDRATACIÓN', xm + 4, y + 3, { width: USABLE_W - mitad - 8, align: 'center', lineBreak: false });

    const yy = y + headerH;
    this._drawEtCalorCeldaMarca(doc, x0, yy, mitad, rowH, 'BAJO TECHO', d.bajoTecho, labelW);
    this._drawEtCalorCeldaMarca(doc, x0, yy + rowH, mitad, rowH, 'CON CARGA SOLAR', d.cargaSolar, labelW);
    this._drawCeldaHorizontalFrio(doc, xm, yy, USABLE_W - mitad, rowH, 'TIPO', d.hidratacionTipo, 62, 'center');
    this._drawCeldaHorizontalFrio(doc, xm, yy + rowH, USABLE_W - mitad, rowH, 'FRECUENCIA', d.hidratacionFrecuencia, 62, 'center');

    return yy + rowH * 2;
  }

  /**
   * Bloque final de la hoja 1: DESCRIPCIÓN DEL AMBIENTE y OBSERVACIONES, uno al
   * lado del otro, con la cabecera sombreada centrada y el texto libre debajo.
   * En OBSERVACIONES cada dato lleva su rótulo encima del valor.
   */
  private _drawEtCalorAmbienteObservaciones(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoCalorFichaPdfData): number {
    const headerH = 14;
    const bodyH = 86;
    const colW = USABLE_W / 2;
    const x0 = PAGE.margin;
    const xm = x0 + colW;

    doc.fillColor(COLORS.headerBg).rect(x0, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(x0, y, colW, headerH).stroke();
    doc.strokeColor(COLORS.border).rect(xm, y, colW, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text('DESCRIPCIÓN DEL AMBIENTE', x0 + 3, y + 4, { width: colW - 6, align: 'center', lineBreak: false });
    doc.text('OBSERVACIONES', xm + 3, y + 4, { width: colW - 6, align: 'center', lineBreak: false });

    const by = y + headerH;
    doc.strokeColor(COLORS.border).rect(x0, by, colW, bodyH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
    doc.text(d.descripcionAmbiente || '', x0 + 5, by + 5, {
      width: colW - 10,
      height: bodyH - 10,
      ellipsis: true,
    });

    // Columna derecha: rótulo en negrita y, debajo, el valor escrito.
    doc.strokeColor(COLORS.border).rect(xm, by, colW, bodyH).stroke();
    const mitad = bodyH / 2;
    const campos: Array<[string, string]> = [
      ['(Tiempo de trabajo – tiempo de descanso (%)):', d.trabajoDescansoPct],
      ['Zona de descanso:', d.zonaDescanso],
    ];
    campos.forEach(([rotulo, valor], i) => {
      const cy = by + i * mitad;
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(rotulo, xm + 5, cy + 5, { width: colW - 10 });
      doc.font('Helvetica').fontSize(7);
      doc.text(valor || '', xm + 12, cy + 18, {
        width: colW - 24,
        height: mitad - 22,
        ellipsis: true,
      });
    });

    return by + bodyH;
  }

  /** Celda vertical de ancho completo (campos de descripción libre). */
  private _drawCeldaVerticalAnchoFrio(
    doc: PDFKit.PDFDocument,
    y: number,
    h: number,
    label: string,
    value: string,
  ): number {
    this._drawCeldaVerticalFrio(doc, PAGE.margin, y, USABLE_W, h, label, value);
    return y + h;
  }

  /** Dos filas EQUIPO (MARCA / MODELO) + N° DE SERIE, etiqueta y valor en horizontal. */
  private _drawEtFrioEquipos(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const rowH = ET_FRIO_ROW_H;
    const izqW = USABLE_W * ET_FRIO_COL_SPLIT;
    const derW = USABLE_W - izqW;
    const x0 = PAGE.margin;

    [d.equipo1, d.equipo2].forEach((eq, i) => {
      const yy = y + i * rowH;
      this._drawCeldaHorizontalFrio(doc, x0, yy, izqW, rowH, 'EQUIPO (MARCA / MODELO)', eq?.marcaModelo ?? '—', ET_FRIO_LABEL_W, 'center');
      this._drawCeldaHorizontalFrio(doc, x0 + izqW, yy, derW, rowH, 'N° DE SERIE', eq?.serie ?? '—', 66, 'center');
    });

    return y + rowH * 2;
  }

  /**
   * Bloque con HORA DE INICIO / HORA DE FINALIZACIÓN a la izquierda y, a la
   * derecha, CONSIDERACIÓN abarcando las dos filas con Tasa metabólica e Icl.
   */
  private _drawEtFrioHorasConsideracion(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const rowH = ET_FRIO_ROW_H;
    const totalH = rowH * 2;
    const izqW = USABLE_W * ET_FRIO_COL_SPLIT;
    const x0 = PAGE.margin;

    this._drawCeldaHorizontalFrio(doc, x0, y, izqW, rowH, 'HORA DE INICIO', d.horaInicioMonitoreo || '—', ET_FRIO_LABEL_W, 'center');
    this._drawCeldaHorizontalFrio(doc, x0, y + rowH, izqW, rowH, 'HORA DE FINALIZACIÓN', d.horaFinMonitoreo || '—', ET_FRIO_LABEL_W, 'center');

    // CONSIDERACIÓN: una sola celda que abarca las dos filas.
    const cx = x0 + izqW;
    const considW = 76;
    doc.fillColor(COLORS.headerBg).rect(cx, y, considW, totalH).fill();
    doc.strokeColor(COLORS.border).rect(cx, y, considW, totalH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('CONSIDERACIÓN', cx + 3, y + totalH / 2 - 4, { width: considW - 6, align: 'center', lineBreak: false });

    // Tasa metabólica e Icl, cada una con su etiqueta a la izquierda.
    const dx = cx + considW;
    const dW = USABLE_W - izqW - considW;
    this._drawCeldaHorizontalFrio(doc, dx, y, dW, rowH, 'Tasa metabólica (W/m²)', d.tasaMetabolicaWm2 || '—', 78);
    this._drawCeldaHorizontalFrio(doc, dx, y + rowH, dW, rowH, 'Icl (clo)', d.icl || '—', 78);

    return y + totalH;
  }

  /** Título de sección con subtítulo en paréntesis — estilo ficha Estrés Frío. */
  private _drawTituloSeccionFrio(doc: PDFKit.PDFDocument, y: number, titulo: string, subtitulo: string): number {
    const h = 22;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text(titulo, PAGE.margin + 4, y + 3, { width: USABLE_W - 8, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(5.5);
    doc.text(subtitulo, PAGE.margin + 4, y + 12, { width: USABLE_W - 8, align: 'center', lineBreak: false });
    return y + h;
  }

  /**
   * Bloque LUGAR DONDE REALIZA LA ACTIVIDAD (con BAJO TECHO / AL AIRE LIBRE) y
   * CALEFACCIÓN (TIPO / FRECUENCIA), con cabecera sombreada como en el papel.
   */
  private _drawLugarCalefaccionFrio(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const headerH = 13;
    const rowH = 15;
    const lugarW = USABLE_W * 0.46;
    const techoW = USABLE_W * 0.22;
    const calW = USABLE_W - lugarW - techoW;
    const x0 = PAGE.margin;
    const tx = x0 + lugarW;
    const cx = tx + techoW;

    // Cabecera: el título del lugar abarca su columna y la de las opciones.
    doc.fillColor(COLORS.headerBg).rect(x0, y, lugarW + techoW, headerH).fill();
    doc.strokeColor(COLORS.border).rect(x0, y, lugarW + techoW, headerH).stroke();
    doc.fillColor(COLORS.headerBg).rect(cx, y, calW, headerH).fill();
    doc.strokeColor(COLORS.border).rect(cx, y, calW, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('LUGAR DONDE REALIZA LA ACTIVIDAD', x0 + 4, y + 3.5, { width: lugarW + techoW - 8, lineBreak: false });
    doc.text('CALEFACCIÓN', cx + 4, y + 3.5, { width: calW - 8, lineBreak: false });

    // Cuerpo: el valor del lugar abarca las dos filas.
    const by = y + headerH;
    const bodyH = rowH * 2;
    doc.strokeColor(COLORS.border).rect(x0, by, lugarW, bodyH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
    const lugarH = doc.heightOfString(d.lugarActividad || '—', { width: lugarW - 8 });
    doc.text(d.lugarActividad || '—', x0 + 4, by + Math.max(2, (bodyH - lugarH) / 2), {
      width: lugarW - 8,
      height: bodyH - 4,
      ellipsis: true,
    });

    // Opciones de techo: etiqueta sombreada + casilla.
    const techoLabelW = 76;
    const opciones: Array<[string, boolean]> = [
      ['BAJO TECHO', d.condicionTecho === 'bajo_techo'],
      ['AL AIRE LIBRE', d.condicionTecho === 'al_aire_libre'],
    ];
    opciones.forEach(([texto, marcado], i) => {
      const yy = by + i * rowH;
      doc.fillColor(COLORS.headerBg).rect(tx, yy, techoLabelW, rowH).fill();
      doc.strokeColor(COLORS.border).rect(tx, yy, techoLabelW, rowH).stroke();
      doc.strokeColor(COLORS.border).rect(tx + techoLabelW, yy, techoW - techoLabelW, rowH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(texto, tx + 4, yy + rowH / 2 - 3, { width: techoLabelW - 8, lineBreak: false });
      this._drawCheckboxSymbol(doc, tx + techoLabelW + (techoW - techoLabelW) / 2 - 3.5, yy + rowH / 2 - 3.5, marcado, 7);
    });

    // Calefacción: TIPO y FRECUENCIA, etiqueta a la izquierda.
    this._drawCeldaHorizontalFrio(doc, cx, by, calW, rowH, 'TIPO', d.calefaccionTipo || '—', 62);
    this._drawCeldaHorizontalFrio(doc, cx, by + rowH, calW, rowH, 'FRECUENCIA', d.calefaccionFrecuencia || '—', 62);

    return by + bodyH;
  }

  /** Descripción detallada de la prenda (área libre) con el Código para Icl a la derecha. */
  private _drawEtFrioPrendaDescripcion(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const h = 56;
    const iclW = ET_FRIO_ICL_COL_W;
    const descW = USABLE_W - iclW;
    const x0 = PAGE.margin;

    this._drawCeldaVerticalFrio(doc, x0, y, descW, h, 'Descripción detallada (indicar material):', d.descripcionPrenda);
    this._drawCeldaVerticalFrio(doc, x0 + descW, y, iclW, h, 'Código para Icl:', d.icl || '—', 6, 9);

    return y + h;
  }

  /** Fila PARTES DEL CUERPO NO CUBIERTAS + ¿Prenda externa para uso en exterior? (SÍ / NO). */
  private _drawPrendaIclFrio(doc: PDFKit.PDFDocument, y: number, d: EstresTermicoFrioFichaPdfData): number {
    const rowH = 15;
    const h = rowH * 2;
    const partesLabelW = 96;
    const preguntaW = 148;
    // Mismo ancho que la columna "Código para Icl" para que la línea divisoria
    // sea continua entre los dos bloques.
    const siNoW = ET_FRIO_ICL_COL_W;
    const ejemploW = USABLE_W - partesLabelW - preguntaW - siNoW;
    const x0 = PAGE.margin;

    // Etiqueta sombreada que abarca las dos filas.
    doc.fillColor(COLORS.headerBg).rect(x0, y, partesLabelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x0, y, partesLabelW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    const etiqueta = 'PARTES DEL CUERPO NO CUBIERTAS POR PRENDAS';
    const etiquetaH = doc.heightOfString(etiqueta, { width: partesLabelW - 8 });
    doc.text(etiqueta, x0 + 4, y + Math.max(2, (h - etiquetaH) / 2), { width: partesLabelW - 8 });

    // Valor con el ejemplo como sub-etiqueta, igual que en el papel.
    this._drawCeldaVerticalFrio(doc, x0 + partesLabelW, y, ejemploW, h, 'Ejemplo (rostro y manos)', d.partesNoCubiertas || '—', 5.5, 7);

    // Pregunta de prenda externa.
    const px = x0 + partesLabelW + ejemploW;
    doc.strokeColor(COLORS.border).rect(px, y, preguntaW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    const pregunta = '¿Prenda externa diseñada para uso en exterior?';
    const preguntaH = doc.heightOfString(pregunta, { width: preguntaW - 8 });
    doc.text(pregunta, px + 4, y + Math.max(2, (h - preguntaH) / 2), { width: preguntaW - 8 });

    // SÍ / NO, una opción por fila.
    const sx = px + preguntaW;
    const siNoLabelW = 26;
    const respuestas: Array<[string, boolean]> = [
      ['SÍ', d.prendaExteriorExterior === 'si'],
      ['NO', d.prendaExteriorExterior === 'no'],
    ];
    respuestas.forEach(([texto, marcado], i) => {
      const yy = y + i * rowH;
      doc.fillColor(COLORS.headerBg).rect(sx, yy, siNoLabelW, rowH).fill();
      doc.strokeColor(COLORS.border).rect(sx, yy, siNoLabelW, rowH).stroke();
      doc.strokeColor(COLORS.border).rect(sx + siNoLabelW, yy, siNoW - siNoLabelW, rowH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(texto, sx + 4, yy + rowH / 2 - 3, { width: siNoLabelW - 8, lineBreak: false });
      this._drawCheckboxSymbol(doc, sx + siNoLabelW + (siNoW - siNoLabelW) / 2 - 3.5, yy + rowH / 2 - 3.5, marcado, 7);
    });

    return y + h;
  }

  /** Página 2: Tabla N° 07 — Icl (conjunto de ropa). */
  private _renderEstresTermicoFrioPagina2TablaIcl(doc: PDFKit.PDFDocument, d: EstresTermicoFrioFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - ESTRÉS TÉRMICO POR FRÍO");
    y += 4;

    // Título de la tabla
    const titleH = 14;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text('Tabla N° 07 DEL CEN-PY-PR-06-I-01', PAGE.margin + 4, y + 4, { width: USABLE_W - 8, align: 'center', lineBreak: false });
    y += titleH;

    const codW = 60;
    const descW = USABLE_W - codW;
    const headerH = 14;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    doc.moveTo(PAGE.margin + codW, y).lineTo(PAGE.margin + codW, y + headerH).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('Código para Icl', PAGE.margin + 2, y + 4, { width: codW - 4, align: 'center', lineBreak: false });
    doc.text('Conjunto de ropa utilizada por el trabajador', PAGE.margin + codW + 2, y + 4, { width: descW - 4, align: 'center', lineBreak: false });
    y += headerH;

    const ICL_ROWS = [
      { icl: '0.5',    desc: 'Calzoncillos, camisa de manga corta, pantalones ajustados, calcetines hasta la pantorrilla, zapatos.' },
      { icl: '0.6',    desc: 'Calzoncillos, camisa, pantalones ajustados, calcetines, zapatos.' },
      { icl: '0.7',    desc: 'Calzoncillos, overoles, calcetines, zapatos.' },
      { icl: '0.8',    desc: 'Calzoncillos, camisa, overol, calcetines, zapatos.' },
      { icl: '0.9',    desc: 'Calzoncillos, camisa, pantalones, bata, calcetines, zapatos.' },
      { icl: '1.0',    desc: 'Calzoncillos, camiseta, calzoncillos, camisa, overoles, calcetines hasta la pantorrilla, zapatos.' },
      { icl: '1.1',    desc: 'Calzoncillos, camiseta, camisa, pantalones, chaleco, calcetines, zapatos.' },
      { icl: '1.3',    desc: 'Calzoncillos, camisa, pantalones, chaqueta, overoles, calcetines, zapatos.' },
      { icl: '1.4',    desc: 'Camiseta interior, calzoncillos, pantalones aislantes, chaqueta aislante, calcetines, zapatos.' },
      { icl: '1.5',    desc: 'Calzoncillos, camiseta, camisa, pantalones ajustados, overoles aislantes, calcetines hasta la pantorrilla, zapatos.' },
      { icl: '1.6',    desc: 'Calzoncillos, camiseta, camisa, pantalones, chaqueta, sobrecamisa, gorro, guantes, calcetines, zapatos.' },
      { icl: '1.9',    desc: 'Calzoncillos, camiseta, camisa, pantalones, chaqueta, sobrecamisa, sobrepantalones, calcetines, Zapatos.' },
      { icl: '2.0',    desc: 'Calzoncillos, camiseta, camisa, chaqueta, sobrecamisa, sobrepantalones, calcetines, zapatos, sombrero, guantes.' },
      { icl: '2.2',    desc: 'Camiseta interior, calzoncillos, pantalones aislantes, chaqueta aislante, sobrepantalones, sobrechaqueta, calcetines, zapatos.' },
      { icl: '2.6',    desc: 'Camiseta interior, calzoncillos, pantalones aislantes, chaqueta aislante, sobrepantalones, sobrechaqueta, calcetines, zapatos, gorro, guantes.' },
      { icl: '3 a 4.5', desc: 'Sistemas de vestimenta ártica.' },
      { icl: '3 a 9',  desc: 'Sacos de dormir.' },
    ];

    doc.font('Helvetica').fontSize(6.5);
    for (const row of ICL_ROWS) {
      const textH = doc.heightOfString(row.desc, { width: descW - 8 });
      const rowH = Math.max(14, textH + 6);
      doc.rect(PAGE.margin, y, codW, rowH).stroke(COLORS.border);
      doc.rect(PAGE.margin + codW, y, descW, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(row.icl, PAGE.margin + 2, y + rowH / 2 - 4, { width: codW - 4, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(6.5);
      doc.text(row.desc, PAGE.margin + codW + 4, y + 4, { width: descW - 8, align: 'justify' });
      y += rowH;
    }

    this._drawPaginaNumero(doc, 2, 4);
  }

  /** Página 3: Tabla N° 06 — Tasa Metabólica. */
  private _renderEstresTermicoFrioPagina3TasaMetabolica(doc: PDFKit.PDFDocument, d: EstresTermicoFrioFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - ESTRÉS TÉRMICO POR FRÍO");
    y += 4;

    const titleH = 14;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text('Tabla N° 06 DEL CEN-PY-PR-06-I-01', PAGE.margin + 4, y + 4, { width: USABLE_W - 8, align: 'center', lineBreak: false });
    y += titleH;

    const tasaW = 100;
    const tipoW = USABLE_W - tasaW;
    const headerH = 14;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    doc.moveTo(PAGE.margin + tasaW, y).lineTo(PAGE.margin + tasaW, y + headerH).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('Tasa Metabólica (W.m-2)', PAGE.margin + 2, y + 4, { width: tasaW - 4, align: 'center', lineBreak: false });
    doc.text('Tipo de Actividad', PAGE.margin + tasaW + 2, y + 4, { width: tipoW - 4, align: 'center', lineBreak: false });
    y += headerH;

    const TASA_ROWS = [
      { valor: '65',  desc: 'Descansando, sentado.' },
      { valor: '80',  desc: 'Trabajo manual ligero (escritura, mecanografía, dibujo); inspección, montaje o clasificación de materiales muy ligeros.' },
      { valor: '100', desc: 'Trabajo manual (pequeñas herramientas de banco); trabajo de brazos (conducción del vehículo en condiciones normales, funcionamiento del interruptor de pie o pedal); mecanizado con herramientas de baja potencia; paseo ligero.' },
      { valor: '140', desc: 'Trabajo de manos y brazos a ritmo moderado; montaje y ensamble de piezas de material ligero.' },
      { valor: '165', desc: 'Trabajo sostenido de manos y brazos (martillar clavos, limar); trabajar con equipos y herramientas ligeros; trabajo de brazos y piernas (operación todoterreno de camiones, tractores o equipos de construcción).' },
      { valor: '175', desc: 'Trabajo de brazos y tronco; trabajar con martillo neumático; manipulación intermitente de material moderadamente pesado; empujar o tirar de carros o carretillas de peso ligero; caminar a una velocidad de 4 km/h a 5 km/h; conducción de motos de nieve.' },
      { valor: '230', desc: 'Trabajo intenso de brazos y tronco; llevar material pesado; palear trabajo con mazo; tala de árboles con motosierra; cortar el césped a mano; excavación; caminar a una velocidad de 5 km/h a 6 km/h 6 km/h; empujar o tirar de carros de mano o carretillas muy cargados; astillado de piezas fundidas; colocación de bloques de hormigón; moto de nieve en terreno pesado.' },
      { valor: '290', desc: 'Actividad muy intensa a ritmo rápido al máximo; trabajando con un hacha; palear o cavar intensamente; subir escaleras, rampas o escaleras; caminar rápidamente con pequeños pasos; corriendо; caminar a una velocidad superior a 6 km/h; caminando en nieve profunda y suelta.' },
      { valor: '400', desc: 'Actividad muy intensa sostenida sin interrupciones; Trabajos de emergencia y rescate de alta intensidad.' },
    ];

    doc.font('Helvetica').fontSize(6.5);
    for (const row of TASA_ROWS) {
      const textH = doc.heightOfString(row.desc, { width: tipoW - 8 });
      const rowH = Math.max(16, textH + 8);
      doc.rect(PAGE.margin, y, tasaW, rowH).stroke(COLORS.border);
      doc.rect(PAGE.margin + tasaW, y, tipoW, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
      doc.text(row.valor, PAGE.margin + 2, y + rowH / 2 - 4, { width: tasaW - 4, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(6.5);
      doc.text(row.desc, PAGE.margin + tasaW + 4, y + 4, { width: tipoW - 8, align: 'justify' });
      y += rowH;
    }

    this._drawPaginaNumero(doc, 3, 4);
  }

  /** Página 4: Resultados de mediciones, observaciones y firmas. */
  private _renderEstresTermicoFrioPagina4(doc: PDFKit.PDFDocument, d: EstresTermicoFrioFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - ESTRÉS TÉRMICO POR FRÍO");
    y += 4;
    // La descripción de actividades vive en la hoja 1, como en la ficha en papel.
    y = this._drawTablaMedicionesEstresTermicoFrio(doc, y, d.mediciones);
    // Las firmas van ancladas al fondo, a 12 pt del pie; las observaciones
    // ocupan todo el espacio que queda entre la tabla y ese bloque.
    const pieTop = PAGE.h - PAGE.margin - ET_FRIO_PIE_H;
    const firmasTop = pieTop - 12 - ET_FRIO_FIRMAS_H;
    this._drawObservacionesFrio(doc, y, Math.min(ET_FRIO_OBS_H, firmasTop - 8 - y), d.observaciones);
    this._drawFirmasEstresTermicoFrio(doc, firmasTop - 8, d, PAGE2_CONTENT_BOTTOM, ET_FRIO_FIRMAS_H);
    this._drawPieFichaCampoFrio(doc);
    this._drawPaginaNumero(doc, 4, 4);
  }

  private _drawTablaMedicionesEstresTermicoFrio(
    doc: PDFKit.PDFDocument,
    y: number,
    mediciones: Array<{ item: string; actividad: string; tasaMetabolica: string; ta: string; tg: string; v: string; hr: string }>,
  ): number {
    // Cabecera en dos niveles: N°, ACTIVIDADES y el código de tasa abarcan las
    // dos filas; RESULTADOS DE MEDICIONES agrupa las cuatro columnas de medida.
    const fijos = ['N°', 'ACTIVIDADES', 'Código de\nTasa\nMetabólica\n(ver tabla 6)'];
    const medidas = [
      'Temperatura\ndel aire\nTA (°C)',
      'Temperatura\nde globo\nTG (°C)',
      'Velocidad\ndel aire\nV (m/s)',
      'Humedad\nRelativa\nHR (%)',
    ];
    const widths = [22, USABLE_W - 22 - 60 - 50 - 50 - 50 - 50, 60, 50, 50, 50, 50];
    const headerH1 = 12;
    const headerH2 = 26;
    const headerH = headerH1 + headerH2;
    const rowH = 18;
    const filasCount = 5;
    const rows = filasVisibles(
      mediciones,
      { item: '1', actividad: '', tasaMetabolica: '', ta: '', tg: '', v: '', hr: '' },
      filasCount,
    );
    const totalH = headerH + rowH * rows.length;
    const xMedidas = PAGE.margin + widths[0] + widths[1] + widths[2];

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();

    // Título agrupado y línea que lo separa de sus sub-columnas.
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('RESULTADOS DE MEDICIONES', xMedidas + 2, y + 3.5, {
      width: PAGE.margin + USABLE_W - xMedidas - 4,
      align: 'center',
      lineBreak: false,
    });
    doc.moveTo(xMedidas, y + headerH1).lineTo(PAGE.margin + USABLE_W, y + headerH1).stroke(COLORS.border);

    let x = PAGE.margin;
    doc.font('Helvetica-Bold').fontSize(5.5);
    fijos.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      const hAlto = doc.heightOfString(h, { width: widths[i] - 4 });
      doc.text(h, x + 2, y + Math.max(2, (headerH - hAlto) / 2), { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    medidas.forEach((h, i) => {
      const w = widths[3 + i];
      // La divisoria de las columnas de medida arranca bajo el título agrupado.
      doc.moveTo(x, i === 0 ? y : y + headerH1).lineTo(x, y + totalH).stroke(COLORS.border);
      const hAlto = doc.heightOfString(h, { width: w - 4 });
      doc.text(h, x + 2, y + headerH1 + Math.max(2, (headerH2 - hAlto) / 2), { width: w - 4, align: 'center' });
      x += w;
    });
    y += headerH;

    doc.font('Helvetica').fontSize(6);
    rows.forEach((row) => {
      const cells = [
        row.item || '—',
        row.actividad || '—',
        row.tasaMetabolica || '—',
        row.ta || '—',
        row.tg || '—',
        row.v || '—',
        row.hr || '—',
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c, x + 2, y + 5, { width: widths[i] - 4, align: i === 0 ? 'center' : 'left', lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    });
    return y + 4;
  }

  /** Barra OBSERVACIONES Y/O COMENTARIOS con su área libre debajo. */
  private _drawObservacionesFrio(doc: PDFKit.PDFDocument, y: number, h: number, observaciones: string): number {
    const barraH = 14;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, barraH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, barraH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('OBSERVACIONES Y/O COMENTARIOS', PAGE.margin + 4, y + 4, {
      width: USABLE_W - 8,
      align: 'center',
      lineBreak: false,
    });

    const areaH = Math.max(24, h - barraH);
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y + barraH, USABLE_W, areaH).stroke();
    doc.font('Helvetica').fontSize(7);
    doc.text(observaciones || '', PAGE.margin + 4, y + barraH + 4, {
      width: USABLE_W - 8,
      height: areaH - 8,
      ellipsis: true,
    });
    return y + barraH + areaH;
  }

  private _drawFirmasEstresTermicoFrio(
    doc: PDFKit.PDFDocument,
    y: number,
    d: EstresTermicoFrioFichaPdfData,
    maxBottom: number,
    alturaFija?: number,
  ): number {
    return this._drawFirmasEtFrio(doc, y, d, maxBottom, alturaFija);
  }

  /** Firmas específicas para Estrés Térmico por Frío: Colaborador, Proyectista, Cliente. */
  private _drawFirmasEtFrio(
    doc: PDFKit.PDFDocument,
    y: number,
    d: EstresTermicoFrioFichaPdfData,
    maxBottom: number,
    alturaFija?: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    const blockH = alturaFija ?? Math.min(95, Math.max(72, maxBottom - y - 4));

    const colaborador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const proyectista = d.firmas.find((f) => f.rol === 'monitorista');
    const cliente = d.firmas.find((f) => f.rol === 'cliente');

    const bloques = [
      {
        titulo: 'COLABORADOR',
        nombre: colaborador?.nombre ?? d.nombreColaborador,
        url: colaborador?.firmaImagenUrl,
      },
      {
        titulo: 'PROYECTISTA',
        nombre: proyectista?.nombre ?? d.monitorista,
        url: proyectista?.firmaImagenUrl,
      },
      {
        titulo: 'CLIENTE',
        nombre: cliente?.nombre,
        url: cliente?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center', lineBreak: false });

      const imgY = y + 18;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: 40, fit: [colW - 12, 40] });
          } catch {
            doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 22, {
        width: colW - 8,
        lineBreak: false,
      });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 12, {
        width: colW - 8,
        height: 9,
        ellipsis: true,
        lineBreak: false,
      });
    });

    return y + blockH;
  }

  /**
   * Pie de página de la Ficha de Campo - Estrés Térmico por Frío (foto 5).
   * Si se indica la página, el "Pág. X de Y" va a la derecha del pie, a la
   * altura de la línea central, como en la ficha en papel.
   */
  private _drawPieFichaCampoFrio(doc: PDFKit.PDFDocument, pagina?: number, total?: number): void {
    const lineH = 8.5;
    const startY = PAGE.h - PAGE.margin - lineH * 3 - 6;
    const numeroW = 60;
    const textoW = pagina ? USABLE_W - numeroW : USABLE_W;
    if (!pagina) {
      doc.strokeColor('#BBBBBB').lineWidth(0.4);
      doc.moveTo(PAGE.margin, startY - 3).lineTo(PAGE.margin + USABLE_W, startY - 3).stroke();
    }
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(5.5);
    doc.text(
      '*Las firmas en el presente registro dan conformidad y veracidad de la actividad evaluada.',
      PAGE.margin, startY, { width: textoW, align: 'center', lineBreak: false },
    );
    doc.text(
      '**GLOBAL GROUP S.A.C. no se responsabiliza por la omisión de información una vez validado el registro.',
      PAGE.margin, startY + lineH, { width: textoW, align: 'center', lineBreak: false },
    );
    doc.text(
      '***La firma del colaborador podrá ser exclusiva dependiendo la disponibilidad y accesibilidad a este.',
      PAGE.margin, startY + lineH * 2, { width: textoW, align: 'center', lineBreak: false },
    );
    if (pagina) {
      doc.font('Helvetica-Bold').fontSize(6.5);
      doc.text(`Pág. ${pagina} de ${total}`, PAGE.margin + textoW, startY + lineH - 0.5, {
        width: numeroW,
        align: 'right',
        lineBreak: false,
      });
    }
  }

  private _drawTituloSeccion(doc: PDFKit.PDFDocument, y: number, titulo: string): number {
    const h = 16;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text(titulo, PAGE.margin + 4, y + 4, { width: USABLE_W - 8, align: 'center', lineBreak: false });
    return y + h;
  }

  /** Casilla con tilde vectorial (sin fuentes especiales que desalinean el texto). */
  private _drawCheckboxSymbol(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    checked: boolean,
    size = 7,
  ): void {
    doc.save();
    doc.strokeColor(COLORS.border).lineWidth(0.55);
    doc.rect(x, y, size, size).stroke();
    if (checked) {
      doc
        .strokeColor(COLORS.text)
        .lineWidth(0.85)
        .lineCap('round')
        .lineJoin('round')
        .moveTo(x + size * 0.18, y + size * 0.52)
        .lineTo(x + size * 0.4, y + size * 0.76)
        .lineTo(x + size * 0.84, y + size * 0.24)
        .stroke();
    }
    doc.restore();
  }

  private _drawTablaActividadesEt(
    doc: PDFKit.PDFDocument,
    y: number,
    actividades: ActividadEtPdf[],
  ): number {
    const headers = ['N°', 'DESCRIPCIÓN DE ACTIVIDADES DEL PUESTO MONITOREADO', 'UBICACIÓN', 'TIEMPO'];
    const widths = [22, USABLE_W - 22 - 90 - 55, 90, 55];
    const headerH = 20;
    const rowH = 18;
    const filas = filasVisibles(
      actividades,
      { numero: 1, descripcion: '', ubicacion: '', tiempo: '' },
      4,
    );
    const totalH = headerH + rowH * filas.length;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 5, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;
    filas.forEach((row) => {
      const cells = [
        String(row.numero).padStart(2, '0'),
        row.descripcion || '—',
        row.ubicacion || '—',
        row.tiempo || '—',
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.font('Helvetica').fontSize(6);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c, x + 2, y + 5, { width: widths[i] - 4, align: i === 0 ? 'center' : 'left', lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  private _drawTablaMedicionesTermicas(
    doc: PDFKit.PDFDocument,
    y: number,
    zona: ZonaMedicionesTermicasPdf,
  ): number {
    const headers = [
      'POSICIÓN',
      'Altura de medición\n(m)',
      'Temperatura de\nglobo\nTG (°C)',
      'Temperatura de\nbulbo húmedo\nnatural TBH (°C)',
      'Temperatura del\naire, TA (°C)',
      'Humedad\nRelativa',
      'Velocidad del\nviento m/s',
    ];
    const widths = [52, 60, 66, 70, 62, 52, USABLE_W - 52 - 60 - 66 - 70 - 62 - 52];
    const headerH = 32;
    const rowH = 16;
    const filas: Array<{ pos: string; altura: string; m: MedidaTermicaPdf; mergePos?: boolean }> = [
      { pos: 'DE PIE', altura: 'Cabeza 1.7', m: zona.dePie.cabeza },
      { pos: 'DE PIE', altura: 'Abdomen 1.1', m: zona.dePie.abdomen, mergePos: true },
      { pos: 'DE PIE', altura: 'Tobillos 0.1', m: zona.dePie.tobillos, mergePos: true },
      { pos: 'SENTADO', altura: 'Cabeza 1.7', m: zona.sentado.cabeza },
      { pos: 'SENTADO', altura: 'Abdomen 1.1', m: zona.sentado.abdomen, mergePos: true },
      { pos: 'SENTADO', altura: 'Tobillos 0.1', m: zona.sentado.tobillos, mergePos: true },
    ];
    const totalH = headerH + rowH * filas.length;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      const hAlto = doc.heightOfString(h, { width: widths[i] - 4 });
      doc.text(h, x + 2, y + Math.max(2, (headerH - hAlto) / 2), { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;
    let posLabel = '';
    filas.forEach((row, idx) => {
      const showPos = !row.mergePos;
      if (showPos) {
        posLabel = row.pos;
      }
      const cells = [
        showPos ? posLabel : '',
        row.altura,
        row.m.tg || '—',
        row.m.tbh || '—',
        row.m.ta || '—',
        row.m.humedad || '—',
        row.m.viento || '—',
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.font('Helvetica').fontSize(5.5);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        if (i === 0 && showPos) {
          doc.font('Helvetica-Bold').fontSize(5.5);
          doc.text(c, x + 2, y + 4, { width: widths[i] - 4, align: 'center', lineBreak: false });
          doc.font('Helvetica').fontSize(5.5);
        } else if (i === 0) {
          /* celda fusionada visualmente */
        } else {
          doc.text(c, x + 2, y + 4, { width: widths[i] - 4, align: i === 1 ? 'left' : 'center', lineBreak: false });
        }
        x += widths[i];
      });
      if (showPos && idx < filas.length - 1 && filas[idx + 1]?.mergePos) {
        doc.moveTo(PAGE.margin, y).lineTo(PAGE.margin + widths[0], y).stroke(COLORS.border);
      }
      y += rowH;
    });
    return y;
  }

  private _drawFirmasEtCalor(
    doc: PDFKit.PDFDocument,
    y: number,
    d: EstresTermicoCalorFichaPdfData,
    maxBottom: number,
  ): number {
    const adaptado: AgentesQuimicosFichaPdfData = {
      codigoDocumento: d.codigoDocumento,
      versionDocumento: d.versionDocumento,
      fechaDocumento: d.fechaDocumento,
      codigoEvaluacion: d.codigoEvaluacion,
      agenteEvaluado: '—',
      empresa: d.empresa,
      sede: d.sede,
      fechaCampo: d.fechaCampo,
      puestoTrabajo: d.puestoTrabajo,
      dni: d.dni,
      nombreColaborador: d.nombreColaborador,
      area: d.area,
      zonaLabora: d.zonaLabora,
      horarioTrabajo: d.horarioTrabajo,
      bombaMarcaModelo: '—',
      bombaSerie: '—',
      calibradorMarcaModelo: '—',
      calibradorSerie: '—',
      lmp: null,
      flujoEvaluacion: '—',
      tiempoExposicion: '—',
      cassettes: [],
      codigoCassette: '—',
      horaInicio: '—',
      horaFin: '—',
      flujoPre: { f1: '—', f2: '—', f3: '—', promedio: '—' },
      flujoPost: { f1: '—', f2: '—', f3: '—', promedio: '—' },
      flujoPromedio: '—',
      tareas: [],
      proteccionRespiratoria: {
        cuentaRespirador: false,
        marcaModeloSerie: '—',
        frecuenciaCambio: '—',
        cuentaFiltro: false,
        filtroTipo: '—',
        filtroCodigo: '—',
        filtroFrecuencia: '—',
        cuentaMascarilla: false,
        mascarillaModelo: '—',
        mascarillaFrecuencia: '—',
      },
      fuenteExposicion: '—',
      medidasControl: '—',
      monitorista: d.monitorista,
      firmas: d.firmas,
      valoresDesdeArchivo: d.valoresDesdeArchivo,
      generadoEn: d.generadoEn,
      generadoPor: d.generadoPor,
    };
    return this._drawFirmasTres(doc, y, adaptado, maxBottom);
  }

  private _renderGasesPagina2(doc: PDFKit.PDFDocument, d: GasesFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - COV's Y GASES");
    y += 4;
    // Las firmas quedan ancladas al fondo, a 12px del pie de página; el análisis
    // gráfico y la evidencia visual ocupan el espacio que queda por encima.
    const firmasBottom = PAGE2_CONTENT_BOTTOM - GAS_FIRMAS_PIE_GAP;
    const firmasY = firmasBottom - GAS_FIRMAS_H - 8;
    y = this._drawGraficaCsv(doc, y, d.graficaCsvUrl, firmasY);
    this._drawEvidenciaVisual(doc, y, d.fotos, firmasY);
    this._drawFirmasGases(doc, firmasY, d, firmasBottom);
    this._drawPiePagina2(doc, d);
  }

  /**
   * Datos generales de la ficha de gases en un único contenedor: EMPRESA /
   * SEDE / FECHA arriba y, debajo, los datos del colaborador con REGISTRO /
   * D.N.I. y HORARIO DE TRABAJO abarcando dos filas cada uno (igual que la
   * ficha en papel).
   */
  private _drawGasesBloqueDatos(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const rowH = GAS_ROW_H;
    const rightW = USABLE_W * 0.28;
    const leftW = USABLE_W - rightW;
    const leftLabelW = 145;
    const rightLabelW = 78;
    const x0 = PAGE.margin;
    const xr = x0 + leftW;

    // Fila superior: EMPRESA y SEDE reparten el ancho izquierdo y FECHA queda
    // alineada con la columna derecha del bloque del colaborador.
    const empresaW = leftW * 0.62;
    this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, rowH, 'EMPRESA', d.empresa, 48, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, leftW - empresaW, rowH, 'SEDE', d.sede, 32, 'center');
    this._drawCeldaHorizontalFrio(doc, xr, y, rightW, rowH, 'FECHA', this._fmtDate(d.fechaCampo), rightLabelW, 'center');

    const yCol = y + rowH;
    const filas: Array<[string, string]> = [
      ['PUESTO DE TRABAJO', d.puestoTrabajo ?? '—'],
      ['APELLIDOS Y NOMBRES DEL COLABORADOR', d.nombreColaborador ?? '—'],
      ['ÁREA A LA QUE PERTENECE', d.area ?? '—'],
      ['ZONA DONDE LABORA', d.zonaLabora ?? '—'],
    ];
    filas.forEach(([label, valor], i) => {
      this._drawCeldaHorizontalFrio(doc, x0, yCol + i * rowH, leftW, rowH, label, valor, leftLabelW, 'center');
    });

    this._drawCeldaHorizontalFrio(doc, xr, yCol, rightW, rowH * 2, 'REGISTRO / D.N.I.', d.dni ?? '—', rightLabelW, 'center');
    this._drawCeldaHorizontalFrio(doc, xr, yCol + rowH * 2, rightW, rowH * 2, 'HORARIO DE TRABAJO', d.horarioTrabajo, rightLabelW, 'center');

    return yCol + rowH * 4;
  }

  /** EQUIPO (MARCA / MODELO) y N° DE SERIE en una fila horizontal. */
  private _drawGasesFilaEquipo(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const h = GAS_ROW_H;
    const serieW = USABLE_W * 0.3;
    const equipoW = USABLE_W - serieW;

    this._drawCeldaHorizontalFrio(doc, PAGE.margin, y, equipoW, h, 'EQUIPO (MARCA / MODELO)', d.equipoMarcaModelo, 108, 'center');
    this._drawCeldaHorizontalFrio(doc, PAGE.margin + equipoW, y, serieW, h, 'N° DE SERIE', d.equipoSerie, 62, 'center');

    return y + h;
  }

  /** HORA DE INICIO / HORA DE FINALIZACIÓN / TIEMPO DE EXPOSICIÓN en horizontal. */
  private _drawGasesFilaHoras(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const h = GAS_ROW_H;
    const inicioW = USABLE_W * 0.3;
    const finW = USABLE_W * 0.37;
    const tiempoW = USABLE_W - inicioW - finW;
    const x0 = PAGE.margin;

    this._drawCeldaHorizontalFrio(doc, x0, y, inicioW, h, 'HORA DE INICIO', d.horaMonitoreoInicio, 82, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + inicioW, y, finW, h, 'HORA DE FINALIZACIÓN', d.horaMonitoreoFin, 104, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + inicioW + finW, y, tiempoW, h, 'TIEMPO DE EXPOSICIÓN', d.tiempoExposicion, 102, 'center');

    return y + h;
  }

  /**
   * Filas AGENTE EVALUADO / RESULTADO en horizontal (una fila por agente, con
   * un mínimo de cuatro como en la ficha en papel).
   */
  private _drawGasesFilasAgentes(doc: PDFKit.PDFDocument, y: number, filas: FilaAgenteGasesPdf[]): number {
    const h = GAS_ROW_H;
    const rows = filasVisibles(
      filas,
      { agenteEvaluado: '', resultado: '' },
      Math.max(filas.length, GAS_MIN_FILAS_AGENTE),
    );
    const resultadoW = USABLE_W * 0.38;
    const agenteW = USABLE_W - resultadoW;

    rows.forEach((row, i) => {
      const fy = y + i * h;
      this._drawCeldaHorizontalFrio(doc, PAGE.margin, fy, agenteW, h, 'AGENTE EVALUADO', row.agenteEvaluado, 100, 'center');
      this._drawCeldaHorizontalFrio(doc, PAGE.margin + agenteW, fy, resultadoW, h, 'RESULTADO', row.resultado, 92, 'center');
    });

    return y + h * rows.length;
  }

  /** MATERIAL O COMPUESTO EVALUADO y FRECUENCIA Y TIEMPO DE USO en horizontal. */
  private _drawGasesFilaMaterial(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const h = 22;
    const frecuenciaW = USABLE_W * 0.48;
    const materialW = USABLE_W - frecuenciaW;

    this._drawCeldaHorizontalFrio(doc, PAGE.margin, y, materialW, h, 'MATERIAL O COMPUESTO EVALUADO', d.materialCompuesto, 100, 'center');
    this._drawCeldaHorizontalFrio(
      doc,
      PAGE.margin + materialW,
      y,
      frecuenciaW,
      h,
      'FRECUENCIA Y TIEMPO DE USO\n(diario/semanal/mensual/anual)',
      d.frecuenciaTiempoUso,
      146,
      'center',
    );

    return y + h;
  }

  /** UBICACIÓN / DESCRIPCIÓN DE TAREAS / DURACIÓN Y FRECUENCIA: cabecera y valores debajo. */
  private _drawGasesBloqueTareas(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const ubicacionW = USABLE_W * 0.2;
    const duracionW = USABLE_W * 0.24;
    const tareasW = USABLE_W - ubicacionW - duracionW;

    return this._drawGasesColumnas(
      doc,
      y,
      [
        { titulo: 'UBICACIÓN', valor: d.ubicacionMonitoreo, w: ubicacionW },
        { titulo: 'DESCRIPCIÓN DE TAREAS DEL PUESTO DURANTE MONITOREO', valor: d.descripcionTareasMonitoreo, w: tareasW },
        { titulo: 'DURACIÓN Y FRECUENCIA DE TAREA', valor: d.duracionFrecuenciaTarea, w: duracionW },
      ],
      20,
      42,
    );
  }

  /** DESCRIPCIÓN GENERAL DE ACTIVIDADES / DESCRIPCIÓN DEL ÁREA O ZONA DE TRABAJO. */
  private _drawGasesBloqueDescripciones(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const colW = USABLE_W / 2;
    return this._drawGasesColumnas(
      doc,
      y,
      [
        { titulo: 'DESCRIPCIÓN GENERAL DE ACTIVIDADES DEL PUESTO', valor: d.descripcionActividadesPuesto, w: colW },
        { titulo: 'DESCRIPCIÓN DEL ÁREA O ZONA DE TRABAJO', valor: d.descripcionAreaZona, w: colW },
      ],
      16,
      54,
    );
  }

  /** FUENTE DE EXPOSICIÓN / MEDIDAS DE CONTROL - OBSERVACIONES. */
  private _drawGasesBloqueFuente(doc: PDFKit.PDFDocument, y: number, d: GasesFichaPdfData): number {
    const colW = USABLE_W / 2;
    return this._drawGasesColumnas(
      doc,
      y,
      [
        { titulo: 'FUENTE DE EXPOSICIÓN', valor: d.fuenteExposicion, w: colW },
        { titulo: 'MEDIDAS DE CONTROL / OBSERVACIONES', valor: d.medidasControl, w: colW },
      ],
      16,
      54,
    );
  }

  /**
   * Bloque "vertical" de la ficha de gases: una fila de cabeceras grises y,
   * debajo, una celda de valor por columna.
   */
  private _drawGasesColumnas(
    doc: PDFKit.PDFDocument,
    y: number,
    cols: Array<{ titulo: string; valor: string; w: number }>,
    headerH: number,
    bodyH: number,
  ): number {
    let x = PAGE.margin;
    cols.forEach((col) => {
      doc.fillColor(COLORS.headerBg).rect(x, y, col.w, headerH).fill();
      doc.strokeColor(COLORS.border).rect(x, y, col.w, headerH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      const tituloH = doc.heightOfString(col.titulo, { width: col.w - 6 });
      doc.text(col.titulo, x + 3, y + Math.max(1, (headerH - tituloH) / 2), {
        width: col.w - 6,
        height: headerH - 2,
        align: 'center',
        ellipsis: true,
      });

      doc.strokeColor(COLORS.border).rect(x, y + headerH, col.w, bodyH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      doc.text(col.valor || '—', x + 4, y + headerH + 4, {
        width: col.w - 8,
        height: bodyH - 6,
        ellipsis: true,
      });
      x += col.w;
    });

    return y + headerH + bodyH;
  }

  /**
   * Bloque de protección respiratoria de la ficha de gases: tres columnas
   * (respirador, filtros/cartuchos y mascarilla) con sus casillas SI/NO y los
   * datos en horizontal, tal cual el formato en papel.
   */
  private _drawGasesBloqueEpp(doc: PDFKit.PDFDocument, y: number, p: ProteccionRespiratoriaPdf): number {
    const headerH = 20;
    const respiradorW = USABLE_W * EPP_RESPIRADOR_FRAC;
    const filtroW = USABLE_W * EPP_FILTRO_FRAC;
    const mascarillaW = USABLE_W - respiradorW - filtroW;
    const x0 = PAGE.margin;
    const xf = x0 + respiradorW;
    const xm = xf + filtroW;
    const val = (v?: string) => (v && v.trim() && v.trim() !== '—' ? v.trim() : '—');

    // Cabeceras de las tres columnas.
    this._drawGasesEppTitulo(doc, x0, y, respiradorW, headerH, 'CUENTA CON RESPIRADOR MEDIA CARA Y/O FULL FACE');
    this._drawGasesEppTitulo(doc, xf, y, filtroW, headerH, 'FILTRO(S) O CARTUCHO(S)');
    this._drawGasesEppTitulo(doc, xm, y, mascarillaW, headerH, 'CUENTA Y USA MASCARILLA');

    // Cada fila crece hasta que su valor más largo entra completo; las tres
    // columnas comparten el alto para no romper la retícula.
    const celdas: Array<Array<{ label: string; value: string; labelW: number } | null>> = [
      [
        null,
        { label: 'TIPO', value: val(p.filtroTipo), labelW: 58 },
        null,
      ],
      [
        { label: 'MARCA/MODELO / N° SERIE', value: val(p.marcaModeloSerie), labelW: 92 },
        { label: 'CÓDIGO', value: val(p.filtroCodigo), labelW: 58 },
        { label: 'MODELO', value: val(p.mascarillaModelo), labelW: 62 },
      ],
      [
        { label: 'FRECUENCIA DE CAMBIO', value: val(p.frecuenciaCambio), labelW: 92 },
        { label: 'FRECUENCIA DE CAMBIO', value: val(p.filtroFrecuencia), labelW: 58 },
        { label: 'FRECUENCIA DE CAMBIO', value: val(p.mascarillaFrecuencia), labelW: 62 },
      ],
    ];
    const anchos = [respiradorW, filtroW, mascarillaW];
    const xs = [x0, xf, xm];

    let fy = y + headerH;
    celdas.forEach((fila, idx) => {
      const rowH = this._gasesEppAltoFila(doc, fila, anchos);
      fila.forEach((celda, col) => {
        if (celda) {
          this._drawCeldaHorizontalFrio(doc, xs[col], fy, anchos[col], rowH, celda.label, celda.value, celda.labelW, 'center', true);
        } else if (idx === 0) {
          // Primera fila: las columnas de respirador y mascarilla llevan SI / NO.
          this._drawGasesSiNo(doc, xs[col], fy, anchos[col], rowH, col === 0 ? p.cuentaRespirador : p.cuentaMascarilla);
        }
      });
      fy += rowH;
    });

    return fy;
  }

  /**
   * Alto de una fila del bloque de protección respiratoria: el valor más largo
   * manda, con un máximo de tres renglones para que el bloque no se dispare.
   */
  private _gasesEppAltoFila(
    doc: PDFKit.PDFDocument,
    fila: Array<{ value: string; labelW: number } | null>,
    anchos: number[],
  ): number {
    doc.font('Helvetica').fontSize(7);
    const alto = fila.reduce((max, celda, col) => {
      if (!celda) return max;
      const h = doc.heightOfString(celda.value, { width: anchos[col] - celda.labelW - 8 });
      return Math.max(max, h);
    }, 0);
    return Math.min(GAS_EPP_ROW_MAX_H, Math.max(GAS_EPP_ROW_H, Math.ceil(alto) + 6));
  }

  /** Cabecera gris de una columna del bloque de protección respiratoria. */
  private _drawGasesEppTitulo(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    titulo: string,
  ): void {
    doc.fillColor(COLORS.headerBg).rect(x, y, w, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, w, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    const tituloH = doc.heightOfString(titulo, { width: w - 6 });
    doc.text(titulo, x + 3, y + Math.max(1, (h - tituloH) / 2), {
      width: w - 6,
      height: h - 2,
      align: 'center',
      ellipsis: true,
    });
  }

  /** Par de casillas SI / NO con el aspa en la opción marcada. */
  private _drawGasesSiNo(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    marcado: boolean,
  ): void {
    const labelW = w * 0.23;
    const casillaW = w / 2 - labelW;

    const opciones: Array<[string, boolean]> = [
      ['SI', marcado],
      ['NO', !marcado],
    ];
    opciones.forEach(([label, activo], i) => {
      const lx = x + i * (labelW + casillaW);
      doc.fillColor(COLORS.headerBg).rect(lx, y, labelW, h).fill();
      doc.strokeColor(COLORS.border).rect(lx, y, labelW, h).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(label, lx + 2, y + h / 2 - 3.5, { width: labelW - 4, align: 'center', lineBreak: false });

      const cx = lx + labelW;
      doc.strokeColor(COLORS.border).rect(cx, y, casillaW, h).stroke();
      if (activo) this._drawEtCalorAspa(doc, cx + casillaW / 2, y + h / 2);
    });
  }

  private _drawFirmasGases(
    doc: PDFKit.PDFDocument,
    y: number,
    d: GasesFichaPdfData,
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    // El bloque llega justo hasta `maxBottom`, que la hoja 2 fija a 12px del pie.
    const blockH = Math.min(95, Math.max(72, maxBottom - y));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    // Acepta 'soma' (flujo antiguo) o 'cliente' (panel de firmas unificado actual).
    const soma = d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');

    const bloques = [
      {
        titulo: 'COLABORADOR',
        nombre: trabajador?.nombre ?? d.nombreColaborador,
        url: trabajador?.firmaImagenUrl,
      },
      {
        titulo: 'MONITORISTA',
        nombre: monitorista?.nombre ?? d.monitorista,
        url: monitorista?.firmaImagenUrl,
      },
      {
        titulo: 'JEFE SSOMAC / SUPERVISOR',
        nombre: soma?.nombre,
        url: soma?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center', lineBreak: false });

      const imgY = y + 18;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: 40, fit: [colW - 12, 40] });
          } catch {
            doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 40).lineTo(x + colW - 6, imgY + 40).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 22, {
        width: colW - 8,
        lineBreak: false,
      });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 12, {
        width: colW - 8,
        height: 9,
        ellipsis: true,
        lineBreak: false,
      });
    });

    return y + blockH;
  }

  private _drawMuestreoQuimico(doc: PDFKit.PDFDocument, y: number, d: AgentesQuimicosFichaPdfData): number {
    const headers = [
      'AGENTE EVALUADO',
      'L.M.P. (mg/m³)',
      'FLUJO DE EVALUACIÓN',
      'TIEMPO DE EXPOSICIÓN',
      'CÓDIGO DE CASSETTE',
      'HORA DE INICIO',
      'HORA DE FINALIZACIÓN',
    ];
    const cassettes =
      d.cassettes?.length
        ? d.cassettes
        : [{ codigo: d.codigoCassette ?? '—', horaInicio: d.horaInicio ?? '—', horaFin: d.horaFin ?? '—' }];
    // Proporciones tomadas de la ficha en papel: las tres últimas columnas
    // (CÓDIGO DE CASSETTE / HORA DE INICIO / HORA DE FINALIZACIÓN) son más
    // anchas que las cuatro primeras porque ahí se apilan todos los cassettes.
    const fracciones = [0.14, 0.107, 0.109, 0.113, 0.177, 0.177, 0.177];
    const anchos = fracciones.map((f) => USABLE_W * f);
    const mergedW = anchos.slice(0, 4).reduce((a, b) => a + b, 0);
    const headerH = 22;
    // Con muchos cassettes se compacta la fila para que la ficha entre en una hoja.
    const rowH = cassettes.length > 3 ? 18 : 22;
    const n = Math.max(cassettes.length, 1);
    const dataH = rowH * n;
    const totalH = headerH + dataH;
    const dataStartY = y + headerH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 3, { width: anchos[i] - 4, align: 'center' });
      x += anchos[i];
    });

    // Bloque único: agente, LMP, flujo y tiempo de exposición (no se repiten por cassette)
    doc.rect(PAGE.margin, dataStartY, mergedW, dataH).stroke(COLORS.border);
    const mergedVals = [
      d.agenteEvaluado || '—',
      d.lmp ? `${d.lmp}` : '—',
      d.flujoEvaluacion || '—',
      d.tiempoExposicion || '—',
    ];
    doc.font('Helvetica').fontSize(6.5);
    let sx = PAGE.margin;
    mergedVals.forEach((val, i) => {
      if (i > 0) {
        doc.moveTo(sx, dataStartY).lineTo(sx, dataStartY + dataH).stroke(COLORS.border);
      }
      doc.text(val, sx + 2, dataStartY + (dataH - 8) / 2, { width: anchos[i] - 4, align: 'center', lineBreak: false });
      sx += anchos[i];
    });

    // Filas de cassettes (solo código y horarios): se apilan en vertical dentro
    // de las tres últimas columnas, sin repetir el bloque de la izquierda.
    // La línea inferior de la cabecera se cierra también aquí para que
    // CÓDIGO DE CASSETTE / HORA DE INICIO / HORA DE FINALIZACIÓN queden con el
    // mismo recuadro que AGENTE EVALUADO, L.M.P., FLUJO y TIEMPO DE EXPOSICIÓN.
    doc.rect(PAGE.margin + mergedW, dataStartY, USABLE_W - mergedW, dataH).stroke(COLORS.border);
    cassettes.forEach((cassette, rowIdx) => {
      const rowY = dataStartY + rowIdx * rowH;
      if (rowIdx > 0) {
        doc.moveTo(PAGE.margin + mergedW, rowY).lineTo(PAGE.margin + USABLE_W, rowY).stroke(COLORS.border);
      }
      const vals = [
        cassette.codigo || '—',
        cassette.horaInicio || '—',
        cassette.horaFin || '—',
      ];
      x = PAGE.margin + mergedW;
      vals.forEach((v, i) => {
        const w = anchos[4 + i];
        if (i > 0) doc.moveTo(x, rowY).lineTo(x, rowY + rowH).stroke(COLORS.border);
        doc.text(v, x + 2, rowY + (rowH - 8) / 2, { width: w - 4, align: 'center', lineBreak: false });
        x += w;
      });
    });

    return y + totalH;
  }

  private _drawFlujoCalibracion(doc: PDFKit.PDFDocument, y: number, d: FlujosCalibracionPdfData): number {
    // Igual que la ficha en papel: en PRE y POST los factores van apilados en
    // vertical a la izquierda y el promedio del trío ocupa, en horizontal, la
    // mitad derecha del bloque. La tercera columna es solo el promedio final.
    const cols = [
      {
        title: 'TASA DE FLUJO DE PRE - CALIBRACIÓN (L/min)',
        data: d.flujoPre,
        labels: ['F1', 'F2', 'F3'],
        promedioLabel: 'Promedio (F1, F2 y F3)',
      },
      {
        title: 'TASA DE FLUJO DE POST - CALIBRACIÓN (L/min)',
        data: d.flujoPost,
        labels: ['F4', 'F5', 'F6'],
        promedioLabel: 'Promedio (F4, F5 y F6)',
      },
      {
        title: 'TASA DE FLUJO PROMEDIO (L/min)',
        data: null as FlujoCalibracionPdf | null,
        promedio: d.flujoPromedio,
      },
    ];
    // Los bloques PRE y POST necesitan más ancho porque llevan dos sub-columnas.
    const anchos = [USABLE_W * 0.402, USABLE_W * 0.402, USABLE_W * 0.196];
    const blockH = 62;
    const titleH = 16;

    let x = PAGE.margin;
    cols.forEach((col, i) => {
      const colW = anchos[i];
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, titleH).fill();
      doc.strokeColor(COLORS.border).rect(x, y, colW, blockH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(col.title, x + 3, y + 3, { width: colW - 6, align: 'center' });
      // Línea inferior del título, para que la cabecera quede en su recuadro.
      doc
        .moveTo(x, y + titleH)
        .lineTo(x + colW, y + titleH)
        .stroke(COLORS.border);

      if (col.data && col.labels) {
        const factoresW = colW * 0.42;
        // Separador entre los factores y la celda de promedio.
        doc
          .moveTo(x + factoresW, y + titleH)
          .lineTo(x + factoresW, y + blockH)
          .stroke(COLORS.border);

        const rows: [string, string][] = [
          [col.labels[0], col.data.f1],
          [col.labels[1], col.data.f2],
          [col.labels[2], col.data.f3],
        ];
        // Cada factor va en su propia celda, como en la ficha en papel: una
        // sub-columna estrecha para el rótulo (F1, F2, F3) y otra para el valor.
        const bodyH = blockH - titleH;
        const factorRowH = bodyH / rows.length;
        const labelW = 20;
        rows.forEach(([label, val], rowIdx) => {
          const ry = y + titleH + rowIdx * factorRowH;
          if (rowIdx > 0) {
            doc.moveTo(x, ry).lineTo(x + factoresW, ry).stroke(COLORS.border);
          }
          doc
            .moveTo(x + labelW, ry)
            .lineTo(x + labelW, ry + factorRowH)
            .stroke(COLORS.border);
          const textY = ry + (factorRowH - 7) / 2;
          doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
          doc.text(label, x + 3, textY, { width: labelW - 6, align: 'center', lineBreak: false });
          doc.font('Helvetica').fontSize(6.5);
          doc.text(val || '—', x + labelW + 3, textY, {
            width: factoresW - labelW - 6,
            align: 'center',
            lineBreak: false,
          });
        });

        // Promedio del trío: rótulo arriba y valor debajo, centrados.
        const promX = x + factoresW;
        const promW = colW - factoresW;
        doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
        doc.text(col.promedioLabel ?? 'Promedio', promX + 3, y + titleH + 8, {
          width: promW - 6,
          align: 'center',
          lineBreak: false,
        });
        doc.font('Helvetica').fontSize(9);
        doc.text(col.data.promedio || '—', promX + 3, y + titleH + 24, {
          width: promW - 6,
          align: 'center',
          lineBreak: false,
        });
      } else {
        doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(12);
        doc.text(col.promedio ?? '—', x + 4, y + titleH + 16, { width: colW - 8, align: 'center' });
      }
      x += colW;
    });
    return y + blockH;
  }

  private _drawTareasQuimico(
    doc: PDFKit.PDFDocument,
    y: number,
    tareas: TareaQuimicoPdf[],
    opciones?: { descripcionLabel?: string; mostrarFuente?: boolean },
  ): number {
    const mostrarFuente = opciones?.mostrarFuente ?? false;
    const headers = [
      'N°',
      'HORA',
      opciones?.descripcionLabel ?? 'DESCRIPCIÓN DE TAREAS DEL PUESTO MONITOREADO',
      'MAYOR GENERACIÓN',
      'ZONA / UBICACIÓN',
      ...(mostrarFuente ? ['FUENTES'] : []),
    ];
    const widths = mostrarFuente
      ? [20, 46, USABLE_W - 20 - 46 - 70 - 70 - 70, 70, 70, 70]
      : [22, 52, USABLE_W - 22 - 52 - 88 - 88, 88, 88];
    const headerH = 22;
    const filas = 4;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    const rows = filasVisibles(
      tareas,
      {
        numero: 1,
        hora: '',
        descripcion: '',
        mayorGeneracion: '',
        esMayorGeneracion: false,
        ubicacion: '',
        fuente: '',
      },
      filas,
    );

    const celdaVacia = (v?: string) => {
      const t = (v ?? '').trim();
      if (!t || t === '—' || t === '------') return '---';
      return t;
    };

    for (const row of rows) {
      if (y + TAREA_ROW_H > PAGE1_CONTENT_BOTTOM) break;
      const horaCelda = horaTextoAmPm(celdaVacia(row.hora));
      const descCelda = celdaVacia(row.descripcion);
      const ubCelda = celdaVacia(row.ubicacion);
      const fuenteCelda = celdaVacia(row.fuente);
      // Una fila con datos que no se marcó como mayor generación se rotula "X";
      // las filas de relleno totalmente vacías se quedan en blanco ("---").
      const filaConDatos = [horaCelda, descCelda, ubCelda, fuenteCelda].some(
        (c) => c !== '---',
      );
      const mayorCelda = row.esMayorGeneracion
        ? ''
        : filaConDatos
          ? 'X'
          : celdaVacia(row.mayorGeneracion);
      const cells = [
        String(row.numero),
        horaCelda,
        descCelda,
        mayorCelda,
        ubCelda,
        ...(mostrarFuente ? [fuenteCelda] : []),
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, TAREA_ROW_H).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(6.5);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + TAREA_ROW_H).stroke(COLORS.border);
        const cellW = widths[i] - 4;
        if (i === 3 && row.esMayorGeneracion) {
          // El check se centra con el alto real de su línea para que no se
          // salga de la fila.
          doc.font('ZapfDingbats').fontSize(8);
          const checkY = y + (TAREA_ROW_H - doc.currentLineHeight()) / 2;
          doc.text('3', x + 2, checkY, {
            width: cellW,
            align: 'center',
            lineBreak: false,
          });
          doc.font('Helvetica').fontSize(6.5);
        } else {
          // La hora es un rango largo ("02:32am - 03:22pm"): se reduce la fuente
          // lo necesario para que entre en una sola línea dentro de la celda.
          let size = 6.5;
          if (i === 1) {
            while (size > 4.5 && doc.fontSize(size).widthOfString(c) > cellW) {
              size -= 0.25;
            }
          }
          doc.fontSize(size);
          const textY = y + (TAREA_ROW_H - doc.currentLineHeight()) / 2;
          doc.text(c, x + 2, textY, {
            width: cellW,
            align: i === 0 || i === 3 ? 'center' : 'left',
            lineBreak: false,
          });
          doc.fontSize(6.5);
        }
        x += widths[i];
      });
      y += TAREA_ROW_H;
    }
    return y;
  }

  /**
   * Tabla de tareas del puesto monitoreado: cuatro filas fijas, igual que el
   * formato en papel (N° / HORA / DESCRIPCIÓN / ZONA - UBICACIÓN).
   */
  private _drawTareasHumosMetalicos(
    doc: PDFKit.PDFDocument,
    y: number,
    tareas: TareaHumosMetalicosPdf[],
  ): number {
    const headers = ['N°', 'HORA', 'DESCRIPCIÓN DE TAREAS DEL PUESTO MONITOREADO', 'ZONA / UBICACIÓN'];
    const widths = [22, 76, USABLE_W - 22 - 76 - 118, 118];
    const headerH = 20;
    const filas = 4;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      const tituloH = doc.heightOfString(h, { width: widths[i] - 4 });
      doc.text(h, x + 2, y + Math.max(1, (headerH - tituloH) / 2), {
        width: widths[i] - 4,
        align: 'center',
      });
      x += widths[i];
    });
    y += headerH;

    const rows = filasVisibles(
      tareas,
      { numero: 1, hora: '', descripcion: '', ubicacion: '' },
      filas,
    );

    for (const row of rows) {
      const cells = [
        String(row.numero),
        row.hora || '',
        row.descripcion || '',
        row.ubicacion || '',
      ];
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, TAREA_ROW_H).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(6.5);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + TAREA_ROW_H).stroke(COLORS.border);
        const cellW = widths[i] - 4;
        // La hora es un rango largo ("07:00 - 13:00"): se reduce el cuerpo lo
        // necesario para que entre en una sola línea dentro de la celda.
        let size = 6.5;
        if (i === 1) {
          while (size > 4.5 && doc.fontSize(size).widthOfString(c) > cellW) size -= 0.25;
        }
        doc.fontSize(size);
        const textY = y + (TAREA_ROW_H - doc.currentLineHeight()) / 2;
        doc.text(c, x + 2, textY, {
          width: cellW,
          align: i === 0 || i === 1 ? 'center' : 'left',
          lineBreak: false,
          ellipsis: true,
        });
        doc.fontSize(6.5);
        x += widths[i];
      });
      y += TAREA_ROW_H;
    }
    return y;
  }

  private _drawFirmasHumosMetalicos(
    doc: PDFKit.PDFDocument,
    y: number,
    d: HumosMetalicosFichaPdfData,
    maxBottom: number,
  ): number {
    return this._drawFirmasTres(doc, y, d, maxBottom);
  }

  /** Dibuja el bloque "Descripción del equipo de protección" del catálogo EPP dinámico. */
  private _drawEppCatalogo(doc: PDFKit.PDFDocument, y: number, items: EppCatalogoItemPdf[] | undefined): number {
    if (!items?.length) return y;
    for (const item of items) {
      y = this._drawRow1(doc, y, item.titulo.toUpperCase(), item.label || 'NO APLICA', 22, 30);
    }
    return y;
  }

  /**
   * Protección respiratoria en formato de tabla horizontal de 4 columnas
   * (Media cara/Full face | Filtro(s)/Cartucho(s) | Mascarilla | Otros),
   * replicando el formato oficial de campo. Cada columna: título + casilla
   * SI/NO + campos de detalle rellenados.
   */
  private _drawProteccionRespiratoria(doc: PDFKit.PDFDocument, y: number, p: ProteccionRespiratoriaPdf): number {
    const tieneTexto = (v?: string) => !!v && v.trim().length > 0 && v.trim() !== '—';
    const val = (v?: string) => (tieneTexto(v) ? v!.trim() : '—');

    type RespCol = {
      titulo: string;
      si: boolean;
      celdas: Array<{ label: string; value: string }>;
    };
    const cols: RespCol[] = [
      {
        titulo: 'CUENTA CON RESPIRADOR MEDIA CARA Y/O FULL FACE',
        si: p.cuentaRespirador,
        celdas: [
          { label: 'MARCA/MODELO / N° SERIE', value: val(p.marcaModeloSerie) },
          { label: 'FRECUENCIA DE CAMBIO', value: val(p.frecuenciaCambio) },
        ],
      },
      {
        titulo: 'FILTRO(S) O CARTUCHO(S)',
        si: p.cuentaFiltro,
        celdas: [
          { label: 'TIPO', value: val(p.filtroTipo) },
          { label: 'CÓDIGO', value: val(p.filtroCodigo) },
          { label: 'FRECUENCIA DE CAMBIO', value: val(p.filtroFrecuencia) },
        ],
      },
      {
        titulo: 'CUENTA Y USA MASCARILLA',
        si: p.cuentaMascarilla,
        celdas: [
          { label: 'MODELO', value: val(p.mascarillaModelo) },
          { label: 'MARCA/MODELO / N° SERIE', value: val(p.mascarillaMarcaSerie) },
          { label: 'FRECUENCIA DE CAMBIO', value: val(p.mascarillaFrecuencia) },
        ],
      },
      {
        titulo: 'OTROS',
        si: Boolean(p.cuentaOtros),
        celdas: [
          { label: 'ESPECIFIQUE', value: val(p.otrosEspecifique) },
          { label: 'MARCA/MODELO / N° SERIE', value: val(p.otrosMarcaSerie) },
          { label: 'FRECUENCIA DE CAMBIO', value: val(p.otrosFrecuencia) },
        ],
      },
    ];

    y = this._drawBanner2(doc, y, '', 'DESCRIPCIÓN DE PROTECCIÓN RESPIRATORIA');

    // Alto de cada celda de detalle según el nº de renglones de su valor (los
    // ítems media cara/full face y cartucho/filtro pueden traer 2 líneas).
    const lineas = (v: string) => Math.max(1, v.split('\n').length);
    const colW = USABLE_W / 4;
    const headerH = 30;
    const siNoH = 15;
    const filaBaseH = 24;
    const lineaH = 11;
    const alturaCol = (c: (typeof cols)[number]) =>
      c.celdas.reduce((acc, celda) => acc + filaBaseH + (lineas(celda.value) - 1) * lineaH, 0);
    const detalleAreaH = Math.max(...cols.map(alturaCol));
    const tablaH = headerH + siNoH + detalleAreaH;

    cols.forEach((col, i) => {
      const x = PAGE.margin + i * colW;
      // Marco exterior de la columna.
      doc.strokeColor(COLORS.border).rect(x, y, colW, tablaH).stroke();

      // Encabezado (título de la categoría).
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, headerH).fill();
      doc.strokeColor(COLORS.border).rect(x, y, colW, headerH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
      doc.text(col.titulo, x + 3, y + 4, {
        width: colW - 6,
        height: headerH - 6,
        align: 'center',
        ellipsis: true,
      });

      // Casilla SI / NO.
      const siY = y + headerH;
      doc.strokeColor(COLORS.border).rect(x, siY, colW, siNoH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7.5);
      doc.text(col.si ? '[X] SI      [  ] NO' : '[  ] SI      [X] NO', x + 3, siY + 4, {
        width: colW - 6,
        align: 'center',
        lineBreak: false,
      });

      // Celdas de detalle: cada una a la altura de su contenido; la última se
      // estira para que todas las columnas terminen a la misma altura.
      const bottom = siY + siNoH + detalleAreaH;
      let cy = siY + siNoH;
      col.celdas.forEach((celda, idx) => {
        const natural = filaBaseH + (lineas(celda.value) - 1) * lineaH;
        const esUltima = idx === col.celdas.length - 1;
        const celdaH = esUltima ? bottom - cy : natural;
        this._respDetalleCelda(doc, x, cy, colW, celdaH, celda.label, celda.value);
        cy += celdaH;
      });
    });

    return y + tablaH;
  }

  /** Celda "label (franja gris) + valor" para la tabla de protección respiratoria. */
  private _respDetalleCelda(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
  ): void {
    const labelH = 11;
    doc.fillColor(COLORS.headerBg).rect(x, y, w, labelH).fill();
    doc.strokeColor(COLORS.border).rect(x, y, w, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text(label, x + 3, y + 2.5, { width: w - 6, height: labelH - 3, ellipsis: true, lineBreak: false });
    doc.font('Helvetica').fontSize(7);
    doc.text(value || '—', x + 3, y + labelH + 1.5, {
      width: w - 6,
      height: Math.max(9, h - labelH - 3),
      lineGap: 1,
      ellipsis: true,
    });
  }

  private _drawFirmasTres(
    doc: PDFKit.PDFDocument,
    y: number,
    d: FirmasTresPdfData,
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    const blockH = Math.min(95, Math.max(72, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const soma = d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');

    const bloques = [
      {
        titulo: 'COLABORADOR',
        nombre: trabajador?.nombre ?? d.nombreColaborador,
        url: trabajador?.firmaImagenUrl,
      },
      {
        titulo: 'MONITORISTA',
        nombre: monitorista?.nombre ?? d.monitorista,
        url: monitorista?.firmaImagenUrl,
      },
      {
        titulo: 'JEFE SSOMAC / SUPERVISOR',
        nombre: soma?.nombre,
        url: soma?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center', lineBreak: false });

      const firmaH = Math.max(28, blockH - 46);
      const imgY = y + 16;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: firmaH, fit: [colW - 12, firmaH] });
          } catch {
            doc.moveTo(x + 6, imgY + firmaH).lineTo(x + colW - 6, imgY + firmaH).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + firmaH).lineTo(x + colW - 6, imgY + firmaH).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + firmaH).lineTo(x + colW - 6, imgY + firmaH).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 20, {
        width: colW - 8,
        lineBreak: false,
      });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 10, {
        width: colW - 8,
        height: 9,
        ellipsis: true,
        lineBreak: false,
      });
    });

    return y + blockH;
  }

  private _drawFirmasQuimico(
    doc: PDFKit.PDFDocument,
    y: number,
    d: AgentesQuimicosFichaPdfData,
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    const blockH = Math.min(95, Math.max(72, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    // Acepta 'soma' (flujo antiguo) o 'cliente' (panel de firmas unificado actual).
    const soma = d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');

    const bloques = [
      {
        titulo: 'COLABORADOR',
        nombre: trabajador?.nombre ?? d.nombreColaborador,
        url: trabajador?.firmaImagenUrl,
      },
      {
        titulo: 'MONITORISTA',
        nombre: monitorista?.nombre ?? d.monitorista,
        url: monitorista?.firmaImagenUrl,
      },
      {
        titulo: 'JEFE SSOMAC / SUPERVISOR',
        nombre: soma?.nombre,
        url: soma?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center', lineBreak: false });

      // La línea de firma se ancla justo encima de "Apellidos y nombres:" para
      // que nunca se le monte encima cuando el bloque se comprime.
      const imgY = y + 18;
      const labelY = y + blockH - 22;
      const lineY = labelY - 3;
      const imgH = Math.max(12, lineY - 2 - imgY);
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { fit: [colW - 12, imgH], align: 'center' });
          } catch {
            doc.moveTo(x + 6, lineY).lineTo(x + colW - 6, lineY).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, lineY).lineTo(x + colW - 6, lineY).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, lineY).lineTo(x + colW - 6, lineY).stroke(COLORS.border);
      }

      doc.fillColor(COLORS.text).font('Helvetica').fontSize(6);
      doc.text('Apellidos y nombres:', x + 4, labelY, {
        width: colW - 8,
        lineBreak: false,
      });
      doc.text(b.nombre ?? '—', x + 4, labelY + 10, {
        width: colW - 8,
        height: 9,
        ellipsis: true,
        lineBreak: false,
      });
    });

    return y + blockH;
  }

  private _drawHeader(
    doc: PDFKit.PDFDocument,
    y: number,
    codigo: string,
    version: string,
    fecha: string,
    logoPath?: string,
    titulo = 'FICHA DE CAMPO',
    titleFsMax = 16,
    codigoEvaluacion?: string,
  ): number {
    const logoSize = 60;
    const metaW = 160;
    const filaH = 18;
    const filas: Array<{ label: string; value: string }> = [
      { label: 'CÓDIGO', value: codigo },
      { label: 'VERSIÓN', value: version },
      { label: 'FECHA', value: this._fmtDate(fecha) },
    ];
    if (codigoEvaluacion !== undefined) {
      filas.push({ label: 'COD. EVAL.', value: codigoEvaluacion || '—' });
    }
    const metaH = filaH * filas.length;
    const headerH = Math.max(logoSize, metaH);
    const resolvedLogo = logoPath ?? this._globalGroupLogoPath() ?? this._sigmaLogoPath();
    if (resolvedLogo) {
      try {
        doc.image(resolvedLogo, PAGE.margin, y, { width: logoSize, height: logoSize, fit: [logoSize, logoSize] });
      } catch {
        /* sin logo */
      }
    }

    const tituloW = USABLE_W - logoSize - metaW - 24;
    doc.fillColor(COLORS.navy).font('Helvetica-Bold');
    let tituloFs = titleFsMax;
    while (tituloFs > 9 && doc.fontSize(tituloFs).widthOfString(titulo) > tituloW) tituloFs -= 1;
    doc.fontSize(tituloFs);
    doc.text(titulo, PAGE.margin + logoSize + 8, y + headerH / 2 - tituloFs / 2, {
      width: tituloW,
      align: 'center',
      lineBreak: false,
    });

    const metaX = PAGE.w - PAGE.margin - metaW;
    doc.rect(metaX, y, metaW, metaH).stroke(COLORS.border);
    filas.forEach((f, i) => {
      this._metaRow(doc, metaX, y + filaH * i, metaW, f.label, f.value);
    });

    return y + headerH + 6;
  }

  private _metaRow(doc: PDFKit.PDFDocument, x: number, y: number, w: number, label: string, value: string) {
    doc.moveTo(x, y).lineTo(x + w, y).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, x + 4, y + 4, { width: 40 });
    doc.font('Helvetica').fontSize(7);
    doc.text(value, x + 46, y + 4, { width: w - 50 });
  }

  private _drawCodigoEvalRight(doc: PDFKit.PDFDocument, y: number, codigoEvaluacion: string): number {
    const h = 18;
    const boxW = 260;
    const labelW = 118;
    const valueW = boxW - labelW;
    const x = PAGE.margin + USABLE_W - boxW;
    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, labelW, h).stroke();
    doc.strokeColor(COLORS.border).rect(x + labelW, y, valueW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text('CÓDIGO DE EVALUACIÓN:', x + 4, y + 5, { width: labelW - 8, align: 'center' });

    // El código de evaluación es lo único que distingue dos fichas de campo del
    // mismo agente dentro de un proyecto, así que se reduce la fuente antes que
    // truncar el correlativo final.
    const valor = codigoEvaluacion?.trim() || '—';
    let fs = 8;
    while (fs > 5.5 && doc.font('Helvetica-Bold').fontSize(fs).widthOfString(valor) > valueW - 8) {
      fs -= 0.5;
    }
    doc.fontSize(fs);
    doc.text(valor, x + labelW + 4, y + (h - fs) / 2 - 0.5, {
      width: valueW - 8,
      align: 'center',
      lineBreak: false,
    });
    return y + h;
  }

  private _drawBanner2(doc: PDFKit.PDFDocument, y: number, left: string, right: string): number {
    const h = 18;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    if (left) {
      const colW = USABLE_W / 2;
      doc.moveTo(PAGE.margin + colW, y).lineTo(PAGE.margin + colW, y + h).stroke(COLORS.border);
      doc.text(left, PAGE.margin + 4, y + 5, { width: colW - 8, align: 'center' });
      doc.text(right, PAGE.margin + colW + 4, y + 5, { width: colW - 8, align: 'center' });
    } else {
      doc.text(right, PAGE.margin + 4, y + 5, { width: USABLE_W - 8, align: 'center' });
    }
    return y + h;
  }

  private _drawRow3(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3: string,
    v3: string,
    maxH = 34,
  ): number {
    const colW = USABLE_W / 3;
    const h = Math.min(
      Math.max(
        this._cellHeight(doc, v1, colW - 8),
        this._cellHeight(doc, v2, colW - 8),
        this._cellHeight(doc, v3, colW - 8),
      ) + 16,
      maxH,
    );
    for (let i = 0; i < 3; i++) {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, h).stroke(COLORS.border);
      const labels = [l1, l2, l3];
      const vals = [v1, v2, v3];
      this._labelValue(doc, x, y, colW, labels[i], vals[i], h);
    }
    return y + h;
  }

  /**
   * Variante horizontal de `_drawRow3` para la ficha de campo de DOSIMETRÍA: en vez de
   * apilar etiqueta sobre valor en tres columnas iguales, dibuja los tres pares en una
   * sola línea (etiqueta con fondo gris + celda de valor a su derecha), como en el
   * formato en papel. Las etiquetas ocupan solo lo que necesita su texto y el ancho
   * restante se reparte entre los valores según `pesos`.
   */
  private _drawRow3Inline(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3: string,
    v3: string,
    h = 18,
    pesos: [number, number, number] = [0.5, 0.3, 0.2],
  ): number {
    const labels = [l1, l2, l3];
    const values = [v1, v2, v3];

    doc.font('Helvetica-Bold').fontSize(7);
    const labelWs = labels.map((l) => doc.widthOfString(l) + 10);
    const libre = USABLE_W - labelWs.reduce((a, b) => a + b, 0);
    const pesoTotal = pesos.reduce((a, b) => a + b, 0);
    const valueWs = pesos.map((p) => (libre * p) / pesoTotal);

    let x = PAGE.margin;
    for (let i = 0; i < 3; i++) {
      const labelW = labelWs[i];
      // La última celda absorbe el redondeo para que la fila cierre exactamente
      // en el borde derecho del área útil.
      const valueW = i === 2 ? PAGE.margin + USABLE_W - (x + labelW) : valueWs[i];

      doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
      doc.strokeColor(COLORS.border).rect(x, y, labelW, h).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
      doc.text(labels[i], x + 5, y + (h - 7) / 2 - 0.5, { width: labelW - 10, lineBreak: false });

      doc.strokeColor(COLORS.border).rect(x + labelW, y, valueW, h).stroke();
      const valor = values[i] || '—';
      doc.font('Helvetica').fontSize(7.5);
      let fs = 7.5;
      while (fs > 5.5 && doc.fontSize(fs).widthOfString(valor) > valueW - 8) fs -= 0.5;
      doc.fontSize(fs);
      doc.text(valor, x + labelW + 4, y + (h - fs) / 2 - 0.5, {
        width: valueW - 8,
        lineBreak: false,
        ellipsis: true,
      });

      x += labelW + valueW;
    }

    return y + h;
  }

  /**
   * Campo horizontal de la ficha de DOSIMETRÍA: etiqueta con fondo gris a la izquierda
   * y valor a la derecha, ambos centrados verticalmente dentro del alto `h` indicado.
   */
  private _drawFieldInline(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    labelW: number,
    label: string,
    value: string,
    labelAlign: 'left' | 'center' = 'left',
  ) {
    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, labelW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    const labelH = doc.heightOfString(label, { width: labelW - 8 });
    doc.text(label, x + 4, y + (h - labelH) / 2, { width: labelW - 8, align: labelAlign });

    const valueW = w - labelW;
    doc.strokeColor(COLORS.border).rect(x + labelW, y, valueW, h).stroke();
    const texto = value || '—';
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(7.5);
    const valueH = doc.heightOfString(texto, { width: valueW - 8 });
    doc.text(texto, x + labelW + 4, y + (h - valueH) / 2, { width: valueW - 8 });
  }

  /**
   * Bloque de datos generales de las fichas de vibración en formato horizontal
   * (etiqueta gris centrada a la izquierda, valor a la derecha), tal como el formato
   * en papel: una fila EMPRESA / SEDE / FECHA y debajo cuatro filas de colaborador,
   * cuya celda derecha puede abarcar varias filas (HORARIO DE TRABAJO).
   *
   * `gap` es la separación entre ambas partes: mano-brazo las lleva separadas 12px y
   * cuerpo entero unidas, según cada formato en papel.
   */
  private _drawDatosGeneralesVibracion(
    doc: PDFKit.PDFDocument,
    y: number,
    d: {
      empresa: string;
      sede: string;
      fechaCampo: string;
      puestoTrabajo: string;
      dni: string;
      nombreColaborador: string;
      jornadaLaboral: string;
      area: string;
      horarioTrabajo: string;
      zonaLabora: string;
    },
    gap: number,
  ): number {
    y = this._drawRow3Inline(
      doc,
      y,
      'EMPRESA',
      d.empresa,
      'SEDE',
      d.sede,
      'FECHA',
      this._fmtDate(d.fechaCampo),
      18,
      [0.42, 0.3, 0.28],
    );
    y += gap;

    const leftW = Math.round(USABLE_W * 0.795);
    const labelW1 = 118;
    const rightW = USABLE_W - leftW;
    const labelW2 = 52;
    const xRight = PAGE.margin + leftW;

    // La celda de HORARIO DE TRABAJO abarca las filas de ÁREA y ZONA (span = 2).
    const filas: Array<{
      label: string;
      valor: string;
      derecha?: { label: string; valor: string; span?: number };
    }> = [
      { label: 'PUESTO DE TRABAJO', valor: d.puestoTrabajo, derecha: { label: 'D.N.I.', valor: d.dni } },
      {
        label: 'APELLIDOS Y NOMBRES DEL COLABORADOR',
        valor: d.nombreColaborador,
        derecha: { label: 'JORNADA LABORAL', valor: d.jornadaLaboral },
      },
      {
        label: 'ÁREA A LA QUE PERTENECE',
        valor: d.area,
        derecha: { label: 'HORARIO DE TRABAJO', valor: d.horarioTrabajo, span: 2 },
      },
      { label: 'ZONA DONDE LABORA', valor: d.zonaLabora },
    ];

    // Alto de cada fila: lo que pida su celda izquierda, y para las celdas derechas
    // con span, la parte proporcional de lo que pidan.
    const altos = filas.map((f) => this._altoFieldInline(doc, leftW, labelW1, f.label, f.valor));
    filas.forEach((f, i) => {
      if (!f.derecha) return;
      const span = f.derecha.span ?? 1;
      const necesita = this._altoFieldInline(doc, rightW, labelW2, f.derecha.label, f.derecha.valor);
      const disponible = altos.slice(i, i + span).reduce((a, b) => a + b, 0);
      if (necesita > disponible) {
        const extra = (necesita - disponible) / span;
        for (let k = i; k < Math.min(i + span, altos.length); k++) altos[k] += extra;
      }
    });

    let yy = y;
    const cubiertas = new Set<number>();
    filas.forEach((f, i) => {
      const h = altos[i];
      this._drawFieldInline(doc, PAGE.margin, yy, leftW, h, labelW1, f.label, f.valor, 'center');
      if (f.derecha && !cubiertas.has(i)) {
        const span = f.derecha.span ?? 1;
        const hDer = altos.slice(i, i + span).reduce((a, b) => a + b, 0);
        this._drawFieldInline(
          doc,
          xRight,
          yy,
          rightW,
          hDer,
          labelW2,
          f.derecha.label,
          f.derecha.valor,
          'center',
        );
        for (let k = i; k < i + span; k++) cubiertas.add(k);
      } else if (!f.derecha && !cubiertas.has(i)) {
        // Sin celda derecha propia ni cubierta por un span: se cierra el borde.
        doc.strokeColor(COLORS.border).rect(xRight, yy, rightW, h).stroke();
      }
      yy += h;
    });

    return yy;
  }

  /** Alto que necesita un campo horizontal (`_drawFieldInline`) para su contenido. */
  private _altoFieldInline(
    doc: PDFKit.PDFDocument,
    w: number,
    labelW: number,
    label: string,
    value: string,
    minH = 18,
  ): number {
    doc.font('Helvetica-Bold').fontSize(6.5);
    const labelH = doc.heightOfString(label, { width: labelW - 8 });
    doc.font('Helvetica').fontSize(7.5);
    const valueH = doc.heightOfString(value || '—', { width: w - labelW - 8 });
    return Math.max(labelH + 8, valueH + 8, minH);
  }

  /**
   * Fila de dos campos horizontales (etiqueta izquierda / valor derecha) con anchos de
   * columna y de etiqueta propios. Variante horizontal de `_drawRow2Custom` usada solo
   * en la ficha de campo de DOSIMETRÍA.
   */
  private _drawRow2Inline(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    w1: number,
    labelW1: number,
    l2: string,
    v2: string,
    labelW2: number,
  ): number {
    const w2 = USABLE_W - w1;
    const h = Math.max(
      this._altoFieldInline(doc, w1, labelW1, l1, v1),
      this._altoFieldInline(doc, w2, labelW2, l2, v2),
    );
    this._drawFieldInline(doc, PAGE.margin, y, w1, h, labelW1, l1, v1);
    this._drawFieldInline(doc, PAGE.margin + w1, y, w2, h, labelW2, l2, v2);
    return y + h;
  }

  /**
   * Variante horizontal de `_drawRow2MergedLeftStackedRight` para la ficha de
   * DOSIMETRÍA: a la izquierda dos campos (HORAS DE EXPOSICIÓN, TIEMPO DE EVALUACIÓN)
   * con etiqueta a la izquierda y valor a la derecha, y a la derecha dos campos
   * apilados (HORA DE INICIO / HORA DE FINALIZACIÓN) que comparten el alto total.
   */
  private _drawRow2MergedLeftStackedRightInline(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3Top: string,
    v3Top: string,
    l3Bottom: string,
    v3Bottom: string,
  ): number {
    const rightColW = Math.round(USABLE_W * 0.32);
    const leftColW = USABLE_W - rightColW;
    const leftCellW = leftColW / 2;
    const labelLeftW = 78;
    const labelRightW = 84;
    const xRight = PAGE.margin + leftColW;

    const hDerecha =
      this._altoFieldInline(doc, rightColW, labelRightW, l3Top, v3Top) +
      this._altoFieldInline(doc, rightColW, labelRightW, l3Bottom, v3Bottom);
    const hIzquierda = Math.max(
      this._altoFieldInline(doc, leftCellW, labelLeftW, l1, v1),
      this._altoFieldInline(doc, leftCellW, labelLeftW, l2, v2),
    );
    const totalH = Math.max(hDerecha, hIzquierda);
    const hFila = totalH / 2;

    this._drawFieldInline(doc, PAGE.margin, y, leftCellW, totalH, labelLeftW, l1, v1);
    this._drawFieldInline(doc, PAGE.margin + leftCellW, y, leftCellW, totalH, labelLeftW, l2, v2);
    this._drawFieldInline(doc, xRight, y, rightColW, hFila, labelRightW, l3Top, v3Top);
    this._drawFieldInline(doc, xRight, y + hFila, rightColW, hFila, labelRightW, l3Bottom, v3Bottom);

    return y + totalH;
  }

  /** Fila de equipo (MARCA / MODELO + N° DE SERIE) en formato horizontal (dosimetría). */
  private _drawEquipoRowInline(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
  ): number {
    return this._drawRow2Inline(
      doc,
      y,
      label,
      marcaModelo ?? '—',
      Math.round(USABLE_W * 0.68),
      118,
      'N° DE SERIE',
      serie ?? '—',
      60,
    );
  }

  private _drawRow1(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    value: string,
    minH = 28,
    maxH = 34,
    labelCentrado = false,
  ): number {
    const h = Math.min(Math.max(this._cellHeight(doc, value, USABLE_W - 8) + 16, minH), maxH);
    doc.rect(PAGE.margin, y, USABLE_W, h).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin, y, USABLE_W, label, value, h, labelCentrado);
    return y + h;
  }

  /**
   * Fila de un solo campo con alto fijo (`h`) y valor centrado verticalmente:
   * se usa cuando el contenedor se estira para llenar un espacio disponible
   * (p. ej. "INFORMACIÓN ADICIONAL" en la ficha de dosimetría) y el texto no
   * debe quedar pegado arriba dejando un vacío debajo.
   */
  private _drawRow1Centrado(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    value: string,
    h: number,
  ): number {
    const labelH = 14;
    doc.rect(PAGE.margin, y, USABLE_W, h).stroke(COLORS.border);
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, labelH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, PAGE.margin + 3, y + 3, { width: USABLE_W - 6, height: labelH - 4, align: 'center', ellipsis: true });

    const text = value || '—';
    doc.font('Helvetica').fontSize(7.5);
    doc.text(text, PAGE.margin + 3, y + labelH + 3, { width: USABLE_W - 6 });

    return y + h;
  }

  /** Fila con 2 campos en un mismo contenedor, con anchos de columna personalizados (no 50/50). */
  private _drawRow2Custom(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    w1: number,
    l2: string,
    v2: string,
    w2: number,
    minH = 28,
  ): number {
    const h = Math.max(
      this._cellHeight(doc, v1, w1 - 8) + 16,
      this._cellHeight(doc, v2, w2 - 8) + 16,
      minH,
    );
    doc.rect(PAGE.margin, y, w1, h).stroke(COLORS.border);
    doc.rect(PAGE.margin + w1, y, w2, h).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin, y, w1, l1, v1, h);
    this._labelValue(doc, PAGE.margin + w1, y, w2, l2, v2, h);
    return y + h;
  }

  private _drawRow2(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    minH = 28,
    maxH?: number,
  ): number {
    const colW = USABLE_W / 2;
    const contentH = Math.max(
      this._cellHeight(doc, v1, colW - 8) + 16,
      this._cellHeight(doc, v2, colW - 8) + 16,
      minH,
    );
    const h = maxH != null ? Math.min(contentH, maxH) : contentH;
    doc.rect(PAGE.margin, y, colW, h).stroke(COLORS.border);
    doc.rect(PAGE.margin + colW, y, colW, h).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin, y, colW, l1, v1, h);
    this._labelValue(doc, PAGE.margin + colW, y, colW, l2, v2, h);
    return y + h;
  }

  /**
   * Fila de campo tipo "formulario en papel": etiqueta en un contenedor fijo a la
   * IZQUIERDA (fondo gris) y valor en un contenedor a la DERECHA, ambos con su propio
   * borde, dentro de una misma línea. Devuelve el alto usado (según el contenido).
   */
  private _drawFieldRowLR(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    labelW: number,
    label: string,
    value: string,
    minH = 18,
  ): number {
    doc.fontSize(6.5);
    const labelH = doc.heightOfString(label, { width: labelW - 8 });
    const valueH = this._cellHeight(doc, value, w - labelW - 8);
    const h = Math.max(labelH + 8, valueH + 8, minH);

    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, labelW, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, x + 4, y + 4, { width: labelW - 8 });

    doc.strokeColor(COLORS.border).rect(x + labelW, y, w - labelW, h).stroke();
    doc.font('Helvetica').fontSize(7.5);
    doc.text(value || '—', x + labelW + 4, y + 4, { width: w - labelW - 8 });

    return h;
  }

  /**
   * Fila compuesta: columna izquierda con 2 campos apilados en formato "etiqueta
   * izquierda / valor derecha" (cada uno con su propio contenedor), columna derecha
   * con 1 solo campo cuya celda abarca el alto total de ambos campos de la izquierda
   * (celda combinada verticalmente, etiqueta arriba / valor abajo).
   */
  private _drawRow2StackedRight(
    doc: PDFKit.PDFDocument,
    y: number,
    lTop: string,
    vTop: string,
    lBottom: string,
    vBottom: string,
    lRight: string,
    vRight: string,
    minH = 18,
  ): number {
    const leftColW = Math.round(USABLE_W * 0.66);
    const rightColW = USABLE_W - leftColW;
    const labelW = 150;

    const hTop = this._drawFieldRowLR(doc, PAGE.margin, y, leftColW, labelW, lTop, vTop, minH);
    const hBottom = this._drawFieldRowLR(doc, PAGE.margin, y + hTop, leftColW, labelW, lBottom, vBottom, minH);
    const totalH = hTop + hBottom;

    this._drawMergedRightCell(doc, PAGE.margin + leftColW, y, rightColW, totalH, lRight, vRight);

    return y + totalH;
  }

  /**
   * Celda de la columna derecha (p. ej. REGISTRO / D.N.I., HORARIO DE TRABAJO): etiqueta
   * a la IZQUIERDA (fondo gris, ancho fijo) y valor a la DERECHA, ambos centrados
   * verticalmente dentro del alto total de la celda combinada (formato horizontal).
   */
  private _drawMergedRightCell(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
  ): void {
    const labelW = Math.min(58, w * 0.42);
    const labelFontSize = 6.5;

    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, h).fill();
    doc.strokeColor(COLORS.border).rect(x, y, w, h).stroke();
    doc.moveTo(x + labelW, y).lineTo(x + labelW, y + h).stroke(COLORS.border);

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(labelFontSize);
    const labelH = doc.heightOfString(label, { width: labelW - 6, align: 'center' });
    doc.text(label, x + 3, y + (h - labelH) / 2, { width: labelW - 6, align: 'center' });

    const valorPlano = (value || '—').replace(/\s+[/\-–—]\s+/g, ' – ');
    const valueFontSize = 10;
    doc.font('Helvetica').fontSize(valueFontSize);
    const valueH = doc.heightOfString(valorPlano, { width: w - labelW - 8, align: 'center' });
    doc.text(valorPlano, x + labelW + 4, y + (h - valueH) / 2, {
      width: w - labelW - 8,
      align: 'center',
    });
  }

  /**
   * Fila compuesta (contenedor único): columna izquierda con 2 celdas independientes
   * (etiqueta arriba / valor abajo, cada una abarcando todo el alto del contenedor —
   * p. ej. HORAS DE EXPOSICIÓN, TIEMPO DE EVALUACIÓN); columna derecha con 2 campos
   * apilados en formato "etiqueta izquierda / valor derecha" (p. ej. HORA DE INICIO,
   * HORA DE FINALIZACIÓN), cuyo alto total define el alto de todo el contenedor.
   */
  private _drawRow2MergedLeftStackedRight(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3Top: string,
    v3Top: string,
    l3Bottom: string,
    v3Bottom: string,
    minH = 18,
  ): number {
    const rightColW = Math.round(USABLE_W * 0.3);
    const leftColW = USABLE_W - rightColW;
    const leftCellW = leftColW / 2;
    const labelW = 95;
    const xRight = PAGE.margin + leftColW;

    const hTop = this._drawFieldRowLR(doc, xRight, y, rightColW, labelW, l3Top, v3Top, minH);
    const hBottom = this._drawFieldRowLR(doc, xRight, y + hTop, rightColW, labelW, l3Bottom, v3Bottom, minH);
    const totalH = hTop + hBottom;

    doc.rect(PAGE.margin, y, leftCellW, totalH).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin, y, leftCellW, l1, v1, totalH);
    doc.rect(PAGE.margin + leftCellW, y, leftCellW, totalH).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin + leftCellW, y, leftCellW, l2, v2, totalH);

    return y + totalH;
  }

  private _labelValue(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    label: string,
    value: string,
    cellH = 28,
    labelCentrado = false,
  ) {
    const labelH = 14;
    const valueH = Math.max(10, cellH - labelH - 2);
    doc.fillColor(COLORS.headerBg).rect(x, y, w, labelH).fill();
    doc.strokeColor(COLORS.border).rect(x, y, w, cellH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, x + 3, y + 3, {
      width: w - 6,
      height: labelH - 4,
      ellipsis: true,
      align: labelCentrado ? 'center' : 'left',
    });
    doc.font('Helvetica').fontSize(7.5);
    doc.text(value || '—', x + 3, y + labelH + 1, {
      width: w - 6,
      height: Math.max(valueH, cellH - labelH - 2),
      lineBreak: true,
    });
  }

  /** Texto recortado sin salto de página automático (ficha biológicos, 1 hoja). */
  private _labelValueClip(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    label: string,
    value: string,
    cellH = 28,
  ) {
    const labelH = 14;
    const valueH = Math.max(10, cellH - labelH - 2);
    doc.fillColor(COLORS.headerBg).rect(x, y, w, labelH).fill();
    doc.strokeColor(COLORS.border).rect(x, y, w, cellH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, x + 3, y + 3, {
      width: w - 6,
      height: labelH - 4,
      ellipsis: true,
      lineBreak: false,
    });
    doc.font('Helvetica').fontSize(7);
    doc.text(value || '—', x + 3, y + labelH + 1, {
      width: w - 6,
      height: valueH,
      ellipsis: true,
      lineBreak: false,
    });
  }

  private _drawEquipoRow(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
  ): number {
    return this._drawRow2(
      doc,
      y,
      label,
      marcaModelo ?? '—',
      'N° DE SERIE',
      serie ?? '—',
    );
  }

  private _drawEquipoRowLR(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
  ): number {
    return this._drawRow2LR(doc, y, label, marcaModelo ?? '—', 'N° DE SERIE', serie ?? '—');
  }

  private _drawRow2LR(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    minH = 22,
  ): number {
    const colW = USABLE_W / 2;
    const label1W = 130;
    const label2W = 80;
    const h1 = this._drawFieldRowLR(doc, PAGE.margin, y, colW, label1W, l1, v1, minH);
    const h2 = this._drawFieldRowLR(doc, PAGE.margin + colW, y, colW, label2W, l2, v2, minH);
    return y + Math.max(h1, h2);
  }

  private _drawEquipoRowClip(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
    cellH = 28,
  ): number {
    return this._drawRow2Clip(
      doc,
      y,
      label,
      marcaModelo ?? '—',
      'N° DE SERIE',
      serie ?? '—',
      cellH,
    );
  }

  private _drawTareasTable(doc: PDFKit.PDFDocument, y: number, tareas: TareaMonitoreoPdf[]): number {
    const headers = ['N°', 'HORA', 'DESCRIPCIÓN DE TAREAS DEL PUESTO\nMONITOREADO', 'UBICACIÓN', 'FUENTES DE\nRUIDO'];
    const widths = [22, 58, USABLE_W - 22 - 58 - 95 - 95, 95, 95];
    const headerH = 22;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 2, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    const rows = filasVisibles(
      tareas,
      { numero: 1, hora: '', descripcion: '', ubicacion: '', fuente: '' },
      TAREAS_FILAS,
    );

    doc.font('Helvetica').fontSize(7);
    for (const row of rows) {
      const cells = [
        String(row.numero),
        row.hora || '',
        row.descripcion || '',
        row.ubicacion || '',
        row.fuente || '',
      ];
      const contentH = Math.max(
        ...cells.map((c, i) => doc.heightOfString(c || ' ', { width: widths[i] - 6 })),
      );
      const rowH = Math.max(contentH + 6, TAREA_ROW_H);
      if (y + rowH > PAGE1_CONTENT_BOTTOM) break;
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '', x + 3, y + 3, { width: widths[i] - 6, align: i === 0 ? 'center' : 'left' });
        x += widths[i];
      });
      y += rowH;
    }
    return y;
  }

  private _drawResultadosEvaluacion(doc: PDFKit.PDFDocument, y: number, d: DosimetriaFichaPdfData): number {
    const titleH = 16;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text('RESULTADOS DE EVALUACIÓN', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH;

    const cols: [string, string][] = [
      ['PRE-CALIBRACIÓN', d.precalibracion],
      ['POST-CALIBRACIÓN', d.postcalibracion],
      ['L máx.', d.valorMax],
      ['L mín.', d.valorMin],
      ['L pico', d.valorPico],
      ['DOSIS', d.dosis],
      ['Leq.', d.leq],
      ['TWA (12)', d.twa12 || d.valorTwa],
    ];
    const colW = USABLE_W / cols.length;
    const rowH = 30;

    cols.forEach(([label, val], i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 12).fill();
      doc.strokeColor(COLORS.border).rect(x, y, colW, rowH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(label, x + 2, y + 2, { width: colW - 4, align: 'center' });
      doc.font('Helvetica').fontSize(7);
      doc.text(val || '—', x + 2, y + 14, { width: colW - 4, align: 'center' });
    });
    return y + rowH;
  }

  /** Calcula el alto total que ocupará _drawProteccionAuditiva, sin dibujar nada. */
  private _medirProteccionAuditiva(doc: PDFKit.PDFDocument, p: ProteccionAuditivaPdf): number {
    const widths = [
      USABLE_W * 0.27,
      USABLE_W * 0.21,
      USABLE_W * 0.12,
      USABLE_W * 0.14,
      USABLE_W * 0.1,
      USABLE_W * 0.16,
    ];
    const headerH = 20;

    if (p.cuenta === false) {
      return headerH + 18;
    }

    const orejerasFila = [
      p.orejeras.descripcionUso || '—',
      'OREJERAS',
      p.orejeras.marca || '—',
      p.orejeras.modelo || '—',
      p.orejeras.nrr || '—',
    ];
    const taponesFila = [
      p.tapones.descripcionUso || '—',
      'TAPONES',
      p.tapones.marca || '—',
      p.tapones.modelo || '—',
      p.tapones.nrr || '—',
    ];

    let filas: string[][];
    if (p.items && p.items.length > 0) {
      filas = p.items.map((it) => [
        it.descripcionUso || '—',
        it.protector || '—',
        it.marca || '—',
        it.modelo || '—',
        it.nrr || '—',
      ]);
    } else if (p.tipos === undefined) {
      filas = [orejerasFila, taponesFila];
    } else {
      filas = [];
      if (p.tipos.includes('orejera') || p.tipos.includes('doble_proteccion')) filas.push(orejerasFila);
      if (p.tipos.includes('tapon') || p.tipos.includes('doble_proteccion')) filas.push(taponesFila);
      if (p.tipos.includes('otros') && (p.otrosDetalle ?? '').trim()) {
        filas.push([p.otrosDetalle as string, 'OTROS', '—', '—', '—']);
      }
    }

    if (filas.length === 0 && p.items) {
      return headerH + 18;
    }

    doc.font('Helvetica').fontSize(7);
    const rowsH = filas.reduce((sum, textos) => {
      const textH = textos.reduce(
        (max, v, i) => Math.max(max, doc.heightOfString(v, { width: widths[i] - 4, align: 'center' })),
        0,
      );
      return sum + Math.max(18, textH + 10);
    }, 0);

    return headerH + rowsH;
  }

  private _drawProteccionAuditiva(doc: PDFKit.PDFDocument, y: number, p: ProteccionAuditivaPdf): number {
    const headers = [
      'DESCRIPCIÓN DE USO DEL PROTECTOR\nAUDITIVO (frecuencia de cambio)',
      'PROTECTOR\nAUDITIVO',
      'MARCA',
      'MODELO',
      'NRR',
      'USO\nCONSTANTE',
    ];
    const widths = [
      USABLE_W * 0.27,
      USABLE_W * 0.21,
      USABLE_W * 0.12,
      USABLE_W * 0.14,
      USABLE_W * 0.1,
      USABLE_W * 0.16,
    ];
    const headerH = 20;
    let x = PAGE.margin;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 3, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    // "No cuenta con protección auditiva": una sola fila informativa.
    if (p.cuenta === false) {
      const rowH = 18;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica-Oblique').fontSize(7);
      doc.text('NO CUENTA CON PROTECCIÓN AUDITIVA', PAGE.margin + 2, y + 5, {
        width: USABLE_W - 4,
        align: 'center',
      });
      doc.font('Helvetica');
      return y + rowH;
    }

    const orejerasFila = {
      textos: [
        p.orejeras.descripcionUso || '—',
        'OREJERAS',
        p.orejeras.marca || '—',
        p.orejeras.modelo || '—',
        p.orejeras.nrr || '—',
      ] as [string, string, string, string, string],
      usoConstante: p.orejeras.usoConstante,
    };
    const taponesFila = {
      textos: [
        p.tapones.descripcionUso || '—',
        'TAPONES',
        p.tapones.marca || '—',
        p.tapones.modelo || '—',
        p.tapones.nrr || '—',
      ] as [string, string, string, string, string],
      usoConstante: p.tapones.usoConstante,
    };

    let filas: { textos: [string, string, string, string, string]; usoConstante: boolean }[];
    if (p.items && p.items.length > 0) {
      // Formato nuevo (multi-selección): una fila por protector, con su propio detalle.
      filas = p.items.map((it) => ({
        textos: [
          it.descripcionUso || '—',
          it.protector || '—',
          it.marca || '—',
          it.modelo || '—',
          it.nrr || '—',
        ] as [string, string, string, string, string],
        usoConstante: it.usoConstante,
      }));
    } else if (p.tipos === undefined) {
      // Ficha heredada (sin EPP dinámico): comportamiento original, ambas filas.
      filas = [orejerasFila, taponesFila];
    } else {
      filas = [];
      if (p.tipos.includes('orejera') || p.tipos.includes('doble_proteccion')) {
        filas.push(orejerasFila);
      }
      if (p.tipos.includes('tapon') || p.tipos.includes('doble_proteccion')) {
        filas.push(taponesFila);
      }
      if (p.tipos.includes('otros') && (p.otrosDetalle ?? '').trim()) {
        filas.push({
          textos: [p.otrosDetalle as string, 'OTROS', '—', '—', '—'],
          usoConstante: false,
        });
      }
    }

    // Si se marcó "no cuenta" o no hay protectores, muestra la fila informativa.
    if (filas.length === 0 && p.items) {
      const rowH = 18;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica-Oblique').fontSize(7);
      doc.text('NO CUENTA CON PROTECCIÓN AUDITIVA', PAGE.margin + 2, y + 5, {
        width: USABLE_W - 4,
        align: 'center',
      });
      doc.font('Helvetica');
      return y + rowH;
    }

    for (const fila of filas) {
      doc.font('Helvetica').fontSize(7);
      const textH = fila.textos.reduce(
        (max, v, i) => Math.max(max, doc.heightOfString(v, { width: widths[i] - 4, align: 'center' })),
        0,
      );
      const rowH = Math.max(18, textH + 10);
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      fila.textos.forEach((v, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        const cellH = doc.heightOfString(v, { width: widths[i] - 4, align: 'center' });
        doc.text(v, x + 2, y + (rowH - cellH) / 2, { width: widths[i] - 4, align: 'center' });
        x += widths[i];
      });
      // Columna USO CONSTANTE: se dibuja como check (✓) o equis (✗) vectorial
      // en lugar de texto, porque Helvetica no renderiza glifos Unicode tipo ☑/☐.
      doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
      const cx = x + widths[5] / 2;
      const cy = y + rowH / 2;
      const s = 4.5;
      doc.lineWidth(1.1);
      if (fila.usoConstante) {
        doc
          .moveTo(cx - s, cy)
          .lineTo(cx - s / 4, cy + s * 0.7)
          .lineTo(cx + s, cy - s * 0.8)
          .stroke('#16a34a');
      } else {
        doc
          .moveTo(cx - s, cy - s)
          .lineTo(cx + s, cy + s)
          .moveTo(cx + s, cy - s)
          .lineTo(cx - s, cy + s)
          .stroke('#dc2626');
      }
      doc.lineWidth(1);
      x += widths[5];
      y += rowH;
    }
    return y;
  }

  private _drawFirmasDos(
    doc: PDFKit.PDFDocument,
    y: number,
    d: DosimetriaFichaPdfData,
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    const blockH = Math.min(95, Math.max(72, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    const soma =
      d.firmas.find((f) => f.rol === 'cliente') ?? d.firmas.find((f) => f.rol === 'soma');

    const bloques = [
      { titulo: 'COLABORADOR', nombre: trabajador?.nombre ?? d.nombreColaborador, url: trabajador?.firmaImagenUrl },
      { titulo: 'MONITORISTA', nombre: monitorista?.nombre ?? d.monitorista, url: monitorista?.firmaImagenUrl },
      { titulo: 'JEFE SSOMAC / SUPERVISOR', nombre: soma?.nombre, url: soma?.firmaImagenUrl },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center' });

      const imgY = y + 18;
      if (b.url) {
        const path = this._resolveUploadPath(b.url);
        if (existsSync(path)) {
          try {
            doc.image(path, x + 6, imgY, { width: colW - 12, height: 44, fit: [colW - 12, 44] });
          } catch {
            doc.moveTo(x + 6, imgY + 44).lineTo(x + colW - 6, imgY + 44).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 44).lineTo(x + colW - 6, imgY + 44).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 44).lineTo(x + colW - 6, imgY + 44).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6.5);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 22, { width: colW - 8 });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 12, { width: colW - 8 });
    });

    return y + blockH;
  }

  private _drawPiePagina2(doc: PDFKit.PDFDocument, d: PieFichaPdfData, opciones: { ocultarNota?: boolean } = {}) {
    const lineY = PAGE.h - PAGE.margin - PIE_PAGINA2_H + 4;
    const notaY = lineY + 10;
    const metaY = notaY + 14;

    doc.strokeColor('#CCCCCC').lineWidth(0.5);
    doc.moveTo(PAGE.margin + 24, lineY).lineTo(PAGE.margin + USABLE_W - 24, lineY).stroke();

    if (!opciones.ocultarNota) {
      const nota = d.valoresDesdeArchivo
        ? 'Valores extraídos automáticamente del archivo del equipo.'
        : 'Valores registrados en campo (carga de data del equipo pendiente o manual).';

      doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(7.5);
      doc.text(nota, PAGE.margin, notaY, { width: USABLE_W, align: 'center', lineBreak: false });
    }

    const generadoPor = d.generadoPor?.trim() || 'SIGMA';
    const fechaHora = this._fmtDateTime(d.generadoEn);
    doc.font('Helvetica').fontSize(6);
    doc.text(
      `SIGMA - Plataforma de Gestión Operativa  |  Generado por: ${generadoPor}  |  ${fechaHora}`,
      PAGE.margin,
      metaY,
      { width: USABLE_W, align: 'center', lineBreak: false },
    );
  }

  private _truncate(text: string, maxLen: number): string {
    const t = (text || '').trim();
    if (t.length <= maxLen) return t;
    return `${t.slice(0, Math.max(0, maxLen - 1))}…`;
  }

  private _cellHeight(doc: PDFKit.PDFDocument, text: string, width: number): number {
    doc.fontSize(7.5);
    return doc.heightOfString(text || '—', { width });
  }

  private _sigmaLogoPath(): string | null {
    const candidates = [
      join(process.cwd(), 'assets', 'sigma-logo.png'),
      join(process.cwd(), '..', 'frontend', 'public', 'images', 'sigma-logo.png'),
    ];
    for (const p of candidates) {
      if (existsSync(p)) return p;
    }
    return null;
  }

  private _globalGroupLogoPath(): string | null {
    const candidates = [
      join(process.cwd(), 'assets', 'global_group.png'),
      join(process.cwd(), '..', 'frontend', 'public', 'images', 'global_group.png'),
    ];
    for (const p of candidates) {
      if (existsSync(p)) return p;
    }
    return null;
  }

  private _resolveUploadPath(url: string): string {
    return optionalUploadPath(url);
  }

  /**
   * Sección opcional "ANÁLISIS GRÁFICO (CSV)": redibuja con primitivas de
   * PDFKit la gráfica SVG ya generada al procesar el archivo del equipo
   * (mismo enfoque que `_drawGraficaExposicion` en el informe técnico). Si
   * no hay gráfica disponible, no dibuja nada y devuelve `y` sin cambios.
   */
  private _drawGraficaCsv(
    doc: PDFKit.PDFDocument,
    y: number,
    graficaUrl: string | null | undefined,
    maxBottom: number,
  ): number {
    if (!graficaUrl) return y;

    const filePath = this._resolveUploadPath(graficaUrl);
    if (!existsSync(filePath)) return y;

    const height = 130;
    if (y + height + 24 > maxBottom) {
      doc.addPage();
      y = PAGE.margin;
    }

    const titleH = 16;
    y += 6;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7.5);
    doc.text('ANÁLISIS GRÁFICO (CSV)', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH + 4;

    try {
      if (filePath.endsWith('.png')) {
        const imgW = USABLE_W;
        const imgH = height;
        doc.image(filePath, PAGE.margin, y, { width: imgW, height: imgH, fit: [imgW, imgH], align: 'center', valign: 'center' });
        return y + imgH + 6;
      }

      const svg = readFileSync(filePath, 'utf-8');

      // Series x/y/z/Sum sobre un eje categórico (p. ej. magnitudes de
      // vibración aRMS/MTVV/aPEAK... cuando no hay serie minuto a minuto
      // real): se detecta y dibuja aparte, con varias líneas y leyenda.
      const perfilMatch = svg.match(/<desc id="perfil-magnitudes"[^>]*data-unidad="([^"]*)"[^>]*>([^<]*)<\/desc>/);
      if (perfilMatch) {
        return this._drawPerfilMagnitudesCsv(doc, y, height, perfilMatch[1], perfilMatch[2]);
      }

      // Archivos sin serie minuto a minuto (p. ej. dosímetro SIGMA con solo
      // resumen Mín/Máx/Pico/TWA) se generan como gráfico de barras: se
      // detecta y dibuja aparte, con ejes categóricos en vez de tiempo.
      const resumenMatch = svg.match(/<desc id="resumen-real"[^>]*data-unidad="([^"]*)"[^>]*data-limite="([^"]*)"[^>]*>([^<]*)<\/desc>/);
      if (resumenMatch) {
        return this._drawBarrasResumenCsv(doc, y, height, resumenMatch[1], resumenMatch[2], resumenMatch[3]);
      }

      // Datos reales embebidos por generarGraficaExposicionSvg (minuto:nivel),
      // permiten dibujar ejes con valores numéricos exactos en vez de
      // re-derivar la escala a partir de coordenadas de pixeles ya
      // proyectadas en el polyline (lo que distorsionaba la forma del
      // gráfico respecto al mostrado en el formulario).
      const descMatch = svg.match(/<desc id="datos-reales"[^>]*data-unidad="([^"]*)"[^>]*data-limite="([^"]*)"[^>]*>([^<]*)<\/desc>/);

      let pts: [number, number][];
      let unidad = '';
      let limite: number | null = null;

      if (descMatch) {
        unidad = descMatch[1];
        limite = descMatch[2] ? parseFloat(descMatch[2]) : null;
        pts = descMatch[3]
          .split(',')
          .map((par) => par.split(':').map(Number) as [number, number])
          .filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
      } else {
        // Compatibilidad con gráficas generadas antes de embeber los datos
        // reales: usa las coordenadas de pixeles del polyline (sin escala
        // numérica real, solo conserva la forma relativa).
        const pointsMatch = svg.match(/<polyline[^>]*points="([^"]+)"/);
        pts = pointsMatch
          ? pointsMatch[1]
              .trim()
              .split(/\s+/)
              .map((pair) => pair.split(',').map(Number) as [number, number])
              .filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
          : [];
        const limiteMatch = svg.match(/Límite\s+([\d.]+)/);
        limite = limiteMatch ? parseFloat(limiteMatch[1]) : null;
      }

      if (pts.length < 2) return y;

      const padL = 32;
      const padR = 8;
      const padT = 8;
      const padB = 14;
      const x = PAGE.margin;
      const plotX = x + padL;
      const plotY = y + padT;
      const plotW = USABLE_W - padL - padR;
      const plotH = height - padT - padB;

      doc.roundedRect(x, y, USABLE_W, height, 3).fillAndStroke('#0e1c2f', COLORS.border);

      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const xMin = Math.min(...xs);
      const xMax = Math.max(...xs);
      let yMin = Math.min(...ys);
      let yMax = Math.max(...ys);

      if (limite !== null && Number.isFinite(limite)) {
        yMin = Math.min(yMin, limite - 2);
        yMax = Math.max(yMax, limite + 2);
      }
      if (yMax <= yMin) yMax = yMin + 10;

      const toX = (v: number) => plotX + ((v - xMin) / (xMax - xMin || 1)) * plotW;
      const toY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

      // Ejes con valores numéricos (eje Y: nivel/unidad, eje X: minutos),
      // igual al gráfico mostrado en el formulario.
      if (unidad) {
        doc.font('Helvetica-Bold').fontSize(6).fillColor('#94a3b8');
        doc.text(unidad, x + USABLE_W - 28, y + 2, { width: 26, align: 'right', lineBreak: false });
      }

      const yTicks = 4;
      doc.font('Helvetica').fontSize(5.5).fillColor('#94a3b8');
      for (let i = 0; i <= yTicks; i++) {
        const val = yMin + ((yMax - yMin) * i) / yTicks;
        const yPx = toY(val);
        doc.moveTo(plotX, yPx).lineTo(plotX + plotW, yPx).lineWidth(0.4).stroke('#1e2d40');
        // El tick superior queda pegado al borde de la caja: se baja
        // levemente para que no choque con la etiqueta de unidad.
        const labelY = i === yTicks ? yPx + 1 : yPx - 3;
        doc.text(val.toFixed(1), x + 1, labelY, { width: padL - 4, align: 'left', lineBreak: false });
      }
      const xTicks = 5;
      for (let i = 0; i <= xTicks; i++) {
        const val = xMin + ((xMax - xMin) * i) / xTicks;
        const xPx = toX(val);
        const label = `${Math.round(val)}min`;
        doc.text(label, xPx - 12, y + height - padB + 3, { width: 24, align: 'center', lineBreak: false });
      }

      if (limite !== null && Number.isFinite(limite)) {
        const yL = toY(limite);
        doc.moveTo(plotX, yL).lineTo(plotX + plotW, yL).lineWidth(1).dash(4, { space: 3 }).stroke('#ef4444');
        doc.undash();
        doc.fillColor('#ef4444').fontSize(5.5);
        doc.text(`Límite ${limite}`, plotX + plotW - 40, yL - 8, { width: 40, align: 'right', lineBreak: false });
      }

      doc.moveTo(toX(pts[0][0]), toY(pts[0][1]));
      for (let i = 1; i < pts.length; i++) {
        doc.lineTo(toX(pts[i][0]), toY(pts[i][1]));
      }
      doc.lineWidth(1.5).stroke('#22d3ee');

      return y + height + 6;
    } catch {
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7);
      doc.text('No se pudo renderizar la gráfica.', PAGE.margin + 6, y);
      return y + 14;
    }
  }

  /**
   * Gráfico de líneas categórico x/y/z/Sum (p. ej. magnitudes de vibración
   * aRMS/MTVV/aPEAK... cuando el archivo no trae serie minuto a minuto
   * real). `y` recibido ya incluye el título "ANÁLISIS GRÁFICO (CSV)"
   * dibujado por `_drawGraficaCsv`.
   */
  private _drawPerfilMagnitudesCsv(
    doc: PDFKit.PDFDocument,
    y: number,
    height: number,
    unidad: string,
    datosRaw: string,
  ): number {
    const puntos = datosRaw
      .split(',')
      .map((par) => {
        const [etiqueta, xs, ys, zs, sums] = par.split(':');
        const num = (s: string | undefined) => (s ? parseFloat(s) : null);
        return {
          etiqueta,
          x: num(xs),
          y: num(ys),
          z: num(zs),
          sum: num(sums),
        };
      })
      .filter((p) => p.etiqueta);

    if (puntos.length < 2) return y;

    const padL = 32;
    const padR = 8;
    const padT = 14;
    const padB = 16;
    const x = PAGE.margin;
    const plotX = x + padL;
    const plotY = y + padT;
    const plotW = USABLE_W - padL - padR;
    const plotH = height - padT - padB;

    doc.roundedRect(x, y, USABLE_W, height, 3).fillAndStroke('#0e1c2f', COLORS.border);

    const series: { clave: 'x' | 'y' | 'z' | 'sum'; nombre: string; color: string; grosor: number }[] = [
      { clave: 'x', nombre: 'x', color: '#e74c3c', grosor: 1 },
      { clave: 'y', nombre: 'y', color: '#2ecc71', grosor: 1 },
      { clave: 'z', nombre: 'z', color: '#f39c12', grosor: 1 },
      { clave: 'sum', nombre: 'Sum', color: '#185FA5', grosor: 2 },
    ];

    const todosLosValores = puntos
      .flatMap((p) => [p.x, p.y, p.z, p.sum])
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (todosLosValores.length === 0) return y;

    let yMin = Math.min(0, ...todosLosValores);
    let yMax = Math.max(...todosLosValores);
    yMax = Math.ceil(yMax + (yMax - yMin) * 0.1 || 1);
    if (yMax <= yMin) yMax = yMin + 10;

    const n = puntos.length;
    const toX = (i: number) => plotX + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const toY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    if (unidad) {
      doc.font('Helvetica-Bold').fontSize(6).fillColor('#94a3b8');
      doc.text(unidad, x + USABLE_W - 28, y + 2, { width: 26, align: 'right', lineBreak: false });
    }

    // Leyenda de colores por serie, junto al título de unidad.
    let lx = x + 4;
    doc.font('Helvetica').fontSize(5.5);
    series.forEach((s) => {
      doc.fillColor(s.color).rect(lx, y + 2, 5, 5).fill();
      doc.fillColor('#94a3b8').text(s.nombre, lx + 7, y + 1, { width: 20, lineBreak: false });
      lx += 26;
    });

    const yTicks = 4;
    doc.font('Helvetica').fontSize(5.5).fillColor('#94a3b8');
    for (let i = 0; i <= yTicks; i++) {
      const val = yMin + ((yMax - yMin) * i) / yTicks;
      const yPx = toY(val);
      doc.moveTo(plotX, yPx).lineTo(plotX + plotW, yPx).lineWidth(0.4).stroke('#1e2d40');
      const labelY = i === yTicks ? yPx + 1 : yPx - 3;
      doc.text(val.toFixed(1), x + 1, labelY, { width: padL - 4, align: 'left', lineBreak: false });
    }

    puntos.forEach((p, i) => {
      doc.fillColor('#94a3b8').font('Helvetica').fontSize(5.5);
      doc.text(p.etiqueta, toX(i) - 18, y + height - padB + 3, { width: 36, align: 'center', lineBreak: false });
    });

    series.forEach((s) => {
      const valores = puntos.map((p) => p[s.clave]);
      let trazando = false;
      valores.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) {
          trazando = false;
          return;
        }
        if (!trazando) {
          doc.moveTo(toX(i), toY(v));
          trazando = true;
        } else {
          doc.lineTo(toX(i), toY(v));
        }
      });
      doc.lineWidth(s.grosor).stroke(s.color);
      valores.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) return;
        doc.circle(toX(i), toY(v), 1.6).fill(s.color);
      });
    });

    return y + height + 6;
  }

  /**
   * Gráfico de barras (Mín/Máx/Pico/TWA) para archivos de equipo sin serie
   * minuto a minuto. `y` recibido ya incluye el título "ANÁLISIS GRÁFICO
   * (CSV)" dibujado por `_drawGraficaCsv`.
   */
  private _drawBarrasResumenCsv(
    doc: PDFKit.PDFDocument,
    y: number,
    height: number,
    unidad: string,
    limiteRaw: string,
    datosRaw: string,
  ): number {
    const barras = datosRaw
      .split(',')
      .map((par) => {
        const [label, valorStr] = par.split(':');
        return { label, valor: Number(valorStr) };
      })
      .filter((b) => b.label && Number.isFinite(b.valor));

    if (barras.length === 0) return y;

    const limite = limiteRaw ? parseFloat(limiteRaw) : null;
    const padL = 32;
    const padR = 8;
    const padT = 8;
    const padB = 14;
    const x = PAGE.margin;
    const plotX = x + padL;
    const plotY = y + padT;
    const plotW = USABLE_W - padL - padR;
    const plotH = height - padT - padB;

    doc.roundedRect(x, y, USABLE_W, height, 3).fillAndStroke('#0e1c2f', COLORS.border);

    const valores = barras.map((b) => b.valor);
    let yMin = Math.min(0, ...valores);
    let yMax = Math.max(...valores);
    if (limite !== null && Number.isFinite(limite)) yMax = Math.max(yMax, limite + 5);
    yMax = Math.ceil(yMax + 2);
    if (yMax <= yMin) yMax = yMin + 10;

    const toY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
    const slot = plotW / barras.length;
    const barW = slot * 0.5;

    if (unidad) {
      doc.font('Helvetica-Bold').fontSize(6).fillColor('#94a3b8');
      doc.text(unidad, x + USABLE_W - 28, y + 2, { width: 26, align: 'right', lineBreak: false });
    }

    const yTicks = 4;
    doc.font('Helvetica').fontSize(5.5).fillColor('#94a3b8');
    for (let i = 0; i <= yTicks; i++) {
      const val = yMin + ((yMax - yMin) * i) / yTicks;
      const yPx = toY(val);
      doc.moveTo(plotX, yPx).lineTo(plotX + plotW, yPx).lineWidth(0.4).stroke('#1e2d40');
      const labelY = i === yTicks ? yPx + 1 : yPx - 3;
      doc.text(val.toFixed(1), x + 1, labelY, { width: padL - 4, align: 'left', lineBreak: false });
    }

    if (limite !== null && Number.isFinite(limite)) {
      const yL = toY(limite);
      doc.moveTo(plotX, yL).lineTo(plotX + plotW, yL).lineWidth(1).dash(4, { space: 3 }).stroke('#ef4444');
      doc.undash();
      doc.fillColor('#ef4444').fontSize(5.5);
      doc.text(`Límite ${limite}`, plotX + plotW - 40, yL - 8, { width: 40, align: 'right', lineBreak: false });
    }

    barras.forEach((b, i) => {
      const bx = plotX + i * slot + (slot - barW) / 2;
      const yTop = toY(b.valor);
      const yBase = toY(Math.max(yMin, 0));
      doc.fillColor('#22d3ee').rect(bx, yTop, barW, yBase - yTop).fill();
      doc.fillColor('#e2e8f0').font('Helvetica-Bold').fontSize(6);
      doc.text(String(b.valor), bx, yTop - 8, { width: barW, align: 'center', lineBreak: false });
      doc.fillColor('#94a3b8').font('Helvetica').fontSize(6);
      doc.text(b.label, bx, y + height - padB + 3, { width: barW, align: 'center', lineBreak: false });
    });

    return y + height + 6;
  }

  /**
   * Sección opcional "EVIDENCIA VISUAL": si no hay fotos no dibuja nada y
   * devuelve `y` sin cambios (no afecta el layout existente de fichas sin
   * imágenes adjuntas).
   */
  private _drawEvidenciaVisual(
    doc: PDFKit.PDFDocument,
    y: number,
    fotos: EvidenciaVisualFotoPdf[] | undefined,
    maxBottom: number,
  ): number {
    if (!fotos || fotos.length === 0) return y;

    const cols = 3;
    const gap = 6;
    const cellW = (USABLE_W - gap * (cols - 1)) / cols;
    const imgH = 70;
    const captionH = 12;
    const cellH = imgH + captionH + 6;
    const titleH = 16;

    y += 6;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7.5);
    doc.text('EVIDENCIA VISUAL', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH + 4;

    fotos.forEach((foto, i) => {
      const col = i % cols;
      if (col === 0 && y + cellH > maxBottom) {
        doc.addPage();
        y = PAGE.margin;
      }
      const x = PAGE.margin + col * (cellW + gap);
      const cellY = y;
      doc.strokeColor(COLORS.border).rect(x, cellY, cellW, imgH).stroke();
      const imgPath = this._resolveUploadPath(foto.url);
      if (existsSync(imgPath)) {
        try {
          doc.image(imgPath, x + 2, cellY + 2, { width: cellW - 4, height: imgH - 4, fit: [cellW - 4, imgH - 4] });
        } catch {
          // imagen corrupta o formato no soportado: se deja el recuadro vacío
        }
      }
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(6);
      doc.text(this._truncate(foto.nombre ?? '', 40) || '—', x, cellY + imgH + 2, {
        width: cellW,
        align: 'center',
        lineBreak: false,
      });
      if (col === cols - 1 || i === fotos.length - 1) {
        y = cellY + cellH;
      }
    });

    return y;
  }

  private _fmtDate(iso: string): string {
    if (!iso) return '—';
    const d = new Date(iso.includes('T') ? iso : `${iso}T12:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  private _fmtDateTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d
      .toLocaleString('es-PE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
      .replace(/\s*a\.?\s*m\.?/i, ' a. m.')
      .replace(/\s*p\.?\s*m\.?/i, ' p. m.');
  }

  private _drawPaginaNumero(doc: PDFKit.PDFDocument, pagina: number, total: number): void {
    doc.font('Helvetica').fontSize(6).fillColor(COLORS.muted);
    // El número va pegado al borde inferior: sin anular el margen de abajo,
    // PDFKit lo considera desbordado y crea una página extra, dejando el texto
    // en la cabecera de la hoja siguiente.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.text(`Pág. ${pagina} de ${total}`, PAGE.margin, PAGE.h - PAGE.margin - 6, {
      width: USABLE_W,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = margenInferior;
  }

  private _drawFactorMarkSymbol(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    respuesta: 'si' | 'no' | null,
    size = 8,
  ): void {
    doc.save();
    doc.strokeColor(COLORS.border).lineWidth(0.55);
    doc.rect(x, y, size, size).stroke();
    if (respuesta === 'si') {
      doc
        .strokeColor(COLORS.text)
        .lineWidth(0.85)
        .lineCap('round')
        .lineJoin('round')
        .moveTo(x + size * 0.18, y + size * 0.52)
        .lineTo(x + size * 0.4, y + size * 0.76)
        .lineTo(x + size * 0.84, y + size * 0.24)
        .stroke();
    } else if (respuesta === 'no') {
      doc
        .strokeColor(COLORS.text)
        .lineWidth(0.75)
        .lineCap('round')
        .moveTo(x + size * 0.22, y + size * 0.22)
        .lineTo(x + size * 0.78, y + size * 0.78)
        .moveTo(x + size * 0.78, y + size * 0.22)
        .lineTo(x + size * 0.22, y + size * 0.78)
        .stroke();
    }
    doc.restore();
  }

  private _renderDisergonomicosPagina1(doc: PDFKit.PDFDocument, d: DisergonomicosFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - FACTORES DISERGONÓMICOS", 16, d.codigoEvaluacion);
    y += 10;
    y = this._drawRow3Inline(doc, y, 'EMPRESA', d.empresa, 'SEDE', d.sede, 'FECHA', this._fmtDate(d.fechaCampo));
    y += 12;
    y = this._drawRow2StackedRight(
      doc,
      y,
      'PUESTO DE TRABAJO',
      d.puestoTrabajo ?? '—',
      'APELLIDOS Y NOMBRES DEL COLABORADOR',
      d.nombreColaborador ?? '—',
      'HORARIO DE TRABAJO',
      d.horarioTrabajo,
    );
    y = this._drawRow2StackedRight(
      doc,
      y,
      'ÁREA A LA QUE PERTENECE',
      d.area ?? '—',
      'ZONA DONDE LABORA',
      d.zonaLabora ?? '—',
      'REGISTRO / D.N.I.',
      d.dni ?? '—',
    );
    y += 18;
    y = this._drawTituloSeccion(doc, y, 'IDENTIFICACIÓN DE FACTOR DE RIESGO DISERGONÓMICO');
    this._drawTablaFactoresDisergonomicos(doc, y, d.factores, FD_PAGE_BOTTOM);
    this._drawPaginaNumero(doc, 1, 3);
  }

  private _drawRow1ClipFd(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    value: string,
    cellH = 28,
  ): number {
    doc.rect(PAGE.margin, y, USABLE_W, cellH).stroke(COLORS.border);
    this._labelValueClip(doc, PAGE.margin, y, USABLE_W, label, value, cellH);
    return y + cellH;
  }

  private _drawRow2ClipFd(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    cellH = 28,
  ): number {
    const colW = USABLE_W / 2;
    doc.rect(PAGE.margin, y, colW, cellH).stroke(COLORS.border);
    doc.rect(PAGE.margin + colW, y, colW, cellH).stroke(COLORS.border);
    this._labelValueClip(doc, PAGE.margin, y, colW, l1, v1, cellH);
    this._labelValueClip(doc, PAGE.margin + colW, y, colW, l2, v2, cellH);
    return y + cellH;
  }

  private _drawRow3ClipFd(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3: string,
    v3: string,
    cellH = 28,
  ): number {
    const colW = USABLE_W / 3;
    for (let i = 0; i < 3; i++) {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, cellH).stroke(COLORS.border);
      const labels = [l1, l2, l3];
      const vals = [v1, v2, v3];
      this._labelValueClip(doc, x, y, colW, labels[i], vals[i], cellH);
    }
    return y + cellH;
  }

  private _drawTablaFactoresDisergonomicos(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaFactorDisergonomicoPdf[],
    maxBottom: number,
  ): number {
    const markW = 34;
    const factorW = 92;
    const consW = USABLE_W - factorW - markW;
    const headerH = 24;
    const pad = 6;
    const markSize = 12;
    const bodyRows = Math.max(filas.length, 1);
    const rowH = Math.max(
      14,
      Math.min(28, Math.floor((maxBottom - y - headerH) / bodyRows)),
    );
    const tableH = headerH + rowH * bodyRows;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.save();
    doc.lineWidth(1.2).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, tableH).stroke();
    doc
      .moveTo(PAGE.margin + factorW, y)
      .lineTo(PAGE.margin + factorW, y + tableH)
      .stroke(COLORS.border);
    doc
      .moveTo(PAGE.margin + factorW + consW, y)
      .lineTo(PAGE.margin + factorW + consW, y + tableH)
      .stroke(COLORS.border);
    doc
      .moveTo(PAGE.margin, y + headerH)
      .lineTo(PAGE.margin + USABLE_W, y + headerH)
      .stroke(COLORS.border);
    doc.restore();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text('FACTOR', PAGE.margin + pad, y + (headerH - 7) / 2, { width: factorW - pad * 2, align: 'center', lineBreak: false });
    doc.text('CONSIDERACIÓN', PAGE.margin + factorW + pad, y + (headerH - 7) / 2, {
      width: consW - pad * 2,
      align: 'center',
      lineBreak: false,
    });
    doc.text('SÍ / NO', PAGE.margin + factorW + consW + pad, y + (headerH - 7) / 2, {
      width: markW - pad * 2,
      align: 'center',
      lineBreak: false,
    });

    const bodyY = y + headerH;

    const groups: Array<{ startIdx: number; span: number; factor: string }> = [];
    for (let i = 0; i < filas.length; i++) {
      if (!filas[i].mergeFactor) {
        let span = 1;
        while (i + span < filas.length && filas[i + span]?.mergeFactor) span += 1;
        groups.push({ startIdx: i, span, factor: filas[i].factor });
      }
    }

    for (const g of groups) {
      const cellY = bodyY + g.startIdx * rowH;
      const spanH = g.span * rowH;
      doc.rect(PAGE.margin, cellY, factorW, spanH).stroke(COLORS.border);
      doc.save();
      doc.rect(PAGE.margin + 1, cellY + 1, factorW - 2, spanH - 2).clip();
      doc.font('Helvetica-Bold').fontSize(7);
      const factorTextH = doc.heightOfString(g.factor, {
        width: factorW - pad * 2,
        align: 'center',
      });
      const factorTextY = cellY + Math.max(2, (spanH - factorTextH) / 2);
      doc.text(g.factor, PAGE.margin + pad, factorTextY, {
        width: factorW - pad * 2,
        align: 'center',
        lineBreak: true,
      });
      doc.restore();
    }

    for (let i = 0; i < filas.length; i++) {
      const row = filas[i];
      const rowY = bodyY + i * rowH;
      if (rowY + rowH > maxBottom) break;

      if (i > 0) {
        doc.moveTo(PAGE.margin + factorW, rowY).lineTo(PAGE.margin + USABLE_W, rowY).stroke(COLORS.border);
      }

      doc.save();
      doc.rect(PAGE.margin + factorW + pad, rowY + 1, consW - pad * 2, rowH - 2).clip();
      doc.font('Helvetica').fontSize(6);
      const consTextH = doc.heightOfString(row.texto, { width: consW - pad * 2 });
      const consTextY = rowY + Math.max(1.5, (rowH - consTextH) / 2);
      doc.text(row.texto, PAGE.margin + factorW + pad, consTextY, {
        width: consW - pad * 2,
        lineBreak: true,
      });
      doc.restore();

      const markX = PAGE.margin + factorW + consW + (markW - markSize) / 2;
      const markY = rowY + (rowH - markSize) / 2;
      this._drawFactorMarkSymbol(doc, markX, markY, row.respuesta, markSize);
    }

    return y + tableH;
  }

  private _renderDisergonomicosPagina2(doc: PDFKit.PDFDocument, d: DisergonomicosFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - FACTORES DISERGONÓMICOS", 16, d.codigoEvaluacion);
    y += 12;
    y = this._drawTablaTareasPuestoFd(doc, y, d.tareasPuesto);
    y += 12;
    const areaH = 48;
    const areaLabelH = 14;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, areaLabelH).fill();
    doc.save();
    doc.lineWidth(1.2).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, areaH).stroke();
    doc.moveTo(PAGE.margin, y + areaLabelH).lineTo(PAGE.margin + USABLE_W, y + areaLabelH).stroke(COLORS.border);
    doc.restore();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(
      'DESCRIPCIÓN DEL ÁREA DE TRABAJO / OBSERVACIONES / INCIDENCIAS / CONTROLES',
      PAGE.margin + 3,
      y + 3,
      { width: USABLE_W - 6, height: areaLabelH - 4, align: 'center', lineBreak: false, ellipsis: true },
    );
    doc.font('Helvetica').fontSize(7);
    const areaValue = d.descripcionAreaTrabajo || '—';
    const areaValueH = areaH - areaLabelH - 2;
    doc.text(
      areaValue,
      PAGE.margin + 4,
      y + areaLabelH + 2,
      { width: USABLE_W - 8, height: areaValueH, align: 'left' },
    );
    y += areaH + 12;
    y = this._drawTituloSeccion(doc, y, '1. POSTURAS FORZADAS');
    this._drawTablaPosturasForzadas(doc, y, d.posturasForzadas, FD_PAGE_BOTTOM);
    this._drawPaginaNumero(doc, 2, 3);
  }

  private _drawTablaTareasPuestoFd(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaTareaPuestoFdPdf[],
    headers: string[] = ['ITEM', 'PRINCIPALES TAREAS DEL PUESTO (Descripción)', 'DURACIÓN DE LA TAREA'],
  ): number {
    const widths = [28, USABLE_W - 28 - 52, 52];
    const headerH = 18;
    const rowH = 18;
    const rows = filasVisibles(
      filas,
      { item: '01', descripcion: '', duracion: '' },
      5,
    );
    const totalH = headerH + rowH * rows.length;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 5, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;
    doc.font('Helvetica').fontSize(6);
    rows.forEach((row) => {
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      const cells = [row.item, row.descripcion || '—', row.duracion || '—'];
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c, x + 2, y + 4, {
          width: widths[i] - 4,
          height: rowH - 6,
          align: i === 0 || i === 2 ? 'center' : 'left',
          ellipsis: true,
          lineBreak: false,
        });
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  private _drawTablaPosturasForzadas(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaPosturaForzadaPdf[],
    maxBottom?: number,
  ): number {
    const widths = [USABLE_W - 52, 52];
    const headers = ['OBSERVACIONES DE LAS TAREAS', 'TIEMPO'];
    const headerH = 16;
    const rowCount = 4;
    const rowH = maxBottom
      ? Math.max(14, Math.min(18, Math.floor((maxBottom - y - headerH) / rowCount)))
      : 18;
    const rows = filasVisibles(
      filas,
      { observacion: '', tiempo: '' },
      4,
    );
    const totalH = headerH + rowH * rows.length;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 5, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;
    doc.font('Helvetica').fontSize(6);
    rows.forEach((row) => {
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      const cells = [row.observacion || '—', row.tiempo || '—'];
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c, x + 2, y + 4, {
          width: widths[i] - 4,
          height: rowH - 6,
          align: i === 1 ? 'center' : 'left',
          ellipsis: true,
          lineBreak: false,
        });
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  private _renderDisergonomicosPagina3(doc: PDFKit.PDFDocument, d: DisergonomicosFichaPdfData) {
    const pieTop = PAGE.h - PAGE.margin - PIE_PAGINA2_H;
    const firmasY = pieTop - FD_FIRMAS_H - 4;
    const contentMax = firmasY - 6;

    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - FACTORES DISERGONÓMICOS", 16, d.codigoEvaluacion);
    y += 4;
    y = this._drawTituloSeccion(doc, y, '2. TAREAS REPETITIVAS');
    y = this._drawTablaTareasRepetitivasFd(doc, y, d.tareasRepetitivas);
    y += 12;
    y = this._drawTituloSeccion(doc, y, '3. MANIPULACIÓN MANUAL DE CARGA');
    y = this._drawManipulacionCargaFd(doc, y, d.manipulacionCarga, contentMax - y - 90);
    y += 12;
    this._drawTablaMobiliarioFd(doc, y, d.mobiliarioHerramientas, Math.min(contentMax - y, 78));
    this._drawFirmasDisergonomicosFixed(doc, firmasY, d);
    this._drawPiePagina2(doc, d);
    this._drawPaginaNumero(doc, 3, 3);
  }

  private _drawTablaTareasRepetitivasFd(
    doc: PDFKit.PDFDocument,
    y: number,
    data: Record<string, Record<string, string>>,
  ): number {
    type GrupoRep = {
      titulo: string;
      dataKey: string;
      filas: Array<{ label: string; key: string }>;
    };
    const leftGroups: GrupoRep[] = [
      {
        titulo: 'CUELLO',
        dataKey: 'cuello',
        filas: [
          { label: 'EXTENSIÓN', key: 'extension' },
          { label: 'FLEXIÓN', key: 'flexion' },
          { label: 'TORSIÓN', key: 'torsion' },
          { label: 'INCLINACIÓN LATERAL', key: 'inclinacionLateral' },
        ],
      },
      {
        titulo: 'BRAZO',
        dataKey: 'brazo',
        filas: [
          { label: 'EXTENSIÓN', key: 'extension' },
          { label: 'FLEXIÓN', key: 'flexion' },
        ],
      },
    ];
    const rightGroups: GrupoRep[] = [
      {
        titulo: 'MUÑECA',
        dataKey: 'muneca',
        filas: [
          { label: 'EXTENSIÓN', key: 'extension' },
          { label: 'FLEXIÓN', key: 'flexion' },
          { label: 'SUPINACION / PRONACION', key: 'supinacionPronacion' },
        ],
      },
      {
        titulo: 'ESFUERZO DE MANO',
        dataKey: 'esfuerzoMano',
        filas: [
          { label: 'TAREA LIGERA', key: 'tareaLigera' },
          { label: 'TAREA DURA', key: 'tareaDura' },
          { label: 'CASI AL MÁXIMO', key: 'casiMaximo' },
        ],
      },
    ];
    const halfW = USABLE_W / 2;
    const colPostura = 72;
    const colRep = halfW - colPostura;
    const rowH = 14;
    const headerH = 16;

    const drawHalf = (startX: number, groups: GrupoRep[]) => {
      let cy = y;
      doc.fillColor(COLORS.headerBg).rect(startX, cy, halfW, headerH).fill();
      doc.strokeColor(COLORS.border).rect(startX, cy, halfW, headerH).stroke();
      doc
        .moveTo(startX + colPostura, cy)
        .lineTo(startX + colPostura, cy + headerH)
        .stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
      doc.text('POSTURA', startX + 2, cy + 4, { width: colPostura - 4, align: 'center', lineBreak: false });
      doc.text('CANTIDAD REPETICIÓN (1min)', startX + colPostura + 2, cy + 4, {
        width: colRep - 4,
        align: 'center',
        lineBreak: false,
      });
      cy += headerH;
      const labelW = colRep * 0.6;
      const valX = startX + colPostura + labelW;
      const valW = colRep - labelW;
      for (const g of groups) {
        const block = (data[g.dataKey] ?? {}) as Record<string, string>;
        const gH = rowH * g.filas.length;
        doc.rect(startX, cy, halfW, gH).stroke(COLORS.border);
        doc.font('Helvetica-Bold').fontSize(5);
        const tituloTextH = doc.heightOfString(g.titulo, { width: colPostura - 4, align: 'center' });
        doc.text(g.titulo, startX + 2, cy + Math.max(2, (gH - tituloTextH) / 2), {
          width: colPostura - 4,
          align: 'center',
        });
        doc.moveTo(startX + colPostura, cy).lineTo(startX + colPostura, cy + gH).stroke(COLORS.border);
        doc.moveTo(valX, cy).lineTo(valX, cy + gH).stroke(COLORS.border);
        let ry = cy;
        doc.font('Helvetica').fontSize(5);
        for (const f of g.filas) {
          doc.text(f.label, startX + colPostura + 2, ry + 3, {
            width: labelW - 4,
            align: 'center',
            lineBreak: false,
          });
          const val = String(block[f.key] ?? '').trim() || '—';
          doc.text(val, valX + 2, ry + 3, {
            width: valW - 4,
            align: 'center',
            lineBreak: false,
          });
          if (ry > cy) doc.moveTo(startX + colPostura, ry).lineTo(startX + halfW, ry).stroke(COLORS.border);
          ry += rowH;
        }
        cy += gH;
      }
      return cy;
    };

    const leftEnd = drawHalf(PAGE.margin, leftGroups);
    const rightEnd = drawHalf(PAGE.margin + halfW, rightGroups);
    return Math.max(leftEnd, rightEnd);
  }

  private _drawManipulacionCargaFd(
    doc: PDFKit.PDFDocument,
    y: number,
    data: Record<string, string>,
    maxHeight = 140,
  ): number {
    const leftLabels: Array<{ key: string; label: string; prefix?: string }> = [
      { key: 'pesoCarga', label: 'Peso de carga' },
      { key: 'fuerzaInicial', label: 'Fuerza inicial (empuje, arrastre)' },
      { key: 'fuerzaSostenida', label: 'Fuerza sostenida (empuje, arrastre)' },
      { key: 'distanciaRecorrido', label: 'Distancia de recorrido' },
      { key: 'distanciaInicialHorizontalHi', label: 'Distancia inicial horizontal', prefix: 'Hi:' },
      { key: 'distanciaInicialVerticalVi', label: 'Distancia inicial vertical', prefix: 'Vi:' },
      { key: 'distanciaFinalHorizontalHf', label: 'Distancia final horizontal', prefix: 'Hf:' },
      { key: 'distanciaFinalVerticalVf', label: 'Distancia final vertical', prefix: 'Vf:' },
      { key: 'desplazamientoVertical', label: 'Desplazamiento vertical', prefix: '|Vi-Vf|:' },
      { key: 'tipoAgarre', label: 'Tipo de agarre (bueno, regular, malo)' },
    ];
    const rightDataLabels: Array<{ key: string; label: string }> = [
      { key: 'frecuencia', label: 'Frecuencia (traslado, empuje, arrastre / min)' },
      { key: 'alturaAgarre', label: 'Altura de agarre (cadera, hombros)' },
      { key: 'anguloAsimetria', label: 'Ángulo de asimetría' },
      { key: 'estaturaPersona', label: 'Estatura de la Persona' },
    ];

    const colW = USABLE_W / 2;
    const nLeft = leftLabels.length;
    const headerH = 16;
    const rowH = Math.max(16, Math.min(22, Math.floor((maxHeight - headerH) / nLeft)));
    const totalH = headerH + rowH * nLeft;

    const leftLabelW = colW * 0.6;
    const leftValX = PAGE.margin + leftLabelW;
    const rightLabelW = colW * 0.6;
    const rx = PAGE.margin + colW;
    const rightValX = rx + rightLabelW;

    // ── Header row background (paint before strokes so lines stay visible) ──
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();

    // Outer border
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    // Vertical divider between columns
    doc.moveTo(PAGE.margin + colW, y).lineTo(PAGE.margin + colW, y + totalH).stroke(COLORS.border);
    // Header horizontal separator and inner header verticals
    doc.moveTo(PAGE.margin, y + headerH).lineTo(PAGE.margin + USABLE_W, y + headerH).stroke(COLORS.border);
    doc.moveTo(leftValX, y).lineTo(leftValX, y + headerH).stroke(COLORS.border);
    doc.moveTo(rightValX, y).lineTo(rightValX, y + headerH).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    const drawHeaderCell = (label: string, cx: number, cw: number) => {
      const th = doc.heightOfString(label, { width: cw - 4, align: 'center' });
      doc.text(label, cx + 2, y + Math.max(2, (headerH - th) / 2), {
        width: cw - 4,
        align: 'center',
      });
    };
    drawHeaderCell('CARACTERÍSTICAS', PAGE.margin, leftLabelW);
    drawHeaderCell('OBSERVACIONES', leftValX, colW - leftLabelW);
    drawHeaderCell('CARACTERÍSTICAS', rx, rightLabelW);
    drawHeaderCell('OBSERVACIONES', rightValX, colW - rightLabelW);

    // ── Left column ──
    doc.font('Helvetica').fontSize(6);
    let cy = y + headerH;
    const leftBodyStart = cy;
    for (const item of leftLabels) {
      if (cy > leftBodyStart) doc.moveTo(PAGE.margin, cy).lineTo(PAGE.margin + colW, cy).stroke(COLORS.border);
      const labelTh = doc.heightOfString(item.label, { width: leftLabelW - 4, align: 'center' });
      doc.fillColor(COLORS.text).text(item.label, PAGE.margin + 2, cy + Math.max(1.5, (rowH - labelTh) / 2), {
        width: leftLabelW - 4,
        align: 'center',
      });
      const rawVal = String(data[item.key] ?? '').trim();
      const cellW = colW - leftLabelW;
      if (item.prefix) {
        const prefixTh = doc.heightOfString(item.prefix, { width: cellW - 8, align: 'left' });
        doc.text(item.prefix, leftValX + 4, cy + Math.max(1.5, (rowH - prefixTh) / 2), {
          width: cellW - 8,
          align: 'left',
          lineBreak: false,
        });
        if (rawVal) {
          const valTh = doc.heightOfString(rawVal, { width: cellW - 4, align: 'center' });
          doc.text(rawVal, leftValX + 2, cy + Math.max(1.5, (rowH - valTh) / 2), {
            width: cellW - 4,
            align: 'center',
            lineBreak: false,
          });
        }
      } else {
        const shown = rawVal || '—';
        const valTh = doc.heightOfString(shown, { width: cellW - 4, align: 'center' });
        doc.text(shown, leftValX + 2, cy + Math.max(1.5, (rowH - valTh) / 2), {
          width: cellW - 4,
          align: 'center',
        });
      }
      cy += rowH;
    }
    // Left inner vertical between label and value
    doc.moveTo(leftValX, leftBodyStart).lineTo(leftValX, y + totalH).stroke(COLORS.border);

    // ── Right column: data rows ──
    const dataRowH = rowH;
    let ry = y + headerH;
    const rightBodyStart = ry;
    doc.font('Helvetica').fontSize(6);
    for (const item of rightDataLabels) {
      if (ry > rightBodyStart) doc.moveTo(rx, ry).lineTo(rx + colW, ry).stroke(COLORS.border);
      const labelTh = doc.heightOfString(item.label, { width: rightLabelW - 4, align: 'center' });
      doc.fillColor(COLORS.text).text(item.label, rx + 2, ry + Math.max(1.5, (dataRowH - labelTh) / 2), {
        width: rightLabelW - 4,
        align: 'center',
      });
      const val = String(data[item.key] ?? '').trim() || '—';
      const valTh = doc.heightOfString(val, { width: colW - rightLabelW - 4, align: 'center' });
      doc.text(val, rightValX + 2, ry + Math.max(1.5, (dataRowH - valTh) / 2), {
        width: colW - rightLabelW - 4,
        align: 'center',
      });
      ry += dataRowH;
    }
    // Right inner vertical between label and value (only across data rows)
    doc.moveTo(rightValX, rightBodyStart).lineTo(rightValX, ry).stroke(COLORS.border);
    // Horizontal divider between right data rows and figure area
    doc.moveTo(rx, ry).lineTo(rx + colW, ry).stroke(COLORS.border);

    // ── Right column: reference figure (remaining space) ──
    const figY = ry + 2;
    const figH = totalH - (ry - y) - 4;
    const figX = rx + 4;
    const figW = colW - 8;
    const figPath = this._figuraManipulacionCargaPath();
    if (figPath) {
      try {
        doc.image(figPath, figX, figY, { width: figW, height: figH, fit: [figW, figH] });
      } catch { /* imagen no disponible */ }
    }

    return y + totalH;
  }

  private _figuraManipulacionCargaPath(): string | null {
    const candidates = [
      join(process.cwd(), 'assets', 'imagen_ficha_factores_disergonomicos.png'),
      join(process.cwd(), '..', 'frontend', 'public', 'images', 'imagen_ficha_factores_disergonomicos.png'),
      join(process.cwd(), '..', 'frontend', 'public', 'images', 'imagen_ficha_factores_disergonomicos.jpg'),
      join(process.cwd(), '..', 'frontend', 'public', 'images', 'imagen_ficha_factores_disergonomicos.jpeg'),
    ];
    for (const p of candidates) {
      if (existsSync(p)) return p;
    }
    return null;
  }

  private _drawTablaMobiliarioFd(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaMobiliarioFdPdf[],
    maxHeight = 78,
  ): number {
    const widths = [28, USABLE_W - 28];
    const headerH = 14;
    const rowH = Math.max(12, Math.min(16, Math.floor((maxHeight - headerH) / 4)));
    const rows = filasVisibles(
      filas,
      { numero: '01', descripcion: '' },
      4,
    );
    const totalH = headerH + rowH * rows.length;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    ['N°', 'MOBILIARIO / HERRAMIENTAS'].forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + totalH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;
    doc.font('Helvetica').fontSize(6);
    rows.forEach((row) => {
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      [row.numero, row.descripcion || '—'].forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c, x + 2, y + 3, {
          width: widths[i] - 4,
          height: rowH - 5,
          align: i === 0 ? 'center' : 'left',
          ellipsis: true,
          lineBreak: false,
        });
        x += widths[i];
      });
      y += rowH;
    });
    return y;
  }

  private _drawFirmasDisergonomicosFixed(
    doc: PDFKit.PDFDocument,
    y: number,
    d: DisergonomicosFichaPdfData,
  ): number {
    return this._drawFirmasDisergonomicos(doc, y, d, y + FD_FIRMAS_H, FD_FIRMAS_H);
  }

  private _drawFirmasDisergonomicos(
    doc: PDFKit.PDFDocument,
    y: number,
    d: DisergonomicosFichaPdfData,
    maxBottom: number,
    fixedBlockH?: number,
  ): number {
    const adaptado: AgentesQuimicosFichaPdfData = {
      codigoDocumento: d.codigoDocumento,
      versionDocumento: d.versionDocumento,
      fechaDocumento: d.fechaDocumento,
      codigoEvaluacion: d.codigoEvaluacion,
      agenteEvaluado: '—',
      empresa: d.empresa,
      sede: d.sede,
      fechaCampo: d.fechaCampo,
      puestoTrabajo: d.puestoTrabajo,
      dni: d.dni,
      nombreColaborador: d.nombreColaborador,
      area: d.area,
      zonaLabora: d.zonaLabora,
      horarioTrabajo: d.horarioTrabajo,
      bombaMarcaModelo: '—',
      bombaSerie: '—',
      calibradorMarcaModelo: '—',
      calibradorSerie: '—',
      lmp: null,
      flujoEvaluacion: '—',
      tiempoExposicion: '—',
      cassettes: [],
      codigoCassette: '—',
      horaInicio: '—',
      horaFin: '—',
      flujoPre: { f1: '—', f2: '—', f3: '—', promedio: '—' },
      flujoPost: { f1: '—', f2: '—', f3: '—', promedio: '—' },
      flujoPromedio: '—',
      tareas: [],
      proteccionRespiratoria: {
        cuentaRespirador: false,
        marcaModeloSerie: '—',
        frecuenciaCambio: '—',
        cuentaFiltro: false,
        filtroTipo: '—',
        filtroCodigo: '—',
        filtroFrecuencia: '—',
        cuentaMascarilla: false,
        mascarillaModelo: '—',
        mascarillaFrecuencia: '—',
      },
      fuenteExposicion: '—',
      medidasControl: '—',
      monitorista: d.monitorista,
      firmas: d.firmas,
      valoresDesdeArchivo: d.valoresDesdeArchivo,
      generadoEn: d.generadoEn,
      generadoPor: d.generadoPor,
    };
    return this._drawFirmasTresFd(
      doc,
      y,
      adaptado,
      maxBottom,
      fixedBlockH,
      false,
      false,
      undefined,
      undefined,
      'cliente',
    );
  }

  /** Firmas con altura fija para no desbordar la hoja 3. */
  private _drawFirmasTresFd(
    doc: PDFKit.PDFDocument,
    y: number,
    d: AgentesQuimicosFichaPdfData,
    maxBottom: number,
    fixedBlockH?: number,
    colaboradorNoAplica = false,
    monitoristaNoAplica = false,
    bloque2Titulo?: string,
    bloque3Titulo?: string,
    bloque3Rol?: string,
  ): number {
    const colW = USABLE_W / 3;
    const blockH = fixedBlockH ?? Math.min(95, Math.max(72, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const soma = d.firmas.find((f) => f.rol === 'soma');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    const firmaBloque3 = bloque3Rol
      ? d.firmas.find((f) => f.rol === bloque3Rol)
      : soma;

    const bloques = [
      {
        titulo: 'COLABORADOR',
        noAplica: colaboradorNoAplica,
        nombre: colaboradorNoAplica ? 'NO APLICA' : (trabajador?.nombre ?? d.nombreColaborador),
        url: colaboradorNoAplica ? undefined : trabajador?.firmaImagenUrl,
      },
      {
        titulo: bloque2Titulo ?? 'MONITORISTA',
        noAplica: monitoristaNoAplica,
        nombre: monitoristaNoAplica ? 'NO APLICA' : (monitorista?.nombre ?? d.monitorista),
        url: monitoristaNoAplica ? undefined : monitorista?.firmaImagenUrl,
      },
      {
        titulo: bloque3Titulo ?? 'JEFE SSOMAC / SUPERVISOR',
        noAplica: false,
        nombre: firmaBloque3?.nombre,
        url: firmaBloque3?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 12).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(b.titulo, x + 3, y + 2, { width: colW - 6, align: 'center', lineBreak: false });

      if (b.noAplica) {
        doc.font('Helvetica-Bold').fontSize(8);
        doc.text('NO APLICA', x + 3, y + (blockH - 8) / 2, {
          width: colW - 6,
          align: 'center',
          lineBreak: false,
        });
        return;
      }

      const imgY = y + 14;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: 32, fit: [colW - 12, 32] });
          } catch {
            doc.moveTo(x + 6, imgY + 32).lineTo(x + colW - 6, imgY + 32).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 32).lineTo(x + colW - 6, imgY + 32).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 32).lineTo(x + colW - 6, imgY + 32).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(5.5);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 18, { width: colW - 8, lineBreak: false });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 9, {
        width: colW - 8,
        height: 8,
        ellipsis: true,
        lineBreak: false,
      });
    });

    return y + blockH;
  }

  private _drawApartadoBar(doc: PDFKit.PDFDocument, y: number, titulo: string): number {
    const h = PSICO_BAR_H;
    doc.fillColor('#185FA5').rect(PAGE.margin, y, USABLE_W, h).fill();
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
    doc.text(titulo, PAGE.margin + 4, y + (h - 8) / 2, {
      width: USABLE_W - 8,
      align: 'center',
      lineBreak: false,
    });
    doc.fillColor(COLORS.text);
    return y + h;
  }

  /**
   * Párrafo centrado que alterna redonda y negrita. PDFKit no centra bien los
   * tramos encadenados con `continued`, así que se mide palabra a palabra, se
   * arma cada línea y se centra por separado.
   */
  private _drawParrafoMixtoCentrado(
    doc: PDFKit.PDFDocument,
    y: number,
    tramos: Array<{ font: string; texto: string }>,
    fs = 8,
    lineH = 12,
  ): number {
    type Palabra = { font: string; texto: string; w: number };
    const palabras: Palabra[] = [];
    tramos.forEach(({ font, texto }) => {
      doc.font(font).fontSize(fs);
      texto
        .split(/(\s+)/)
        .filter((t) => t !== '')
        .forEach((t) => palabras.push({ font, texto: t, w: doc.widthOfString(t) }));
    });

    const lineas: Palabra[][] = [];
    let actual: Palabra[] = [];
    let ancho = 0;
    palabras.forEach((p) => {
      if (ancho + p.w > USABLE_W && actual.length > 0) {
        while (actual.length > 0 && actual[actual.length - 1].texto.trim() === '') {
          ancho -= actual[actual.length - 1].w;
          actual.pop();
        }
        lineas.push(actual);
        actual = [];
        ancho = 0;
        if (p.texto.trim() === '') return;
      }
      actual.push(p);
      ancho += p.w;
    });
    if (actual.length > 0) lineas.push(actual);

    doc.fillColor(COLORS.text);
    lineas.forEach((linea, i) => {
      const total = linea.reduce((acc, p) => acc + p.w, 0);
      let x = PAGE.margin + (USABLE_W - total) / 2;
      linea.forEach((p) => {
        doc.font(p.font).fontSize(fs);
        doc.text(p.texto, x, y + i * lineH, { lineBreak: false });
        x += p.w;
      });
    });
    return y + lineas.length * lineH;
  }

  /**
   * Línea "Elige una sola respuesta para cada una de las siguientes preguntas:"
   * centrada, con el tramo "una sola respuesta" en negrita igual que el formato
   * en papel.
   */
  private _drawInstruccionPsicosocial(doc: PDFKit.PDFDocument, y: number): number {
    this._drawParrafoMixtoCentrado(doc, y, [
      { font: 'Helvetica', texto: 'Elige ' },
      { font: 'Helvetica-Bold', texto: 'una sola respuesta' },
      { font: 'Helvetica', texto: ' para cada una de las siguientes preguntas:' },
    ]);
    return y + PSICO_INSTRUCCION_H;
  }

  private _drawLikertXMark(doc: PDFKit.PDFDocument, cx: number, cy: number, size = 7): void {
    doc.save();
    doc.strokeColor(COLORS.text).lineWidth(0.85).lineCap('round');
    doc
      .moveTo(cx + size * 0.2, cy + size * 0.2)
      .lineTo(cx + size * 0.8, cy + size * 0.8)
      .moveTo(cx + size * 0.8, cy + size * 0.2)
      .lineTo(cx + size * 0.2, cy + size * 0.8)
      .stroke();
    doc.restore();
  }

  /**
   * Tabla PRINCIPALES TAREAS DEL PUESTO / DURACIÓN DE LA TAREA (%). Mantiene las 8
   * filas del formato en papel y reparte el alto disponible hasta `maxBottom` entre
   * ellas, de modo que el bloque llene la hoja en lugar de dejar un hueco al pie.
   */
  private _drawTablaTareasPsicosocial(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaTareaPsicosocialPdf[],
    maxBottom: number,
  ): number {
    const tareaW = Math.round(USABLE_W * 0.55);
    const duracionW = USABLE_W - tareaW;
    const headerH = 22;
    const rowH = Math.max(
      16,
      Math.min(34, Math.floor((maxBottom - y - headerH) / PSICO_TAREAS_FILAS)),
    );
    const totalH = headerH + rowH * PSICO_TAREAS_FILAS;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.save();
    doc.lineWidth(PSICO_MARCO_LW).strokeColor(COLORS.border);
    doc.rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    doc.moveTo(PAGE.margin + tareaW, y).lineTo(PAGE.margin + tareaW, y + totalH).stroke();
    doc.moveTo(PAGE.margin, y + headerH).lineTo(PAGE.margin + USABLE_W, y + headerH).stroke();
    doc.restore();

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text('PRINCIPALES TAREAS DEL PUESTO', PAGE.margin + 4, y + (headerH - 8) / 2, {
      width: tareaW - 8,
      align: 'center',
      lineBreak: false,
    });
    doc.text('DURACIÓN DE LA TAREA (%)', PAGE.margin + tareaW + 4, y + (headerH - 8) / 2, {
      width: duracionW - 8,
      align: 'center',
      lineBreak: false,
    });

    // Solo se imprimen las filas con datos, pero la rejilla conserva las 8 del formato.
    const conDatos = filas.filter(
      (f) => (f.descripcion ?? '').trim() !== '' || (f.duracionPct ?? '').trim() !== '',
    );
    doc.font('Helvetica').fontSize(8);
    for (let i = 0; i < PSICO_TAREAS_FILAS; i++) {
      const rowY = y + headerH + i * rowH;
      if (i > 0) {
        doc.save();
        doc.lineWidth(0.6).moveTo(PAGE.margin, rowY).lineTo(PAGE.margin + USABLE_W, rowY).stroke(COLORS.border);
        doc.restore();
      }
      const fila = conDatos[i];
      if (!fila) continue;
      doc.fillColor(COLORS.text);
      doc.text(fila.descripcion || '—', PAGE.margin + 5, rowY + (rowH - 9) / 2, {
        width: tareaW - 10,
        height: rowH - 4,
        ellipsis: true,
        lineBreak: false,
      });
      doc.text(fila.duracionPct || '—', PAGE.margin + tareaW + 5, rowY + (rowH - 9) / 2, {
        width: duracionW - 10,
        align: 'center',
        lineBreak: false,
      });
    }
    return y + totalH;
  }

  /**
   * Alto de la cabecera de una tabla tipo Likert: la franja "RESPUESTAS" más la fila
   * de opciones (que puede ocupar dos líneas), o el alto que necesite la celda
   * PREGUNTAS cuando lleva subtítulo, lo que sea mayor.
   */
  private _altoCabeceraLikertPsicosocial(
    doc: PDFKit.PDFDocument,
    opciones: Array<{ key: string; label: string }>,
    subtitulo?: string,
  ): number {
    const pregW = USABLE_W * PSICO_PREG_RATIO;
    const optW = (USABLE_W - pregW) / opciones.length;
    doc.font('Helvetica-Bold').fontSize(7);
    const optH = Math.max(
      ...opciones.map((op) => doc.heightOfString(op.label, { width: optW - 6, align: 'center' })),
    );
    const derecha = PSICO_TIER_H + Math.max(16, optH + 6);

    doc.font('Helvetica-Bold').fontSize(8);
    let izquierda = doc.heightOfString('PREGUNTAS', { width: pregW - 10, align: 'center' }) + 10;
    if (subtitulo) {
      doc.font('Helvetica-Bold').fontSize(7);
      izquierda += doc.heightOfString(subtitulo, { width: pregW - 10, align: 'center' }) + 3;
    }
    return Math.max(derecha, izquierda);
  }

  /**
   * Tabla PREGUNTAS / RESPUESTAS de los apartados del cuestionario: marco exterior
   * engrosado, divisor PREGUNTAS|RESPUESTAS de alto completo y divisores de opción
   * que arrancan bajo la franja "RESPUESTAS" y llegan hasta el pie de la tabla, para
   * que ninguna línea quede cortada a media altura.
   */
  private _drawTablaLikertPsicosocial(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaLikertPsicosocialPdf[],
    opciones: Array<{ key: string; label: string }>,
    rowH: number,
    subtitulo?: string,
    inicioNumero = 1,
  ): number {
    const pregW = USABLE_W * PSICO_PREG_RATIO;
    const optW = (USABLE_W - pregW) / opciones.length;
    const headerH = this._altoCabeceraLikertPsicosocial(doc, opciones, subtitulo);
    const optRowH = headerH - PSICO_TIER_H > 16 ? headerH - PSICO_TIER_H : 16;
    const tierH = headerH - optRowH;
    const totalH = headerH + rowH * filas.length;
    const right = PAGE.margin + USABLE_W;
    const xPreg = PAGE.margin + pregW;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();

    doc.save();
    doc.lineWidth(PSICO_MARCO_LW).strokeColor(COLORS.border);
    doc.rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    doc.moveTo(xPreg, y).lineTo(xPreg, y + totalH).stroke();
    doc.moveTo(PAGE.margin, y + headerH).lineTo(right, y + headerH).stroke();
    doc.restore();

    doc.save();
    doc.lineWidth(0.6).strokeColor(COLORS.border);
    doc.moveTo(xPreg, y + tierH).lineTo(right, y + tierH).stroke();
    for (let i = 1; i < opciones.length; i++) {
      const ox = xPreg + optW * i;
      doc.moveTo(ox, y + tierH).lineTo(ox, y + totalH).stroke();
    }
    doc.restore();

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    const pregH = doc.heightOfString('PREGUNTAS', { width: pregW - 10, align: 'center' });
    if (subtitulo) {
      doc.font('Helvetica-Bold').fontSize(7);
      const subH = doc.heightOfString(subtitulo, { width: pregW - 10, align: 'center' });
      const top = y + (headerH - pregH - subH - 3) / 2;
      doc.font('Helvetica-Bold').fontSize(8);
      doc.text('PREGUNTAS', PAGE.margin + 5, top, { width: pregW - 10, align: 'center' });
      doc.font('Helvetica-Bold').fontSize(7);
      doc.text(subtitulo, PAGE.margin + 5, top + pregH + 3, { width: pregW - 10, align: 'center' });
    } else {
      doc.text('PREGUNTAS', PAGE.margin + 5, y + (headerH - pregH) / 2, {
        width: pregW - 10,
        align: 'center',
      });
    }

    doc.font('Helvetica-Bold').fontSize(7.5);
    doc.text('RESPUESTAS', xPreg + 4, y + (tierH - 7.5) / 2, {
      width: USABLE_W - pregW - 8,
      align: 'center',
      lineBreak: false,
    });
    doc.fontSize(7);
    opciones.forEach((op, i) => {
      const ox = xPreg + optW * i;
      const h = doc.heightOfString(op.label, { width: optW - 6, align: 'center' });
      doc.text(op.label, ox + 3, y + tierH + (optRowH - h) / 2, {
        width: optW - 6,
        align: 'center',
      });
    });

    filas.forEach((row, idx) => {
      const rowY = y + headerH + idx * rowH;
      if (idx > 0) {
        doc.save();
        doc.lineWidth(0.6).moveTo(PAGE.margin, rowY).lineTo(right, rowY).stroke(COLORS.border);
        doc.restore();
      }
      const texto = `${idx + inicioNumero}. ${row.texto}`;
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7.5);
      const th = Math.min(doc.heightOfString(texto, { width: pregW - 12 }), rowH - 4);
      doc.text(texto, PAGE.margin + 6, rowY + (rowH - th) / 2, {
        width: pregW - 12,
        height: rowH - 4,
        ellipsis: true,
      });
      opciones.forEach((op, i) => {
        if (row.respuesta === op.key) {
          const marca = 9;
          this._drawLikertXMark(
            doc,
            xPreg + optW * i + (optW - marca) / 2,
            rowY + (rowH - marca) / 2,
            marca,
          );
        }
      });
    });

    return y + totalH;
  }

  /**
   * Alto de fila que hace que `filas` llenen el espacio disponible hasta `bottom`,
   * dentro de los límites de legibilidad de la ficha.
   */
  private _rowHLikertPsicosocial(
    y: number,
    bottom: number,
    cabeceras: number,
    filas: number,
  ): number {
    if (filas <= 0) return PSICO_ROW_MIN;
    const libre = bottom - y - cabeceras;
    return Math.max(PSICO_ROW_MIN, Math.min(PSICO_ROW_MAX, Math.floor(libre / filas)));
  }

  /**
   * Apartado 5: la pregunta ocupa la fila de cabecera y cada opción una fila, con
   * una columna estrecha a la derecha donde se marca la respuesta elegida.
   */
  private _drawTablaTrabajoDomestico(
    doc: PDFKit.PDFDocument,
    y: number,
    seleccion: string | null,
    rowH = 18,
  ): number {
    const opciones = PSICO_OPCIONES_DOMESTICO;
    const respW = 92;
    const opcionW = USABLE_W - respW;
    const headerH = 20;
    const totalH = headerH + rowH * opciones.length;
    const right = PAGE.margin + USABLE_W;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.save();
    doc.lineWidth(PSICO_MARCO_LW).strokeColor(COLORS.border);
    doc.rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    doc.moveTo(PAGE.margin, y + headerH).lineTo(right, y + headerH).stroke();
    doc
      .moveTo(PAGE.margin + opcionW, y + headerH)
      .lineTo(PAGE.margin + opcionW, y + totalH)
      .stroke();
    doc.restore();

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text('1. ¿Qué parte del trabajo familiar y doméstico haces tú?', PAGE.margin + 6, y + (headerH - 8) / 2, {
      width: USABLE_W - 12,
      lineBreak: false,
    });

    doc.font('Helvetica').fontSize(7.5);
    opciones.forEach((op, i) => {
      const ry = y + headerH + i * rowH;
      if (i > 0) {
        doc.save();
        doc.lineWidth(0.6).moveTo(PAGE.margin, ry).lineTo(right, ry).stroke(COLORS.border);
        doc.restore();
      }
      doc.fillColor(COLORS.text);
      const th = Math.min(doc.heightOfString(op.label, { width: opcionW - 14 }), rowH - 4);
      doc.text(op.label, PAGE.margin + 7, ry + (rowH - th) / 2, {
        width: opcionW - 14,
        height: rowH - 4,
        ellipsis: true,
      });
      if (seleccion === op.key) {
        const marca = 9;
        this._drawLikertXMark(
          doc,
          PAGE.margin + opcionW + (respW - marca) / 2,
          ry + (rowH - marca) / 2,
          marca,
        );
      }
    });
    return y + totalH;
  }

  /**
   * Campo de texto libre en formato "papel": rótulo en negrita y renglones de
   * puntos sobre los que se escribe el contenido.
   */
  private _drawCampoRenglonesPsicosocial(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    valor: string,
    renglones = 4,
  ): number {
    const gap = 13;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text(label, PAGE.margin, y, { width: USABLE_W, lineBreak: false });
    y += 14;

    doc.save();
    doc.dash(1, { space: 2 }).lineWidth(0.7).strokeColor(COLORS.muted);
    for (let i = 0; i < renglones; i++) {
      const ly = y + (i + 1) * gap;
      doc.moveTo(PAGE.margin, ly).lineTo(PAGE.margin + USABLE_W, ly).stroke();
    }
    doc.undash();
    doc.restore();

    const texto = (valor || '').trim();
    if (texto && texto !== '—') {
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(8);
      doc.text(texto, PAGE.margin + 3, y + 2, {
        width: USABLE_W - 6,
        height: gap * renglones - 2,
        lineGap: Math.max(0, gap - doc.currentLineHeight()),
        ellipsis: true,
      });
    }
    return y + gap * renglones + 4;
  }

  private _renderPsicosocialPagina1(doc: PDFKit.PDFDocument, d: PsicosocialFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - PSICOSOCIAL',
      16,
      d.codigoEvaluacion,
    );
    y += PSICO_GAP;
    y = this._drawRow3Inline(
      doc,
      y,
      'EMPRESA',
      d.empresa,
      'SEDE',
      d.sede,
      'FECHA',
      this._fmtDate(d.fechaCampo),
      20,
    );
    y += PSICO_GAP;
    y = this._drawRow2StackedRight(
      doc,
      y,
      'ÁREA A LA QUE PERTENECE',
      d.area ?? '—',
      'PUESTO DE TRABAJO',
      d.puestoTrabajo ?? '—',
      'HORAS DE TRABAJO',
      d.horarioTrabajo,
      20,
    );
    y += PSICO_GAP;

    // El apartado 1 se ancla al pie de la hoja con filas holgadas y la tabla de
    // tareas absorbe el alto restante, para que las dos llenen la página.
    const cabecera = this._altoCabeceraLikertPsicosocial(doc, PSICO_OPCIONES_FRECUENCIA);
    const filas = d.apartado1.length;
    const bloqueApartado = PSICO_BAR_H + 6 + PSICO_INSTRUCCION_H + cabecera;
    const tareasBottom = FD_PAGE_BOTTOM - bloqueApartado - filas * PSICO_ROW_MIN - PSICO_GAP;
    y = this._drawTablaTareasPsicosocial(doc, y, d.tareasPuesto, tareasBottom);
    y += PSICO_GAP;
    y = this._drawApartadoBar(doc, y, 'APARTADO 1');
    y += 6;
    y = this._drawInstruccionPsicosocial(doc, y);
    this._drawTablaLikertPsicosocial(
      doc,
      y,
      d.apartado1,
      PSICO_OPCIONES_FRECUENCIA,
      this._rowHLikertPsicosocial(y, FD_PAGE_BOTTOM, cabecera, filas),
    );
    this._drawPaginaNumero(doc, 1, 4);
  }

  private _renderPsicosocialPagina2(doc: PDFKit.PDFDocument, d: PsicosocialFichaPdfData) {
    const subtitulo3 = 'En estos momentos, ¿Estás preocupado/a...';
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - PSICOSOCIAL',
      16,
      d.codigoEvaluacion,
    );
    y += PSICO_GAP;

    // Los dos apartados comparten alto de fila y se reparten la hoja completa.
    const cab2 = this._altoCabeceraLikertPsicosocial(doc, PSICO_OPCIONES_FRECUENCIA);
    const cab3 = this._altoCabeceraLikertPsicosocial(doc, PSICO_OPCIONES_PREOCUPACION, subtitulo3);
    const encabezados = (PSICO_BAR_H + 6 + PSICO_INSTRUCCION_H) * 2 + PSICO_GAP + cab2 + cab3;
    const rowH = this._rowHLikertPsicosocial(
      y,
      FD_PAGE_BOTTOM,
      encabezados,
      d.apartado2.length + d.apartado3.length,
    );

    y = this._drawApartadoBar(doc, y, 'APARTADO 2');
    y += 6;
    y = this._drawInstruccionPsicosocial(doc, y);
    y = this._drawTablaLikertPsicosocial(doc, y, d.apartado2, PSICO_OPCIONES_FRECUENCIA, rowH);
    y += PSICO_GAP;
    y = this._drawApartadoBar(doc, y, 'APARTADO 3');
    y += 6;
    y = this._drawInstruccionPsicosocial(doc, y);
    this._drawTablaLikertPsicosocial(
      doc,
      y,
      d.apartado3,
      PSICO_OPCIONES_PREOCUPACION,
      rowH,
      subtitulo3,
    );
    this._drawPaginaNumero(doc, 2, 4);
  }

  private _renderPsicosocialPagina3(doc: PDFKit.PDFDocument, d: PsicosocialFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - PSICOSOCIAL',
      16,
      d.codigoEvaluacion,
    );
    y += PSICO_GAP;

    const cabecera = this._altoCabeceraLikertPsicosocial(doc, PSICO_OPCIONES_FRECUENCIA);
    // Alto del apartado 5: barra, texto introductorio (2 líneas), instrucción y
    // tabla de la pregunta 1 (cabecera + una fila por opción).
    const domesticoRowH = 20;
    const apartado5H =
      PSICO_BAR_H + 8 + 26 + 6 + PSICO_INSTRUCCION_H + 20 + domesticoRowH * PSICO_OPCIONES_DOMESTICO.length;
    const bottomApartado4 = FD_PAGE_BOTTOM - apartado5H - PSICO_GAP;

    y = this._drawApartadoBar(doc, y, 'APARTADO 4');
    y += 6;
    y = this._drawInstruccionPsicosocial(doc, y);
    y = this._drawTablaLikertPsicosocial(
      doc,
      y,
      d.apartado4,
      PSICO_OPCIONES_FRECUENCIA,
      this._rowHLikertPsicosocial(y, bottomApartado4, cabecera, d.apartado4.length),
    );

    y = FD_PAGE_BOTTOM - apartado5H;
    y = this._drawApartadoBar(doc, y, 'APARTADO 5');
    y += 8;
    y = this._drawParrafoMixtoCentrado(doc, y, [
      {
        font: 'Helvetica',
        texto:
          'Este apartado está diseñado para personas trabajadoras que convivan con alguien (pareja, hijos, padres…).',
      },
      {
        font: 'Helvetica-Bold',
        texto: ' Si vives solo o sola, no lo contestes y pasa directamente al APARTADO 6.',
      },
    ]);
    y += 6;
    y = this._drawInstruccionPsicosocial(doc, y);
    this._drawTablaTrabajoDomestico(doc, y, d.apartado5TrabajoDomestico, domesticoRowH);
    this._drawPaginaNumero(doc, 3, 4);
  }

  private _renderPsicosocialPagina4(doc: PDFKit.PDFDocument, d: PsicosocialFichaPdfData) {
    const pieTop = PAGE.h - PAGE.margin - PIE_PAGINA2_H;
    const firmasY = pieTop - FD_FIRMAS_H - 4;

    let y = PAGE.margin;
    y = this._drawHeader(
      doc,
      y,
      d.codigoDocumento,
      d.versionDocumento,
      d.fechaDocumento,
      undefined,
      'FICHA DE CAMPO - PSICOSOCIAL',
      16,
      d.codigoEvaluacion,
    );
    y += PSICO_GAP;

    const cabecera = this._altoCabeceraLikertPsicosocial(doc, PSICO_OPCIONES_FRECUENCIA);
    // Bajo las tablas van los dos campos de renglones; el bloque de firmas queda fijo.
    const renglones = 4;
    const textosH = (14 + 13 * renglones + 4) * 2 + 10;
    const encabezados =
      PSICO_INSTRUCCION_H * 2 + PSICO_GAP + PSICO_BAR_H + 6 + cabecera * 2 + textosH;
    const rowH = this._rowHLikertPsicosocial(
      y,
      firmasY - 8,
      encabezados,
      d.apartado5.length + d.apartado6.length,
    );

    y = this._drawInstruccionPsicosocial(doc, y);
    // El apartado 5 continúa aquí: su pregunta 1 (trabajo doméstico) va en la hoja 3.
    y = this._drawTablaLikertPsicosocial(
      doc,
      y,
      d.apartado5,
      PSICO_OPCIONES_FRECUENCIA,
      rowH,
      undefined,
      2,
    );
    y += PSICO_GAP;
    y = this._drawApartadoBar(doc, y, 'APARTADO 6');
    y += 6;
    y = this._drawInstruccionPsicosocial(doc, y);
    y = this._drawTablaLikertPsicosocial(doc, y, d.apartado6, PSICO_OPCIONES_FRECUENCIA, rowH);
    y += 12;
    y = this._drawCampoRenglonesPsicosocial(
      doc,
      y,
      'Cambios en tu puesto de trabajo (jornada, actividades, COVID-19, etc.)',
      d.cambiosPuesto,
      renglones,
    );
    y += 6;
    this._drawCampoRenglonesPsicosocial(
      doc,
      y,
      'Observaciones (cuestionario):',
      d.observacionesCuestionario,
      renglones,
    );
    this._drawFirmasPsicosocialFixed(doc, firmasY, d);
    this._drawPiePagina2(doc, d);
    this._drawPaginaNumero(doc, 4, 4);
  }

  private _drawFirmasPsicosocialFixed(
    doc: PDFKit.PDFDocument,
    y: number,
    d: PsicosocialFichaPdfData,
  ): number {
    const adaptado: AgentesQuimicosFichaPdfData = {
      codigoDocumento: d.codigoDocumento,
      versionDocumento: d.versionDocumento,
      fechaDocumento: d.fechaDocumento,
      codigoEvaluacion: d.codigoEvaluacion,
      agenteEvaluado: '—',
      empresa: d.empresa,
      sede: d.sede,
      fechaCampo: d.fechaCampo,
      puestoTrabajo: d.puestoTrabajo,
      dni: d.dni,
      nombreColaborador: 'NO APLICA',
      area: d.area,
      zonaLabora: null,
      horarioTrabajo: d.horarioTrabajo,
      bombaMarcaModelo: '—',
      bombaSerie: '—',
      calibradorMarcaModelo: '—',
      calibradorSerie: '—',
      lmp: null,
      flujoEvaluacion: '—',
      tiempoExposicion: '—',
      cassettes: [],
      codigoCassette: '—',
      horaInicio: '—',
      horaFin: '—',
      flujoPre: { f1: '—', f2: '—', f3: '—', promedio: '—' },
      flujoPost: { f1: '—', f2: '—', f3: '—', promedio: '—' },
      flujoPromedio: '—',
      tareas: [],
      proteccionRespiratoria: {
        cuentaRespirador: false,
        marcaModeloSerie: '—',
        frecuenciaCambio: '—',
        cuentaFiltro: false,
        filtroTipo: '—',
        filtroCodigo: '—',
        filtroFrecuencia: '—',
        cuentaMascarilla: false,
        mascarillaModelo: '—',
        mascarillaFrecuencia: '—',
      },
      fuenteExposicion: '—',
      medidasControl: '—',
      monitorista: d.monitorista,
      firmas: d.firmas,
      valoresDesdeArchivo: d.valoresDesdeArchivo,
      generadoEn: d.generadoEn,
      generadoPor: d.generadoPor,
    };
    return this._drawFirmasTresFd(
      doc,
      y,
      adaptado,
      y + FD_FIRMAS_H,
      FD_FIRMAS_H,
      true,
      false,
      undefined,
      undefined,
      'cliente',
    );
  }

  /** Renderiza la página 1 (y continuaciones si hay más de 6 puntos de medición). Devuelve el total de páginas usadas. */
  private _renderIluminacionPagina1(doc: PDFKit.PDFDocument, d: IluminacionFichaPdfData): number {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - ILUMINACIÓN", 16, d.codigoEvaluacion);
    y = this._drawIluminacionBloqueEmpresa(doc, y, d);
    y += 12;
    const equipoStartY = y;
    y = this._drawIluminacionBloqueEquipoHoras(doc, y, d);

    const puestosH = 14 + Math.max(d.puestosArea.length, 4) * 11;
    const splitH = this._calcSplitLuminariaAmbienteHeight(d.tiposLuminaria);
    const graficoMinH = 14 + 6 * 2 + 48;
    const firmasH = IL_FIRMAS_H + 4;
    const colaH = puestosH + splitH + graficoMinH + firmasH;

    let pendientes = d.resultados;
    let paginas = 1;
    let primerBloque = true;
    while (pendientes.length > 0) {
      const disponible = IL_PAGE_BOTTOM - y - (primerBloque ? colaH : 0);
      const rowsFit = this._filasResultadosIluminacionQueCaben(disponible, pendientes.length);
      const bloque = pendientes.slice(0, rowsFit);
      y = this._drawTablaResultadosIluminacion(doc, y, bloque, !primerBloque, primerBloque ? equipoStartY : undefined);
      pendientes = pendientes.slice(rowsFit);
      primerBloque = false;
      if (pendientes.length > 0) {
        doc.addPage();
        paginas += 1;
        y = PAGE.margin;
        y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - ILUMINACIÓN");
        y += IL_SECTION_GAP;
      }
    }

    const bloquePuestosY = y;
    y = this._drawTablaPuestosIluminacion(doc, y, d.puestosArea);
    y = this._drawSplitLuminariaAmbiente(doc, y, d.tiposLuminaria, d.descripcionAmbiente, splitH);
    // Las firmas siempre se anclan al pie de la última hoja (misma posición
    // que en la página 2 de continuación), independientemente de cuánto
    // ocupen los resultados de evaluación. El gráfico queda compacto y
    // el hueco restante se deja intencionalmente en blanco.
    const firmasY = IL_PAGE_BOTTOM - IL_FIRMAS_H - 2;
    const graficoMaxH = Math.max(0, firmasY - y - 4);
    y = this._drawGraficoReferencialIluminacion(doc, y, d.graficoReferencialUrl, graficoMaxH);
    doc.lineWidth(1.2).strokeColor(COLORS.border).rect(PAGE.margin, bloquePuestosY, USABLE_W, y - bloquePuestosY).stroke();
    doc.lineWidth(0.5);
    this._drawFirmasIluminacion(doc, firmasY, d);
    this._drawPiePagina2(doc, d);
    return paginas;
  }

  /** Cuántas filas de la tabla de resultados de iluminación caben en el alto disponible (mínimo 1). */
  private _filasResultadosIluminacionQueCaben(disponibleH: number, totalPendientes: number): number {
    const titleH = 12;
    const headerH = 14;
    const rowH = 11;
    const maxRows = Math.floor((disponibleH - titleH - headerH) / rowH);
    return Math.min(Math.max(maxRows, 1), totalPendientes);
  }

  private _renderIluminacionPagina2(doc: PDFKit.PDFDocument, d: IluminacionFichaPdfData) {
    const firmasY = IL_PAGE_BOTTOM - IL_FIRMAS_H - 2;
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - ILUMINACIÓN");
    this._drawFirmasIluminacion(doc, firmasY, d);
    this._drawPiePagina2(doc, d);
  }

  private _drawIluminacionBloqueEmpresa(doc: PDFKit.PDFDocument, y: number, d: IluminacionFichaPdfData): number {
    const rowH = 16;
    const totalH = rowH * 2;
    const x0 = PAGE.margin;

    // Fila 1: EMPRESA | SEDE | FECHA
    const empresaW = USABLE_W * 0.46;
    const sedeW = USABLE_W * 0.26;
    const fechaW = USABLE_W - empresaW - sedeW;
    this._drawCeldaHorizontalFrio(doc, x0, y, empresaW, rowH, 'EMPRESA', d.empresa, 48, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW, y, sedeW, rowH, 'SEDE', d.sede, 32, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + empresaW + sedeW, y, fechaW, rowH, 'FECHA', this._fmtDate(d.fechaCampo), 36, 'center');

    // Fila 2: ÁREA | ZONA DE EVALUACIÓN
    const areaW = USABLE_W * 0.36;
    const zonaW = USABLE_W - areaW;
    this._drawCeldaHorizontalFrio(doc, x0, y + rowH, areaW, rowH, 'ÁREA', d.area, 32, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + areaW, y + rowH, zonaW, rowH, 'ZONA DE EVALUACIÓN', d.zonaEvaluacion, 90, 'center');

    // Contenedor exterior
    doc.strokeColor(COLORS.border).lineWidth(1).rect(x0, y, USABLE_W, totalH).stroke();

    return y + totalH;
  }

  private _drawIluminacionBloqueEquipoHoras(doc: PDFKit.PDFDocument, y: number, d: IluminacionFichaPdfData): number {
    const rowH = 16;
    const totalH = rowH * 2;
    const x0 = PAGE.margin;

    // Fila 1: LUXÓMETRO (MARCA / MODELO) | N° DE SERIE
    const luxW = USABLE_W * 0.72;
    const serieW = USABLE_W - luxW;
    this._drawCeldaHorizontalFrio(doc, x0, y, luxW, rowH, 'LUXÓMETRO (MARCA / MODELO)', d.luxometroMarcaModelo ?? '—', 130, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + luxW, y, serieW, rowH, 'N° DE SERIE', d.luxometroSerie ?? '—', 56, 'center');

    // Fila 2: HORA DE INICIO | HORA DE FINALIZACIÓN
    const inicioW = USABLE_W * 0.50;
    const finW = USABLE_W - inicioW;
    this._drawCeldaHorizontalFrio(doc, x0, y + rowH, inicioW, rowH, 'HORA DE INICIO', d.horaInicio ?? '—', 72, 'center');
    this._drawCeldaHorizontalFrio(doc, x0 + inicioW, y + rowH, finW, rowH, 'HORA DE FINALIZACIÓN', d.horaFin ?? '—', 96, 'center');

    return y + totalH;
  }

  private _calcSplitLuminariaAmbienteHeight(tipos: FilaTipoLuminariaPdf[]): number {
    const headerH = 12;
    const tipoRowH = 11;
    const ambRowH = 16;
    const leftH = headerH + Math.max(tipos.length, 1) * tipoRowH;
    const rightH = headerH + 4 * ambRowH;
    return Math.max(leftH, rightH) + 2;
  }

  private _drawTablaResultadosIluminacion(
    doc: PDFKit.PDFDocument,
    y: number,
    rows: FilaResultadoIluminacionPdf[],
    continuacion = false,
    containerStartY?: number,
  ): number {
    const wNum = 18;
    const wVal = 34;
    const wPuntos = 158;
    const wObs = USABLE_W - wNum - wVal * 3 - wPuntos;
    const widths = [wNum, wVal, wVal, wVal, wPuntos, wObs];
    const headers = ['N°', 'MAX', 'MIN', 'A.V.G.', 'PUNTOS REFERENCIALES DE MONITOREO', 'OBSERVACIONES'];
    const titleH = 12;
    const headerH = 14;
    const rowH = 11;
    const totalH = titleH + headerH + rowH * rows.length;

    const borderY = containerStartY ?? y;
    const borderH = (y - borderY) + totalH;

    const thickLW = 1.2;
    const thinLW = 0.5;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.lineWidth(thickLW).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.lineWidth(thickLW).strokeColor(COLORS.border).rect(PAGE.margin, borderY, USABLE_W, borderH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
    doc.text(continuacion ? 'RESULTADOS DE EVALUACIÓN (CONTINUACIÓN)' : 'RESULTADOS DE EVALUACIÓN', PAGE.margin, y + 2, {
      width: USABLE_W,
      align: 'center',
      lineBreak: false,
    });
    y += titleH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.lineWidth(thickLW).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
    headers.forEach((h, i) => {
      if (i > 0) doc.lineWidth(thickLW).moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      doc.text(h, x + 1, y + 3, { width: widths[i] - 2, align: 'center', lineBreak: false });
      x += widths[i];
    });
    y += headerH;
    doc.lineWidth(thinLW);
    doc.font('Helvetica').fontSize(5);
    for (const row of rows) {
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      const cells = [row.numero, row.max, row.min, row.avg, row.puntoReferencial, row.observaciones];
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '—', x + 1, y + 2, {
          width: widths[i] - 2,
          height: rowH - 2,
          align: i === 0 ? 'center' : 'left',
          ellipsis: true,
          lineBreak: false,
        });
        x += widths[i];
      });
      y += rowH;
    }
    return y;
  }

  private _drawTablaPuestosIluminacion(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: FilaPuestoIluminacionPdf[],
  ): number {
    const leftW = USABLE_W * 0.52;
    const colW = leftW;
    const headerH = 14;
    const rowH = 11;
    const rows = filasVisibles(
      filas,
      { puesto: '', actividades: '' },
      4,
    );
    const totalH = headerH + rowH * rows.length;
    const thickLW = 1.2;
    const thinLW = 0.5;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.lineWidth(thickLW).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
    doc.text('PUESTOS DENTRO DEL ÁREA O ZONA EVALUADA', PAGE.margin + 2, y + 3, {
      width: colW - 4,
      align: 'center',
      lineBreak: false,
    });
    doc.text('ACTIVIDADES QUE DESARROLLAN', PAGE.margin + colW + 2, y + 3, {
      width: colW - 4,
      align: 'center',
      lineBreak: false,
    });
    doc.lineWidth(thickLW).moveTo(PAGE.margin + colW, y).lineTo(PAGE.margin + colW, y + headerH).stroke(COLORS.border);
    y += headerH;
    doc.lineWidth(thinLW);
    doc.font('Helvetica').fontSize(4.5);
    for (const row of rows) {
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.text(row.puesto || '—', PAGE.margin + 2, y + 2, { width: colW - 4, ellipsis: true, lineBreak: false });
      doc.text(row.actividades || '—', PAGE.margin + colW + 2, y + 2, {
        width: colW - 4,
        ellipsis: true,
        lineBreak: false,
      });
      doc.moveTo(PAGE.margin + colW, y).lineTo(PAGE.margin + colW, y + rowH).stroke(COLORS.border);
      y += rowH;
    }
    return y;
  }

  private _drawSplitLuminariaAmbiente(
    doc: PDFKit.PDFDocument,
    y: number,
    tipos: FilaTipoLuminariaPdf[],
    ambiente: DescripcionAmbienteIluminacionPdf,
    blockH: number,
  ): number {
    const leftW = USABLE_W * 0.52;
    const rightW = USABLE_W - leftW;
    const thickLW = 1.2;
    const thinLW = 0.5;
    doc.lineWidth(thinLW).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, blockH).stroke();
    doc.moveTo(PAGE.margin + leftW, y).lineTo(PAGE.margin + leftW, y + blockH).stroke(COLORS.border);

    const headerH = 12;
    const cantColW = 30;
    const obsColW = Math.floor(leftW * 0.36);
    const tipoColW = leftW - obsColW - cantColW;
    const tipoX = PAGE.margin;
    const obsX = tipoX + tipoColW;
    const cantX = obsX + obsColW;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, leftW, headerH).fill();
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin + leftW, y, rightW, headerH).fill();
    doc.lineWidth(thickLW).strokeColor(COLORS.border);
    doc.rect(PAGE.margin, y, leftW, headerH).stroke();
    doc.rect(PAGE.margin + leftW, y, rightW, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5);
    doc.text('TIPO DE LUMINARIA', tipoX + 2, y + 2, { width: tipoColW - 4, align: 'center', lineBreak: false });
    doc.text('OBSERVACIONES', obsX + 2, y + 2, { width: obsColW - 4, align: 'center', lineBreak: false });
    doc.text('CANTIDAD', cantX + 2, y + 2, { width: cantColW - 4, align: 'center', lineBreak: false });
    doc.text('DESCRIPCIÓN DEL AMBIENTE O ZONA', PAGE.margin + leftW + 2, y + 2, {
      width: rightW - 4,
      align: 'center',
      lineBreak: false,
    });
    doc.lineWidth(thickLW).strokeColor(COLORS.border);
    doc.moveTo(obsX, y).lineTo(obsX, y + headerH).stroke();
    doc.moveTo(cantX, y).lineTo(cantX, y + headerH).stroke();
    doc.lineWidth(thinLW);
    doc.moveTo(obsX, y + headerH).lineTo(obsX, y + blockH).stroke(COLORS.border);
    doc.moveTo(cantX, y + headerH).lineTo(cantX, y + blockH).stroke(COLORS.border);

    const tipoRowH = 11;
    const ambRowH = 16;
    let ly = y + headerH;
    doc.fontSize(4.5);
    tipos.forEach((t) => {
      const label = t.key === 'otros' && t.especificar?.trim() ? `${t.label}: ${t.especificar}` : t.label;
      const bx = tipoX + 2;
      const by = ly + (tipoRowH - 6) / 2;
      this._drawCheckboxSymbol(doc, bx, by, t.seleccionado, 6);
      doc.font('Helvetica').fontSize(4.5);
      doc.text(label, bx + 9, ly + 2, {
        width: tipoColW - 13,
        ellipsis: true,
        lineBreak: false,
      });
      doc.text(t.observaciones || '—', obsX + 2, ly + 2, {
        width: obsColW - 4,
        ellipsis: true,
        lineBreak: false,
      });
      doc.text(t.cantidad || '—', cantX + 2, ly + 2, {
        width: cantColW - 4,
        align: 'center',
        lineBreak: false,
      });
      ly += tipoRowH;
    });

    let ry = y + headerH + 2;
    const rx = PAGE.margin + leftW + 4;
    const rw = rightW - 8;
    doc.font('Helvetica').fontSize(4.5);
    const ambRows = [
      ['Descripción pared:', ambiente.pared],
      ['Descripción ventana:', ambiente.ventana],
      ['Descripción puerta:', ambiente.puerta],
      ['Observaciones:', ambiente.observaciones],
    ];
    ambRows.forEach(([lbl, val]) => {
      doc.font('Helvetica-Bold').text(lbl, rx, ry, { width: rw, lineBreak: false });
      doc.font('Helvetica').text(val || '—', rx + 2, ry + 7, { width: rw - 2, height: 10, ellipsis: true, lineBreak: false });
      ry += ambRowH;
    });
    return y + blockH;
  }

  private _drawGraficoReferencialIluminacion(
    doc: PDFKit.PDFDocument,
    y: number,
    imagenUrl: string | null,
    maxH: number,
  ): number {
    const headerH = 14;
    const pad = 6;
    const boxW = USABLE_W - pad * 2;
    const maxContentH = Math.min(
      IL_GRAFICO_MAX_CONTENT_H,
      Math.max(48, maxH - headerH - pad * 2),
    );
    let contentH = 48;

    const boxX = PAGE.margin + pad;
    let imgPath: string | null = null;
    if (imagenUrl) {
      const resolved = this._resolveUploadPath(imagenUrl);
      if (existsSync(resolved)) imgPath = resolved;
    }

    if (imgPath) {
      try {
        const img = (
          doc as PDFKit.PDFDocument & { openImage(src: string): { width: number; height: number } }
        ).openImage(imgPath);
        const scale = Math.min(boxW / img.width, maxContentH / img.height);
        contentH = Math.max(48, Math.min(maxContentH, img.height * scale));
      } catch {
        contentH = 48;
      }
    }

    const h = headerH + pad * 2 + contentH;
    const boxY = y + headerH + pad;
    const boxH = contentH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.lineWidth(1.2).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    doc.lineWidth(0.5).strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text('GRÁFICO REFERENCIAL DEL MONITOREO', PAGE.margin + 2, y + 3, {
      width: USABLE_W - 4,
      align: 'center',
      lineBreak: false,
    });

    if (imgPath) {
      try {
        doc.image(imgPath, boxX, boxY, {
          fit: [boxW, boxH],
          align: 'center',
          valign: 'center',
        });
      } catch {
        doc.font('Helvetica').fontSize(5).fillColor(COLORS.muted);
        doc.text('—', boxX, boxY + boxH / 2 - 3, {
          width: boxW,
          align: 'center',
          lineBreak: false,
        });
      }
    } else {
      doc.font('Helvetica').fontSize(5).fillColor(COLORS.muted);
      doc.text('—', boxX, boxY + boxH / 2 - 3, {
        width: boxW,
        align: 'center',
        lineBreak: false,
      });
    }
    doc.fillColor(COLORS.text);
    return y + h;
  }

  private _drawFirmasIluminacion(
    doc: PDFKit.PDFDocument,
    y: number,
    d: IluminacionFichaPdfData,
  ): number {
    const colW = USABLE_W / 3;
    const blockH = IL_FIRMAS_H;
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');
    const soma = d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');

    const bloques = [
      { titulo: 'COLABORADOR', noAplica: true, nombre: 'NO APLICA', url: null as string | null },
      {
        titulo: 'MONITORISTA',
        noAplica: false,
        nombre: monitorista?.nombre ?? d.monitorista,
        url: monitorista?.firmaImagenUrl ?? null,
      },
      { titulo: 'JEFE SSOMAC / SUPERVISOR', noAplica: false, nombre: soma?.nombre, url: soma?.firmaImagenUrl ?? null },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 12).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(b.titulo, x + 3, y + 2, { width: colW - 6, align: 'center', lineBreak: false });

      if (b.noAplica) {
        doc.font('Helvetica-Bold').fontSize(8);
        doc.text('NO APLICA', x + 3, y + (blockH - 8) / 2, {
          width: colW - 6,
          align: 'center',
          lineBreak: false,
        });
        return;
      }

      const imgY = y + 14;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: 28, fit: [colW - 12, 28] });
          } catch {
            doc.moveTo(x + 6, imgY + 28).lineTo(x + colW - 6, imgY + 28).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 28).lineTo(x + colW - 6, imgY + 28).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 28).lineTo(x + colW - 6, imgY + 28).stroke(COLORS.border);
      }
      doc.font('Helvetica').fontSize(5);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 16, { width: colW - 8, lineBreak: false });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 8, {
        width: colW - 8,
        height: 7,
        ellipsis: true,
        lineBreak: false,
      });
    });
    return y + blockH;
  }

  /**
   * Ficha UV en UNA sola hoja (replica el formato oficial de campo): datos del
   * colaborador, equipo, mediciones UVA, ambiente, exposición y medidas de
   * protección fluyen de arriba abajo; las firmas quedan fijas al pie.
   */
  private _renderRadiacionUv(doc: PDFKit.PDFDocument, d: RadiacionUvFichaPdfData) {
    const pieTop = PAGE.h - PAGE.margin - UV_PIE_H;
    const firmasY = pieTop - UV_FIRMAS_PIE_GAP - UV_FIRMAS_H - 8;
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, undefined, "FICHA DE CAMPO - RADIACIÓN UV", 16, d.codigoEvaluacion);
    // Separación total de 12px con el recuadro COD. EVAL. (_drawHeader ya devuelve 6px).
    y += UV_HEADER_DATOS_GAP - 6;
    const sedeX = Math.round(USABLE_W * UV_DATOS_SEDE_SPLIT);
    const splitX = Math.round(USABLE_W * UV_DATOS_SPLIT);
    y = this._drawUvRowHoriz(doc, y, [
      { label: 'EMPRESA', value: d.empresa, labelW: 52, colW: sedeX },
      { label: 'SEDE', value: d.sede, labelW: 34, colW: splitX - sedeX },
      { label: 'FECHA', value: this._fmtDate(d.fechaCampo), labelW: 38, colW: USABLE_W - splitX },
    ]);
    y = this._drawUvSplitPair(
      doc,
      y,
      [
        { label: 'PUESTO DE TRABAJO', value: d.puestoTrabajo, labelW: UV_DATOS_LABEL_W },
        { label: 'APELLIDOS Y NOMBRES DEL COLABORADOR', value: d.nombreColaborador, labelW: UV_DATOS_LABEL_W },
      ],
      { label: 'REGISTRO / D.N.I.', value: d.dni, labelW: UV_DATOS_RIGHT_LABEL_W },
    );
    y = this._drawUvSplitPair(
      doc,
      y,
      [
        { label: 'ÁREA A LA QUE PERTENECE', value: d.area, labelW: UV_DATOS_LABEL_W },
        { label: 'ZONA DONDE LABORA', value: d.zonaLabora, labelW: UV_DATOS_LABEL_W },
      ],
      { label: 'HORARIO DE TRABAJO', value: d.horarioTrabajo, labelW: UV_DATOS_RIGHT_LABEL_W },
    );
    y += 12;
    // A partir de aquí todo forma un único contenedor continuo (sin aire entre
    // bloques), igual que el formato en papel: equipo, mediciones UVA, tiempos y
    // las tres secciones con título comparten los mismos bordes.
    y = this._drawUvRowHoriz(doc, y, [
      {
        label: 'EQUIPO (MARCA / MODELO)',
        value: d.equipoMarcaModelo,
        labelW: UV_EQUIPO_LABEL_W,
        colW: UV_EQUIPO_COL_W,
      },
      {
        label: 'N° DE SERIE',
        value: d.equipoSerie,
        labelW: UV_SERIE_LABEL_W,
        colW: USABLE_W - UV_EQUIPO_COL_W,
      },
    ]);
    y = this._drawTablaUvaRadiacion(doc, y, d.medicionesUva);
    y = this._drawUvRowHoriz(doc, y, [
      { label: 'ANTIGÜEDAD EN PUESTO', value: d.antiguedadPuesto, labelW: 89, colW: 204 },
      { label: 'TIEMPO DE EXP. DIARIA', value: d.tiempoExpDiaria, labelW: 93, colW: 172 },
      { label: 'HORA DE EVALUACIÓN', value: d.horaEvaluacion, labelW: 79, colW: USABLE_W - 376 },
    ]);
    y = this._drawBloqueAmbienteUv(doc, y, d.descripcionAmbiente);
    y = this._drawBloqueExposicionUv(doc, y, d.exposicion);
    this._drawBloqueMedidasProteccionUv(doc, y, d.medidasProteccion);
    this._drawFirmasRadiacionUv(doc, firmasY, d);
    this._drawPieRadiacionUv(doc, 1, 1);
  }

  /**
   * Etiqueta sombreada + valor dentro de una misma celda, centrando la etiqueta
   * aunque ocupe varias líneas (como en el formato en papel, donde nunca se corta).
   */
  private _drawUvDatosCelda(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    colW: number,
    cellH: number,
    label: string,
    labelW: number,
    value: string,
    labelAlign: 'left' | 'center' = 'left',
  ) {
    doc.fillColor(COLORS.headerBg).rect(x, y, labelW, cellH).fill();
    doc.strokeColor(COLORS.border).rect(x, y, colW, cellH).stroke();
    doc.moveTo(x + labelW, y).lineTo(x + labelW, y + cellH).stroke(COLORS.border);

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    const labelTextW = labelW - 6;
    const labelH = doc.heightOfString(label, { width: labelTextW });
    doc.text(label, x + 3, y + (cellH - labelH) / 2, { width: labelTextW, align: labelAlign });

    doc.font('Helvetica').fontSize(7);
    doc.text(value || '—', x + labelW + 4, y + (cellH - 7) / 2 - 0.5, {
      width: colW - labelW - 8,
      height: cellH - 4,
      ellipsis: true,
      lineBreak: false,
    });
  }

  /** Barra de título a todo el ancho que abre cada sección vertical de la ficha UV. */
  private _drawUvSeccionTitulo(doc: PDFKit.PDFDocument, y: number, titulo: string): number {
    const h = UV_SECCION_TITULO_H;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
    doc.text(titulo, PAGE.margin + 2, y + (h - 7) / 2 - 0.5, {
      width: USABLE_W - 4,
      align: 'center',
      lineBreak: false,
    });
    return y + h;
  }

  /**
   * Filas verticales de una sección: etiqueta centrada a la izquierda y el valor
   * ocupando todo el ancho restante (una fila por concepto).
   */
  private _drawUvSeccionFilas(
    doc: PDFKit.PDFDocument,
    y: number,
    filas: Array<[string, string]>,
    rowH = UV_SECCION_ROW_H,
  ): number {
    filas.forEach(([label, valor]) => {
      this._drawUvDatosCelda(doc, PAGE.margin, y, USABLE_W, rowH, label, UV_SECCION_LABEL_W, valor, 'center');
      y += rowH;
    });
    return y;
  }

  private _drawUvRowHoriz(
    doc: PDFKit.PDFDocument,
    y: number,
    celdas: Array<{ label: string; value: string; labelW: number; colW?: number }>,
    cellH = UV_DATOS_ROW_H,
  ): number {
    let x = PAGE.margin;
    celdas.forEach((c) => {
      const colW = c.colW ?? USABLE_W / celdas.length;
      this._drawUvDatosCelda(doc, x, y, colW, cellH, c.label, c.labelW, c.value);
      x += colW;
    });
    return y + cellH;
  }

  private _drawUvSplitPair(
    doc: PDFKit.PDFDocument,
    y: number,
    izq: Array<{ label: string; value: string; labelW: number }>,
    der: { label: string; value: string; labelW: number },
    cellH = UV_DATOS_ROW_H,
  ): number {
    const leftW = Math.round(USABLE_W * UV_DATOS_SPLIT);
    const rightW = USABLE_W - leftW;
    const rightX = PAGE.margin + leftW;
    const totalH = cellH * izq.length;

    // Celda derecha (etiqueta izquierda + valor derecha) que abarca ambas filas.
    this._drawUvDatosCelda(doc, rightX, y, rightW, totalH, der.label, der.labelW, der.value);

    // Filas del lado izquierdo (cada una con su etiqueta y valor en línea).
    izq.forEach((c, i) => {
      this._drawUvDatosCelda(doc, PAGE.margin, y + i * cellH, leftW, cellH, c.label, c.labelW, c.value);
    });

    return y + totalH;
  }

  private _drawTablaUvaRadiacion(
    doc: PDFKit.PDFDocument,
    y: number,
    m: RadiacionUvFichaPdfData['medicionesUva'],
  ): number {
    const headerH = 16;
    const rowH = 18;
    const cols = ['N°1', 'N°2', 'N°3', 'N°4', 'N°5', 'N°6', 'PROMEDIO'];
    const vals = [m.n1, m.n2, m.n3, m.n4, m.n5, m.n6, m.promedio];
    const totalH = headerH + rowH;

    const colW = (USABLE_W - UV_UVA_LABEL_W) / cols.length;
    const colsX = PAGE.margin + UV_UVA_LABEL_W;

    // Primero todos los sombreados: la etiqueta lateral (abarca cabecera y
    // valores) y la franja de cabeceras N°1..PROMEDIO. Se pintan antes de
    // trazar para que el relleno gris no tape ningún borde negro.
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, UV_UVA_LABEL_W, totalH).fill();
    doc.fillColor(COLORS.headerBg).rect(colsX, y, USABLE_W - UV_UVA_LABEL_W, headerH).fill();

    // Cada cabecera N° queda encerrada en su propio recuadro negro, igual que
    // en el formato en papel; las columnas de valores comparten esas divisorias.
    doc.strokeColor(COLORS.border);
    doc.rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    doc.moveTo(PAGE.margin + UV_UVA_LABEL_W, y)
      .lineTo(PAGE.margin + UV_UVA_LABEL_W, y + totalH)
      .stroke(COLORS.border);
    cols.forEach((_, i) => {
      doc.rect(colsX + i * colW, y, colW, headerH).stroke(COLORS.border);
      doc.rect(colsX + i * colW, y + headerH, colW, rowH).stroke(COLORS.border);
    });

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('UVA (W/m²)', PAGE.margin + 3, y + (totalH - 6.5) / 2 - 0.5, {
      width: UV_UVA_LABEL_W - 6,
      align: 'center',
      lineBreak: false,
    });
    cols.forEach((h, i) => {
      const x = colsX + i * colW;
      doc.text(h, x + 1, y + (headerH - 6.5) / 2 - 0.5, { width: colW - 2, align: 'center', lineBreak: false });
    });
    doc.font('Helvetica').fontSize(7);
    vals.forEach((v, i) => {
      const x = colsX + i * colW;
      doc.text(v || '—', x + 1, y + headerH + (rowH - 7) / 2 - 0.5, {
        width: colW - 2,
        align: 'center',
        lineBreak: false,
      });
    });
    return y + totalH;
  }

  private _drawBloqueAmbienteUv(
    doc: PDFKit.PDFDocument,
    y: number,
    amb: RadiacionUvFichaPdfData['descripcionAmbiente'],
  ): number {
    y = this._drawUvSeccionTitulo(doc, y, 'DESCRIPCIÓN DEL AMBIENTE');
    return this._drawUvSeccionFilas(doc, y, [
      ['UBICACIÓN', amb.ubicacion],
      ['SUPERFICIE', amb.superficie],
      ['NUBOSIDAD', amb.nubosidad],
    ]);
  }

  private _drawBloqueExposicionUv(
    doc: PDFKit.PDFDocument,
    y: number,
    exp: RadiacionUvFichaPdfData['exposicion'],
  ): number {
    y = this._drawUvSeccionTitulo(doc, y, 'EXPOSICIÓN');
    return this._drawUvSeccionFilas(doc, y, [
      ['TAREAS QUE DESARROLLA EL PUESTO', exp.tareas],
      ['PARTES EXPUESTOS DEL CUERPO', exp.partesExpuestas],
      ['ZONA DE DESCANSO', exp.zonaDescanso],
      ['ZONA DE INGESTA DE ALIMENTOS', exp.zonaIngesta],
    ]);
  }

  private _drawBloqueMedidasProteccionUv(
    doc: PDFKit.PDFDocument,
    y: number,
    med: RadiacionUvFichaPdfData['medidasProteccion'],
  ): number {
    y = this._drawUvSeccionTitulo(doc, y, 'MEDIDAS DE PROTECCIÓN');
    return this._drawUvSeccionFilas(doc, y, [
      ['FILTRO SOLAR (MARCA / SPF / APLICACIÓN)', med.filtroSolar],
      ['PRENDAS', med.prendas],
    ]);
  }

  private _drawFirmasRadiacionUv(
    doc: PDFKit.PDFDocument,
    y: number,
    d: RadiacionUvFichaPdfData,
  ): number {
    const adaptado = {
      nombreColaborador: d.nombreColaborador,
      monitorista: d.monitorista,
      firmas: d.firmas,
    } as AgentesQuimicosFichaPdfData;
    return this._drawFirmasUv(doc, y, adaptado, y + UV_FIRMAS_H);
  }

  /**
   * Bloque de firmas exclusivo de Radiación UV: no reutiliza _drawFirmasTres
   * porque ese helper es compartido con otros agentes. Aquí se da más
   * separación entre la imagen de firma y el texto "Apellidos y nombres"
   * (que antes se superponían) y letras más grandes.
   */
  private _drawFirmasUv(
    doc: PDFKit.PDFDocument,
    y: number,
    d: AgentesQuimicosFichaPdfData,
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 3;
    const blockH = Math.min(110, Math.max(92, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const soma = d.firmas.find((f) => f.rol === 'soma' || f.rol === 'cliente');
    const monitorista = d.firmas.find((f) => f.rol === 'monitorista');

    const bloques = [
      {
        titulo: 'COLABORADOR',
        nombre: trabajador?.nombre ?? d.nombreColaborador,
        url: trabajador?.firmaImagenUrl,
      },
      {
        titulo: 'MONITORISTA',
        nombre: monitorista?.nombre ?? d.monitorista,
        url: monitorista?.firmaImagenUrl,
      },
      {
        titulo: 'JEFE SSOMAC / SUPERVISOR',
        nombre: soma?.nombre,
        url: soma?.firmaImagenUrl,
      },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 16).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7.5);
      doc.text(b.titulo, x + 3, y + 4, { width: colW - 6, align: 'center', lineBreak: false });

      const imgY = y + 20;
      const imgH = 38;
      if (b.url) {
        const imgPath = this._resolveUploadPath(b.url);
        if (existsSync(imgPath)) {
          try {
            doc.image(imgPath, x + 6, imgY, { width: colW - 12, height: imgH, fit: [colW - 12, imgH] });
          } catch {
            doc.moveTo(x + 6, imgY + imgH).lineTo(x + colW - 6, imgY + imgH).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + imgH).lineTo(x + colW - 6, imgY + imgH).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + imgH).lineTo(x + colW - 6, imgY + imgH).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(7.5);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 26, {
        width: colW - 8,
        lineBreak: false,
      });
      doc.font('Helvetica-Bold').fontSize(8);
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 14, {
        width: colW - 8,
        height: 11,
        ellipsis: true,
        lineBreak: false,
      });
    });

    return y + blockH;
  }

  private _drawPieRadiacionUv(doc: PDFKit.PDFDocument, pagina: number, total: number) {
    const pieTop = PAGE.h - PAGE.margin - UV_PIE_H;
    const startY = pieTop + 8;
    doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(6.5);
    const lines = [
      '*Las firmas en el presente registro da conformidad y veracidad de la actividad evaluada.',
      '*GLOBAL GROUP S.A.C no se responsabiliza por la omisión de información una vez validado el registro.',
    ];
    lines.forEach((line, i) => {
      doc.text(line, PAGE.margin, startY + i * 11, { width: USABLE_W, align: 'center', lineBreak: false });
    });
    doc.font('Helvetica').fontSize(6);
    doc.text(`Pág. ${pagina} de ${total}`, PAGE.margin, PAGE.h - PAGE.margin - 6, {
      width: USABLE_W,
      align: 'right',
      lineBreak: false,
    });
  }

  /* ── USO DE PANTALLAS DE VISUALIZACIÓN — 2 páginas ──────────────────── */

  private _renderUsoPantallasPagina1(doc: PDFKit.PDFDocument, d: UsoPantallasFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - USO DE PANTALLAS DE VISUALIZACIÓN", 16, d.codigoEvaluacion);
    y += 10;
    y = this._drawRow3Inline(doc, y, 'EMPRESA', d.empresa, 'SEDE', d.sede, 'FECHA', this._fmtDate(d.fechaCampo));
    y += 12;
    y = this._drawRow2StackedRight(
      doc,
      y,
      'PUESTO DE TRABAJO',
      d.puestoTrabajo ?? '—',
      'APELLIDOS Y NOMBRES DEL COLABORADOR',
      d.nombreColaborador ?? '—',
      'HORARIO DE TRABAJO',
      d.horarioTrabajo,
    );
    y = this._drawRow2StackedRight(
      doc,
      y,
      'ÁREA A LA QUE PERTENECE',
      d.area ?? '—',
      'ZONA DONDE LABORA',
      d.zonaLabora ?? '—',
      'REGISTRO / D.N.I.',
      d.dni ?? '—',
    );
    y += 18;
    y = this._drawTablaTareasPuestoFd(doc, y, d.tareasPuesto, [
      'N°',
      'PRINCIPALES TAREAS DEL PUESTO',
      'DURACIÓN DE LA TAREA',
    ]);
    y = this._drawCondicionesObservacionesPvd(
      doc,
      y,
      d.condicionesMobiliario || '—',
      d.observaciones || '—',
    );
    y += 10;
    y = this._drawTituloSeccion(doc, y, 'EVALUACIÓN ERGONÓMICA DE PUESTO DE TRABAJO');
    const { nextIndex } = this._drawTablaEvaluacionUsoPantallas(
      doc,
      y,
      d.evaluacion,
      PVD_PAGE_BOTTOM,
    );
    this._drawPaginaNumeroPvd(doc, 1, 2);
    return nextIndex;
  }

  private _renderUsoPantallasPagina2(
    doc: PDFKit.PDFDocument,
    d: UsoPantallasFichaPdfData,
    startIndex = 0,
  ) {
    // Las firmas quedan ancladas al fondo, a 10 pt del pie de página.
    const pieTop = PAGE.h - PAGE.margin - PIE_PAGINA2_H;
    const firmasY = pieTop - FD_FIRMAS_H - PVD_FIRMAS_PIE_GAP;

    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento, this._globalGroupLogoPath() ?? undefined, "FICHA DE CAMPO - USO DE PANTALLAS DE VISUALIZACIÓN");
    y += 4;
    y = this._drawTituloSeccion(doc, y, 'EVALUACIÓN ERGONÓMICA DE PUESTO DE TRABAJO');
    this._drawTablaEvaluacionUsoPantallas(doc, y, d.evaluacion, firmasY - 6, startIndex);
    this._drawFirmasUsoPantallas(doc, firmasY, d);
    this._drawPiePagina2(doc, d);
    this._drawPaginaNumeroPvd(doc, 2, 2);
  }

  /**
   * Bloque 50/50 "CONDICIONES DE MOBILIARIO (detallar)" + "OBSERVACIONES",
   * pegado a la tabla de tareas del puesto (sin separación), como en el formato en papel.
   */
  private _drawCondicionesObservacionesPvd(
    doc: PDFKit.PDFDocument,
    y: number,
    condiciones: string,
    observaciones: string,
    valueH = 34,
  ): number {
    const colW = USABLE_W / 2;
    const labelH = 14;
    const pad = 4;
    const totalH = labelH + valueH;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, labelH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, totalH).stroke();
    doc.moveTo(PAGE.margin, y + labelH).lineTo(PAGE.margin + USABLE_W, y + labelH).stroke(COLORS.border);
    doc.moveTo(PAGE.margin + colW, y).lineTo(PAGE.margin + colW, y + totalH).stroke(COLORS.border);

    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text('CONDICIONES DE MOBILIARIO (detallar)', PAGE.margin + pad, y + 4, {
      width: colW - pad * 2,
      align: 'center',
      lineBreak: false,
    });
    doc.text('OBSERVACIONES', PAGE.margin + colW + pad, y + 4, {
      width: colW - pad * 2,
      align: 'center',
      lineBreak: false,
    });

    doc.font('Helvetica').fontSize(7);
    [condiciones, observaciones].forEach((valor, i) => {
      const x = PAGE.margin + i * colW;
      doc.save();
      doc.rect(x + 1, y + labelH + 1, colW - 2, valueH - 2).clip();
      doc.fillColor(COLORS.text).text(valor, x + pad, y + labelH + 3, {
        width: colW - pad * 2,
        height: valueH - 5,
        lineBreak: true,
      });
      doc.restore();
    });

    return y + totalH;
  }

  private _drawPaginaNumeroPvd(doc: PDFKit.PDFDocument, pagina: number, total: number): void {
    doc.font('Helvetica').fontSize(6).fillColor(COLORS.muted);
    doc.text(`Pág. ${pagina} de ${total}`, PAGE.margin, PAGE.h - PAGE.margin - 6, {
      width: USABLE_W,
      height: 10,
      align: 'right',
      lineBreak: false,
    });
  }

  /**
   * Aplana categorías e ítems en una sola lista de filas para poder repartir
   * la tabla entre la hoja 1 y la hoja 2 sin cortar información.
   */
  private _filasEvaluacionUsoPantallas(
    evaluacion: UsoPantallasFichaPdfData['evaluacion'],
  ): FilaEvaluacionPvd[] {
    const filas: FilaEvaluacionPvd[] = [];
    for (const cat of evaluacion) {
      filas.push({ tipo: 'categoria', texto: cat.categoria.toUpperCase() });
      cat.items.forEach((item, i) => {
        filas.push({
          tipo: 'item',
          numero: `${i + 1}.`,
          texto: item.texto,
          respuesta: item.respuesta,
          observacion: item.observacion,
        });
      });
    }
    return filas;
  }

  /**
   * Dibuja la tabla de evaluación ergonómica desde `startIndex`, hasta donde
   * quepa antes de `maxBottom`. Devuelve el índice de la primera fila que no
   * entró (para continuar en la hoja siguiente) y la Y final de la tabla.
   */
  private _drawTablaEvaluacionUsoPantallas(
    doc: PDFKit.PDFDocument,
    y: number,
    evaluacion: UsoPantallasFichaPdfData['evaluacion'],
    maxBottom: number,
    startIndex = 0,
  ): { nextIndex: number; endY: number } {
    const consW = USABLE_W * 0.58;
    const obsW = USABLE_W * 0.26;
    const markW = (USABLE_W - consW - obsW) / 2;
    const catH = 14;
    const pad = 4;
    const numW = 13;
    const markSize = 8;
    const textW = consW - pad * 2 - numW;

    const filas = this._filasEvaluacionUsoPantallas(evaluacion);

    // No hay fila de encabezado suelta: la banda de cada categoría hace de
    // cabecera y repite SÍ / NO / OBSERVACIONES, como el formato en papel.
    let currentY = y;
    let idx = startIndex;

    while (idx < filas.length) {
      const fila = filas[idx];
      const alturaFila = (f: FilaEvaluacionPvd): number => {
        if (f.tipo === 'categoria') return catH;
        doc.font('Helvetica').fontSize(6.5);
        return Math.max(13, doc.heightOfString(f.texto, { width: textW }) + 4);
      };
      const rowH = alturaFila(fila);
      // Las categorías no se parten entre hojas: si el bloque completo
      // (cabecera + ítems) no entra en lo que queda, pasa a la hoja siguiente.
      if (fila.tipo === 'categoria' && currentY > y) {
        let bloqueH = rowH;
        for (let j = idx + 1; j < filas.length && filas[j].tipo === 'item'; j++) {
          bloqueH += alturaFila(filas[j]);
        }
        if (currentY + bloqueH > maxBottom) break;
      }
      if (currentY + rowH > maxBottom) break;

      if (currentY > y) {
        doc.strokeColor(COLORS.border).moveTo(PAGE.margin, currentY).lineTo(PAGE.margin + USABLE_W, currentY).stroke();
      }
      if (fila.tipo === 'categoria') {
        doc.fillColor(COLORS.headerBg).rect(PAGE.margin + 1, currentY + 0.5, USABLE_W - 2, rowH - 1).fill();
      }
      doc.strokeColor(COLORS.border);
      [consW, consW + markW, consW + markW * 2].forEach((offset) => {
        doc.moveTo(PAGE.margin + offset, currentY).lineTo(PAGE.margin + offset, currentY + rowH).stroke();
      });

      if (fila.tipo === 'categoria') {
        doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
        const celdas: Array<[string, number, number]> = [
          [fila.texto, 0, consW],
          ['SÍ', consW, markW],
          ['NO', consW + markW, markW],
          ['OBSERVACIONES', consW + markW * 2, obsW],
        ];
        celdas.forEach(([texto, offset, ancho]) => {
          doc.text(texto, PAGE.margin + offset + pad, currentY + (rowH - 6.5) / 2, {
            width: ancho - pad * 2,
            align: 'center',
            lineBreak: false,
          });
        });
      } else {
        doc.fillColor(COLORS.text).font('Helvetica').fontSize(6.5);
        doc.text(fila.numero, PAGE.margin + pad, currentY + 2, { width: numW - 2, lineBreak: false });
        doc.save();
        doc.rect(PAGE.margin + pad + numW, currentY + 1, textW, rowH - 2).clip();
        doc.text(fila.texto, PAGE.margin + pad + numW, currentY + 2, {
          width: textW,
          height: rowH - 4,
          lineBreak: true,
        });
        doc.restore();

        const markXSi = PAGE.margin + consW + (markW - markSize) / 2;
        const markXNo = PAGE.margin + consW + markW + (markW - markSize) / 2;
        const markY = currentY + (rowH - markSize) / 2;
        this._drawFactorMarkSymbol(doc, markXSi, markY, fila.respuesta === 'si' ? 'si' : null, markSize);
        this._drawFactorMarkSymbol(doc, markXNo, markY, fila.respuesta === 'no' ? 'no' : null, markSize);

        doc.fillColor(COLORS.text).font('Helvetica').fontSize(6.5);
        doc.save();
        doc.rect(PAGE.margin + consW + markW * 2 + pad, currentY + 1, obsW - pad * 2, rowH - 2).clip();
        doc.text(fila.observacion || '', PAGE.margin + consW + markW * 2 + pad, currentY + 2, {
          width: obsW - pad * 2,
          height: rowH - 4,
          lineBreak: true,
        });
        doc.restore();
      }

      currentY += rowH;
      idx += 1;
    }

    doc.strokeColor(COLORS.border);
    doc.rect(PAGE.margin, y, USABLE_W, currentY - y).stroke();

    return { nextIndex: idx, endY: currentY };
  }

  private _drawFirmasUsoPantallas(
    doc: PDFKit.PDFDocument,
    y: number,
    d: UsoPantallasFichaPdfData,
  ): number {
    const adaptado = {
      nombreColaborador: d.nombreColaborador,
      monitorista: d.monitorista,
      firmas: d.firmas,
    } as unknown as AgentesQuimicosFichaPdfData;
    return this._drawFirmasTresFd(doc, y, adaptado, y + FD_FIRMAS_H, undefined, false, false, 'PROYECTISTA', 'CLIENTE', 'cliente');
  }
}
