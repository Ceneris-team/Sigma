import { consultarDetectores, guardarDetector, actualizarDetectoresImportados, eventosDetectoresExcel, type EventoDetector, type EntradaDetector, type Detector } from './detectores';
import { rangoFlota, sqlFlota, motivosFlota, type ParamsFlota, type FlotaGases, type DetectorFlota } from './flota-gases';
import { evaluarCalidad, revisarCadencia, CalidadMedicion, RevisionCadencia, STEL_COBERTURA_MIN, TWA_COBERTURA_MIN, stelConfiable, twaConfiable } from './calidad-medicion';
export { STEL_COBERTURA_MIN, TWA_COBERTURA_MIN, stelConfiable, twaConfiable } from './calidad-medicion';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, type OnApplicationBootstrap } from '@nestjs/common';
import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import { createHash } from 'crypto';
import * as schema from '../../db/schema';
import {
  gasAlarmaJustificaciones,
  gasArchivosOriginales,
  gasImportaciones,
  gasJustificaciones,
  gasLecturaFuentes,
  gasLecturas,
  gasRegistroSeguridad,
  gasUmbrales,
} from '../../db/schema/monitoreo';
import { programas } from '../../db/schema/proyectos';
import { auditoriaAcciones, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { programaActual } from '../../common/programa-contexto';
import { cellText, normalizarTexto } from '../../common/excel/excel-parsing.util';
import { DetectoresImportacion, serieDetector, type EleccionDetector, type DetectorNuevo } from './detectores-importacion';
import { prepararOriginal, verificarOriginal } from './archivo-original';

type ArchivoLeido = ResultadoParseo & { esCsv: boolean; detectoresNuevos?: DetectorNuevo[];
  archivoOriginal: ReturnType<typeof prepararOriginal> };
const ACCION_ELIMINAR_IMPORTACION = 'gas_importacion.eliminar';

/**
 * Módulo "Análisis de datos" (proyecto Minsur): seguimiento en el tiempo de las
 * lecturas de detectores de gases. Dos orígenes:
 * - Blackline: Excel largo (una fila por lectura: Sensor Type / Date/Time /
 *   Device ID / Sensor Reading / Units), una lectura cada 5 min.
 * - Crowcon: CSV ancho (Time + una columna por gas "O2 (%vol)", "PID (ppm)"),
 *   una lectura por minuto; el detector se selecciona del catálogo al importar.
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

// ── Tipos que viajan al frontend ──────────────────────────────────────────────

/**
 * Los tres niveles con los que se lee una serie, tal como los define
 * SSOst0026 §6.1.5.A ("Valores para el ajuste de la alarma"):
 *
 * - `limiteInferior` / `limiteSuperior`: la **alarma baja**, el punto de
 *   ajuste donde hay que actuar. Los gases tóxicos solo tienen techo; el O₂
 *   tiene los dos, porque se puede estar fuera por deficiencia y por
 *   atmósfera enriquecida.
 * - `evacuacion`: la **alarma alta**, donde se retira a quien no lleva EPP
 *   para permanecer en el área. El estándar no le da valor al O₂.
 * - `holgura`: un aviso antes del punto de ajuste. No sale de la norma; lo
 *   pidió el ingeniero para ver venir la excedencia.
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
  umbralCambio: number;
  /** HU-12: lecturas por debajo de -toleranciaDeriva cuentan como deriva de cero. */
  toleranciaDeriva: number;
  /** De dónde salen los valores sembrados, para poder citarlos. */
  fuenteNorma: string | null;
  /** Lo que trae el export del detector, para comparar. Nunca se aplica solo. */
  equipo: UmbralEquipo | null;
  /**
   * La tabla del estándar para este gas tal como la trae la norma, aunque el
   * ingeniero haya cambiado los vigentes: para enseñarla al lado y poder
   * volver a ella. `null` si el gas no está en el estándar.
   */
  norma: UmbralNorma | null;
}

/** Los valores normativos de un gas según `UMBRALES_REFERENCIA`. */
export interface UmbralNorma {
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  stel: number | null;
  twa: number | null;
  fuente: string;
}

/**
 * Límites tal como vienen en el export de Blackline. Se guardan aparte de los
 * vigentes porque no son lo mismo: sus "Low/High Limit" son límites de
 * exposición mal etiquetados —el "High" coincide exactamente con el "TWA
 * Limit"— y adoptarlos como setpoints de alarma le pondría a O₂ un mínimo de
 * 25 %vol. El ingeniero los ve al lado de los suyos y decide cuál copia.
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
export type OrigenLecturas = 'blackline' | 'crowcon';

/**
 * Cuál de los exports de la consola es el archivo. No es una etiqueta
 * decorativa: decide si sus filas entran como serie y qué aporta al conjunto.
 * Se reconoce por las columnas, nunca por el nombre — "PROMEDIO", "STEL" y
 * "TWA" no son nombres de Blackline sino los que alguien escribió al armar el
 * pivot en la consola, y cambian entre operadores.
 */
export type TipoExport = 'device-log' | 'device-report' | 'largo' | 'pivot-promedio' | 'pivot-twa' | 'crowcon' | 'desconocido';

/** Qué cubre cada tipo de export. Es lo que el checklist compara. */
export type AporteExport = 'lecturas' | 'eventos' | 'exposicion' | 'limites';

/**
 * Qué aporta cada export, medido sobre la jornada del 2026-08-24 (ver
 * drizzle/0083). Ninguno es prescindible del todo y ninguno basta solo:
 * DeviceLog trae el stream más completo pero le faltan 62 lecturas que solo
 * están en el Device Report, y el STEL/TWA por lectura solo lo trae el largo.
 */
const APORTES: Record<TipoExport, AporteExport[]> = {
  'device-log': ['lecturas', 'eventos'],
  'device-report': ['lecturas', 'eventos'],
  largo: ['lecturas', 'exposicion'],
  'pivot-promedio': ['limites'],
  'pivot-twa': ['limites'],
  crowcon: ['lecturas'],
  desconocido: [],
};

/**
 * Los tres exports de Blackline que arman el gráfico. Ninguno basta solo: el
 * Device Log deja tramos de 10 a 30 min sin filas que el largo (STEL.xlsx)
 * cubre cada 5 min, el largo no trae las alarmas con su hora exacta y solo el
 * Device Report trae el Gas bump. Importar uno sin los otros dibujó huecos que
 * no existieron en la jornada del 2026-08-24; por eso se exigen juntos, por
 * equipo, y el lote se rechaza entero si falta alguno.
 */
export const EXPORTS_OBLIGATORIOS_BLACKLINE: readonly TipoExport[] = ['largo', 'device-log', 'device-report'];

const NOMBRE_OBLIGATORIO: Partial<Record<TipoExport, string>> = {
  largo: 'STEL (STEL.xlsx)',
  'device-log': 'Device Log (DeviceLog.xlsx)',
  'device-report': 'Device Report (DATA <n.º de serie>.xlsx)',
};

/**
 * Qué obligatorio le falta a cada equipo de Blackline del lote. Un Crowcon no
 * cuenta (es un solo CSV) y los pivots tampoco dan equipo: solo traen límites.
 * Si el lote es solo pivots, falta todo sin equipo al que atribuirlo.
 */
export function faltantesBlackline(
  archivos: Array<{ tipo: TipoExport; equipos: string[] }>,
): Array<{ equipo: string | null; faltan: TipoExport[] }> {
  const blackline = archivos.filter((a) => a.tipo !== 'crowcon' && a.tipo !== 'desconocido');
  if (blackline.length === 0) return [];
  const conSerie = blackline.filter((a) => EXPORTS_OBLIGATORIOS_BLACKLINE.includes(a.tipo));
  const equipos = [...new Set(conSerie.flatMap((a) => a.equipos))].sort();
  if (equipos.length === 0) return [{ equipo: null, faltan: [...EXPORTS_OBLIGATORIOS_BLACKLINE] }];
  return equipos
    .map((equipo) => ({
      equipo,
      faltan: EXPORTS_OBLIGATORIOS_BLACKLINE.filter((t) => !conSerie.some((a) => a.tipo === t && a.equipos.includes(equipo))),
    }))
    .filter((e) => e.faltan.length > 0);
}

function mensajeFaltantes(faltantes: Array<{ equipo: string | null; faltan: TipoExport[] }>): string {
  const partes = faltantes.map(({ equipo, faltan }) => {
    const nombres = faltan.map((t) => NOMBRE_OBLIGATORIO[t] ?? t).join(', ');
    return equipo ? `al equipo ${equipo} le falta ${nombres}` : `faltan ${nombres}`;
  });
  return (
    `No se importó nada: ${partes.join('; ')}. De Blackline se suben juntos el STEL, el Device Log y el Device Report de cada equipo; ` +
    'por separado el gráfico muestra huecos que no existieron o cuenta la prueba con gas como exposición. PROMEDIO y TWA son opcionales.'
  );
}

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

/** Una combinación equipo + gas con datos. */
export interface SerieDisponible {
  equipo: string;
  origen: OrigenLecturas;
  usuario: string | null;
  gas: string;
  unidad: string;
  lecturas: number;
  desde: string;
  hasta: string;
  /** Lecturas < 0: señal de deriva de cero del sensor. */
  negativas: number;
}

export interface Resumen {
  importaciones: Importacion[];
  series: SerieDisponible[];
  umbrales: Umbral[];
}

export interface HoraAgregada {
  /** Inicio de la hora, wall-clock del detector: `YYYY-MM-DDTHH:00:00`. */
  hora: string;
  /** Lecturas crudas dentro de la hora. */
  lecturas: number;
  /** Intervalos de 5 min con dato (de `PUNTOS_POR_HORA`). */
  intervalos: number;
  /** `intervalos × CADENCIA_MIN`. */
  coberturaMin: number;
  /** Hora de reloj de la primera y la última lectura de la hora (`HH:MM`). */
  primeraLectura: string | null;
  ultimaLectura: string | null;
  minimo: number | null;
  promedio: number | null;
  maximo: number | null;
  /** promedio − promedio de la hora previa CON datos (null en la primera). */
  cambio: number | null;
  /** Horas transcurridas desde la hora previa con datos (1 = contigua). */
  horasDesdeAnterior: number | null;
  /** La hora llegó al punto de ajuste o lo pasó (tocarlo ya cuenta). */
  fueraLimite: boolean;
  inflexion: boolean;
  /** Nota de lo ocurrido en la hora, registrada desde la tabla (null si no hay). */
  justificacion: string | null;
}

export interface GuardarJustificacionInput {
  equipo: string;
  gas: string;
  hora: string;
  texto: string;
}

export interface Justificacion {
  equipo: string;
  gas: string;
  hora: string;
  texto: string | null;
}

export interface EstadoGas {
  gas: string;
  unidad: string;
  horasConDatos: number;
  horasFuera: number;
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
}

/**
 * Justificación de una alarma concreta. La alarma se identifica por dónde
 * empezó —gas, nivel, sentido e instante de la primera lectura que cruzó—,
 * que es lo único estable: el tramo se recalcula en cada consulta.
 */
export interface GuardarJustificacionAlarmaInput {
  equipo: string;
  gas: string;
  nivel: 'alta' | 'baja';
  sentido: 'sobre' | 'bajo';
  /** `YYYY-MM-DDTHH:mm:ss`. */
  inicio: string;
  texto: string;
}

export interface JustificacionAlarma {
  equipo: string;
  gas: string;
  nivel: 'alta' | 'baja';
  sentido: 'sobre' | 'bajo';
  inicio: string;
  texto: string | null;
}

export interface Exposicion {
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
  /** Los 15 min con mayor media móvil ponderada por tiempo; `inicio` es su comienzo. */
  stel: { valor: number; inicio: string; coberturaMin: number; confiable: boolean } | null;
  /** Día de mayor exposición: promedio de sus intervalos con dato. */
  twa: { valor: number; fecha: string; coberturaMin: number; confiable: boolean } | null;
  /** Si el gas se evalúa por exposición (TWA/STEL) o por instantáneo (O₂, LEL). */
  aplicaExposicion: boolean;
  lecturas: number;
  negativas: number;
  coberturaMin: number;
  /** Minutos entre la primera y la última lectura. */
  periodoMin: number;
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

export interface FilaJornadaExposicion {
  fecha: string; inicio: string; fin: string; lecturas: number;
  dosis: number; jornada_min: number; cobertura_min: number; cadencia_min: number | null;
}

export interface Serie {
  detector?: Detector | null;
  /** Día calendario local del detector; nunca se suman días para formar un turno. */
  jornadas: JornadaExposicion[];
  calidad: CalidadMedicion;
  equipo: string;
  origen: OrigenLecturas;
  gas: string;
  unidad: string;
  umbral: Umbral;
  /**
   * Intervalo de la malla de análisis (min), no el del detector: Blackline
   * reporta cada 5 min y Crowcon cada minuto, pero los dos se llevan a la
   * misma malla para que las horas sean comparables entre orígenes.
   */
  cadenciaMin: number;
  puntosPorHora: number;
  horas: HoraAgregada[];
  exposicion: Exposicion;
  /**
   * Serie remuestreada a la malla de `cadenciaMin`: un bloque por intervalo
   * entre el primero y el último con dato, con `v` a `null` donde no hubo
   * lectura.
   */
  intervalos: BloqueMalla[];
  /**
   * Lecturas crudas `[fechaLocal, valor]`. Pasado `MAX_PUNTOS` se recortan,
   * pero siempre quedan los extremos de cada tramo y las que cruzan un límite.
   */
  puntos: Array<[string, number]>;
  puntosTotales: number;
  /**
   * Media móvil de 15 min alineada con `puntos`. Para los gases que se evalúan
   * por exposición es el STEL; para O₂ y LEL, que se evalúan por instantáneo,
   * es solo el suavizado que deja ver la tendencia bajo el ruido.
   */
  media15: Array<[string, number]>;
  /**
   * Tercer trazo: cómo se acumula la jornada. `twa` = dosis acumulada
   * repartida sobre `jornadaHoras`; `minimo`/`maximo` = el peor valor visto
   * hasta ese instante, que es lo que importa en O₂ y LEL.
   */
  acumulado: Array<[string, number]>;
  tipoAcumulado: 'twa' | 'minimo' | 'maximo';
  /** Lo que de verdad duró el periodo medido, en minutos y sin redondear. */
  jornadaMin: number;
  /** Horas de la jornada del TWA tal cual vienen en el Excel, de la primera a la última lectura. */
  jornadaHoras: number;
  /** Horas entre las que se dividió la dosis: `jornadaHoras`, pero nunca menos de 8 (`horasReparto`). */
  horasReparto: number;
  /** Factor de Brief & Scala aplicado al límite de TWA; 1 = sin ajustar. */
  factorJornada: number;
  /** El TWA configurado para el programa, antes de ajustarlo al turno. `umbral.twa` ya va ajustado. */
  twaNorma: number | null;
  /** Eventos del export (alarma, calibración, encendido) para marcar el gráfico. */
  eventos: Array<{ t: string; evento: string; valor: number; esPrueba: boolean }>;
  /**
   * Tramos donde el detector bajó a cadencia alta (≤ 15 s entre lecturas):
   * mientras un gas está cerca de su límite —en la jornada de referencia, el O₂
   * en 19.9 o menos—, no por moverse. Es donde el gráfico tiene detalle real y
   * fuera de ellos solo hay un punto cada ~5 min.
   */
  rafagas: Array<{ inicio: string; fin: string; lecturas: number }>;
  /**
   * Tramos de más de `HUECO_MIN` sin ninguna lectura, entre la última antes
   * del silencio y la primera después. `apagado` = el tramo empieza con el
   * "Logged off" del equipo; si no, estuvo encendido y no grabó.
   */
  huecos: Array<{ inicio: string; fin: string; minutos: number; apagado: boolean }>;
  /**
   * Huecos de un archivo que otro archivo sí cubre, así que en la serie
   * combinada no hay hueco. Caso típico: el Device Log solo graba cada 20-30
   * min en tramos que el STEL.xlsx cubre cada 5 min. La pantalla lo aclara
   * para que nadie abra un archivo suelto y crea que faltan datos.
   */
  huecosCubiertos: Array<{ archivo: string; inicio: string; fin: string; minutos: number; cubiertoPor: string[] }>;
  /** Qué aportó cada archivo importado a esta serie. */
  fuentes: FuenteSerie[];
  /** Una curva de lecturas crudas por archivo. `null` si no se pidió comparar. */
  comparacion: CurvaFuente[] | null;
}

/**
 * Presencia de un archivo en una serie (equipo + gas + rango). Los 5 exports
 * de Blackline describen el mismo stream con distinto detalle, así que lo
 * interesante no es cuántas lecturas trae cada uno sino cuáles trae **solo
 * él** y con qué finura las muestrea.
 */
export interface FuenteSerie {
  importacionId: string;
  nombreArchivo: string;
  origen: OrigenLecturas;
  /** Lecturas de esta serie que el archivo contiene. */
  lecturas: number;
  /** Las que no están en ningún otro archivo: lo que se perdería al borrarlo. */
  exclusivas: number;
  desde: string | null;
  hasta: string | null;
  /**
   * Mediana del salto entre lecturas consecutivas del archivo, en segundos.
   * Separa a los que conservan las ráfagas (10 s) de los que las aplastan: el
   * pivot por minuto de PROMEDIO.xlsx da 60 s midiendo lo mismo.
   */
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
  /** Añade una curva por archivo de origen para contrastarlos entre sí. */
  comparar?: boolean;
}

// ── Seguridad: lo que registra la persona, no el detector ────────────────────

/**
 * Una alarma: el tramo continuo en que un gas estuvo cruzando un nivel de
 * SSOst0026 §6.1.5.A. `nivel` es el del estándar —`alta` es el de evacuación y
 * `baja` el punto de ajuste donde hay que actuar—; `sentido` hace falta por el
 * O₂, que se sale por deficiencia: ahí el valor que importa es el mínimo.
 *
 * Es el hecho que el informe tiene que sustentar, y por eso viaja con sus dos
 * horas exactas y no con una sola. Antes esta pantalla agrupaba por día: si el
 * detector alarmaba a las 06:39 y otra vez a las 14:10, se veía una sola línea
 * con la hora de la primera, y la segunda no existía para quien leía el
 * informe. Si el gas vuelve a rango y sale de nuevo son dos alarmas (HU-02),
 * aunque entre una y otra pasen segundos.
 */
export interface EpisodioAlarma {
  gas: string;
  unidad: string;
  nivel: 'alta' | 'baja';
  sentido: 'sobre' | 'bajo';
  umbral: number;
  /**
   * Primera lectura que cruzó y primera que ya volvió, `YYYY-MM-DDTHH:mm:ss`.
   * Con segundos porque el detector baja a una lectura cada 10 s mientras
   * suena: la alarma del 2026-08-24 va de 06:39:14 a 06:39:28, el instante en
   * que el propio detector anotó "High threshold ended".
   */
  inicio: string;
  fin: string;
  /** Qué tan seguro es `fin` (ver `CierreAlarma`). */
  cierre: CierreAlarma;
  /** Segundos de `inicio` a `fin`: con cierre `aproximado` es un máximo y con `sin-lectura` un mínimo. */
  duracionSeg: number;
  lecturas: number;
  /** El peor valor del tramo y el instante exacto en que se midió. */
  pico: number;
  picoEn: string;
  /**
   * Lo que el propio detector grabó de principio a fin del tramo, en orden y
   * sin repetir —"High threshold detected", "Peak reading", "High threshold
   * ended"—. Sirve para contrastar: si el tramo está aquí
   * porque cruzó un umbral configurado en la plataforma pero el detector no
   * anotó nada, es que el equipo lleva otro punto de ajuste que el declarado.
   */
  eventos: string[];
  /** Lo escrito para esta alarma; `null` = sin justificar. */
  justificacion: string | null;
}

/**
 * Un bloque de la malla de análisis de `cadenciaMin`.
 *
 * No basta con el promedio. El detector no muestrea cada 5 min: ese es el
 * ritmo del envío en reposo, y durante una alarma baja a una lectura cada
 * 10 s. Un cruce de límite puede durar menos que el bloque que lo contiene —el
 * 2026-08-24, catorce segundos de O₂ a 19.5 %vol dentro del bloque de las
 * 06:35, cuyo promedio es 19.74— y promediando desaparece. Por eso viajan
 * también la lectura más baja y la más alta del bloque con su instante exacto:
 * son las que deciden si el bloque se marca fuera de límite y las que el
 * tooltip enseña al lado del promedio.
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

/** Lo registrado a mano para una jornada (equipo + día). */
export interface RegistroSeguridad {
  version: number;
  estado: 'borrador' | 'cerrada';
  cerradoEn: string | null;
  /** `HH:MM`; el archivo da la primera lectura, esto es la jornada declarada. */
  horaInicio: string | null;
  horaFin: string | null;
  /**
   * Quién llevó puesto el detector. Es el dato que cierra la jornada: en Cerro
   * Verde el equipo lo lleva el propio trabajador y nadie lo acompaña, así que
   * `acompanante` no sirve para identificar a la persona monitoreada.
   */
  monitorista: string | null;
  /** Quién acompañó el monitoreo (§6.1.4.D), si acompañó alguien. */
  acompanante: string | null;
  evacuacion: boolean;
  evacuacionHora: string | null;
  comunicadoA: string | null;
  comunicacionHora: string | null;
  observaciones: string | null;
  actualizadoEn: string;
}

/** Un día de monitoreo de un equipo: lo medido, lo registrado y lo que falta. */
export interface JornadaSeguridad {
  calidadPorGas: Array<{ gas: string; calidad: CalidadMedicion }>;
  /** `YYYY-MM-DD`. */
  fecha: string;
  gases: string[];
  lecturas: number;
  /** Primera y última lectura del archivo (`HH:MM`), que no son la jornada. */
  primeraLectura: string;
  ultimaLectura: string;
  /** `null` mientras nadie haya registrado nada de ese día. */
  registro: RegistroSeguridad | null;
  /**
   * Alarmas del día, en orden de hora: las de nivel `alta` obligan a registrar
   * la evacuación, y todas hay que justificarlas para el informe. Una alarma
   * que empieza antes de medianoche y termina después cuenta en el día en que
   * empezó.
   */
  alarmas: EpisodioAlarma[];
}

export interface ParamsSeguridad {
  equipo: string;
  desde?: string;
  hasta?: string;
}

/**
 * Rango de la consulta de alarmas de HU-02. Los dos extremos son obligatorios
 * y llevan hora (`YYYY-MM-DDTHH:mm[:ss]`): el bloque lo elige la persona —15
 * min, 30 min, 1 h o el que escriba— y un día entero no es un bloque.
 * `hasta` es el fin del bloque y no se incluye: 10:00–11:00 va de las
 * 10:00:00 a las 10:59:59.
 */
export interface ParamsAlarmasRango {
  equipo: string;
  desde: string;
  hasta: string;
  /** Un solo gas; sin él, todos los del equipo. */
  gas?: string;
}

/** Los niveles contra los que se decide cada alarma, para nombrar el límite violado. */
export type LimitesAlarmaGas = Pick<Umbral, 'gas' | 'unidad' | 'limiteInferior' | 'limiteSuperior' | 'evacuacion' | 'fuenteNorma'>;

/**
 * Las alarmas que tocan un rango horario (HU-02): cada tramo continuo fuera de
 * límite, con sus horas al segundo, su pico y el límite que cruzó. Son los
 * mismos episodios que el Registro de la jornada y el PDF (`sqlAlarmas`), solo
 * que recortados al rango en lugar de agrupados por día.
 */
export interface AlarmasRango {
  /** El rango ya normalizado, `YYYY-MM-DDTHH:mm:ss`; `hasta` es excluyente (fin del bloque). */
  desde: string;
  hasta: string;
  /** Límites vigentes de los gases con lecturas en el rango. */
  limites: LimitesAlarmaGas[];
  /**
   * En orden de inicio. Entra toda alarma que pase por el rango aunque haya
   * empezado antes o termine después, con sus horas reales y no cortadas al
   * borde: quien cuente por bloque debe hacerlo por `inicio`, igual que la
   * jornada cuenta la alarma en el día en que empezó.
   */
  alarmas: EpisodioAlarma[];
  /** `true` si se alcanzó `MAX_ALARMAS_RANGO` y faltan alarmas en la lista. */
  truncado: boolean;
}

export interface GuardarRegistroSeguridadInput extends Partial<Pick<RegistroSeguridad,
  'horaInicio' | 'horaFin' | 'monitorista' | 'acompanante' | 'evacuacion' |
  'evacuacionHora' | 'comunicadoA' | 'comunicacionHora' | 'observaciones'>> {
  equipo: string;
  fecha: string;
  estado?: 'borrador' | 'cerrada';
  version?: number | null;
}

/** Acción con la que se audita un cambio de los límites vigentes (HU-17). */
const ACCION_UMBRAL = 'gas_umbral.actualizar';

/** Los límites que se pueden editar. Los del equipo (`*_equipo`) salen del archivo y no se tocan. */
const CAMPOS_UMBRAL_EDITABLES = [
  'limiteInferior',
  'limiteSuperior',
  'evacuacion',
  'holgura',
  'stel',
  'twa',
  'umbralCambio',
  'toleranciaDeriva',
] as const;
type CampoUmbralEditable = (typeof CAMPOS_UMBRAL_EDITABLES)[number];
type ValoresUmbral = Record<CampoUmbralEditable, number | null>;

/** Un cambio de los límites vigentes de un gas: quién, cuándo y qué campo pasó de cuánto a cuánto. */
export interface CambioUmbral {
  fecha: string;
  usuario: string | null;
  cambios: Array<{ campo: CampoUmbralEditable; antes: number | null; despues: number | null }>;
  cambioFuente: { antes: string | null; despues: string | null } | null;
}

/** HU-12: un cambio de configuración en el historial de la pantalla de Configuración. */
export interface CambioConfiguracionGas extends CambioUmbral {
  gas: string;
}

/** HU-12: deriva de cero de una serie (equipo y gas) en el rango consultado. */
export interface DerivaCeroSerie {
  equipo: string;
  gas: string;
  unidad: string;
  /** Tolerancia vigente del gas: cuenta como deriva lo que baja de -tolerancia. */
  tolerancia: number;
  lecturas: number;
  /** Lecturas bajo cero, con o sin tolerancia. */
  negativas: number;
  /** Lecturas bajo -tolerancia: la deriva que se marca. */
  conDeriva: number;
  minimo: { valor: number; hora: string } | null;
}

/** Cambios que devuelve el historial de Configuración: suficiente para meses de ajustes. */
const LIMITE_HISTORIAL_CONFIGURACION = 200;

/** Un registro de auditoría de `gas_umbral.actualizar` como cambio legible. */
function cambioUmbralDesde(f: {
  fecha: string | Date;
  antes: unknown;
  despues: unknown;
  nombres: string | null;
  apellidos: string | null;
}): CambioUmbral {
  const antes = (f.antes ?? {}) as Partial<ValoresUmbral> & {
    fuenteNorma?: string | null;
  };
  const despues = (f.despues ?? {}) as Partial<ValoresUmbral> & {
    fuenteNorma?: string | null;
  };
  return {
    fecha: new Date(f.fecha).toISOString(),
    usuario: f.nombres ? `${f.nombres} ${f.apellidos ?? ''}`.trim() : null,
    cambios: CAMPOS_UMBRAL_EDITABLES.filter(
      (c) => (antes[c] ?? null) !== (despues[c] ?? null),
    ).map((c) => ({
      campo: c,
      antes: antes[c] ?? null,
      despues: despues[c] ?? null,
    })),
    cambioFuente:
      (antes.fuenteNorma ?? null) === (despues.fuenteNorma ?? null)
        ? null
        : {
            antes: antes.fuenteNorma ?? null,
            despues: despues.fuenteNorma ?? null,
          },
  };
}

export interface GuardarUmbralInput {
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  holgura: number | null;
  stel: number | null;
  twa: number | null;
  umbralCambio: number;
  /** Sin enviarlo se conserva la tolerancia guardada. */
  toleranciaDeriva?: number | null;
  fuenteNorma?: string | null;
}

/**
 * Serie del archivo recién importado cuyas lecturas salieron de los límites
 * vigentes del gas. Se calcula sobre las filas del archivo (incluidas las que
 * ya estaban) para que la alerta salga aunque se reimporte.
 */
export interface AlertaImportacion {
  equipo: string;
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  /** Lecturas por debajo del límite inferior. */
  bajoLimite: number;
  /** Lecturas por encima del límite superior. */
  sobreLimite: number;
  minimo: { valor: number; hora: string };
  maximo: { valor: number; hora: string };
  /** Primera y última lectura fuera de límite. */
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

/**
 * Resultado de subir varios archivos de una vez. Los cinco exports de una
 * jornada describen el mismo turno: se procesan juntos para dar un solo aviso
 * de excedencias en vez de cinco ventanas seguidas con el mismo hallazgo.
 */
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
  /** null si el archivo se rechazó; entonces `error` dice por qué. */
  importacion: Importacion | null;
  tipoExport: TipoExport;
  nota: string | null;
  error: string | null;
}

/**
 * Qué cubre lo importado hasta ahora y qué falta. Es informativo, nunca
 * bloquea: quien solo tiene dos de los cinco exports tiene que poder trabajar
 * con ellos, pero sabiendo qué se está perdiendo.
 */
/**
 * Un equipo al que, mirando todo lo importado, le falta alguno de los tres
 * exports obligatorios de Blackline. No es lo mismo que un aporte sin cubrir:
 * el Device Log y el Device Report aportan los dos `lecturas` y `eventos`, así
 * que con uno solo el checklist de aportes queda entero y aun así se han
 * perdido las lecturas que solo traía el otro. Ver DEF-05.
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
  /**
   * Equipos con la jornada a medias. Vacío es lo normal; con algo dentro, lo
   * importado no se puede presentar como completo aunque `falta` esté vacío.
   */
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

// ── Constantes ────────────────────────────────────────────────────────────────

const MAX_PUNTOS = 5000;
/** Tope por curva al comparar orígenes: son varias a la vez en el mismo eje. */
const MAX_PUNTOS_FUENTE = 2000;
const LOTE_INSERT = 500;
/** Intervalo de reporte de los detectores Blackline. */
export const CADENCIA_MIN = 5;
const PUNTOS_POR_HORA = 60 / CADENCIA_MIN;
/** Tope de intervalos que devuelve `serie` (≈ 90 días a 5 min). */
const MAX_INTERVALOS = 26_000;

/**
 * Silencio a partir del cual un tramo sin lecturas se declara hueco. El doble
 * de la cadencia nominal: el Blackline se retrasa uno o dos minutos a menudo.
 * El caso típico es el equipo apagado a media jornada (06:08→06:34 el
 * 24-08-2026), que el gráfico unía con una recta. Con un export incompleto
 * salen más: el Device Log solo tiene tramos de hasta 30 min vacíos que el
 * STEL.xlsx cubre con su lectura de cada 5 min.
 */
const HUECO_MIN = 10;

/** Ventana del STEL: 15 min móviles, como la define la norma. */
export const STEL_MIN = 15;

/**
 * Cobertura mínima para dar una métrica por confiable y no solo por
 * indicativa. El STEL pide 10 de sus 15 min: con menos tiempo medido, un
 * pico corto domina la media móvil y el número deja de representar al cuarto
 * de hora. El TWA pide 6 h del día, porque la dosis de media jornada
 * repartida sobre la jornada completa siempre sale baja, y baja es la
 * dirección peligrosa en un dato de seguridad.
 *
 * Viven en calidad-medicion.ts, porque la misma regla se aplica en
 * dos sitios: el ORDER BY de `sqlExposicion`, que prefiere los tramos bien
 * cubiertos, y la marca `confiable` que llega a la pantalla. Si se separaran,
 * el sistema podría elegir un tramo y luego rotularlo con otro criterio.
 */
/**
 * La jornada no se elige: sale de lo que midió el detector, que va puesto en
 * el trabajador de la entrada a la salida. Son las horas del día tal cual
 * están en el Excel importado, de la primera lectura a la última (HT-87), y
 * son las que muestra la pantalla: 5 h importadas se rotulan "5 h". Un hueco
 * con el equipo apagado no la acorta; eso lo marca la cobertura.
 */
export function horasJornada(jornadaMin: number): number {
  const h = jornadaMin / 60;
  return Number.isFinite(h) && h > 0 ? h : 0;
}

/** Jornada sobre la que la norma escribe el límite de TWA. */
export const JORNADA_NORMA_H = 8;

/**
 * Horas entre las que se divide la dosis: las del Excel, pero nunca menos de
 * 8 (criterio de HT-87, pendiente de validar con la Ing. Jenny).
 *
 * El límite de TWA es un promedio de 8 h. Si el trabajador pasó 5 h a 8 ppm y
 * el resto del turno sin gas, su TWA de 8 h es 5 ppm; dividir entre 5 daría
 * 8 ppm, una sobreexposición que la norma no mide. Que esas 5 h no basten
 * para afirmar nada lo dice `twaConfiable`. Por encima de 8 h se usan las
 * horas reales: dividir 12 h entre 8 inventaría una concentración que nunca
 * hubo, y el turno largo ya se castiga bajando el límite (`factorJornada`).
 */
export function horasReparto(jornadaMin: number): number {
  return Math.max(horasJornada(jornadaMin), JORNADA_NORMA_H);
}

/**
 * TWA de un día: su dosis repartida sobre su propia jornada (`twa_jornada` de
 * `sqlExposicion`) con el mínimo de `horasReparto`. Antes se repartía sobre el
 * lapso de toda la consulta, y en cuanto el rango abarcaba dos días el divisor
 * saltaba al tope: el mismo día pasaba de 4.375 a 2.1875 ppm y una jornada
 * sobreexpuesta podía salir conforme (DEF-02).
 */
export function twaDia(dosis: number, jornadaMin: number): number {
  return dosis / (horasReparto(jornadaMin) * 3600);
}

/**
 * Cuánto baja el límite de exposición cuando el turno pasa de 8 h, por el
 * modelo de Brief & Scala: FR = (8/h) × (24−h)/16. Con 8 h vale 1 y el
 * límite queda tal cual; con 12 h lo parte por la mitad.
 *
 * Sin este ajuste, alargar el turno haría salir la jornada *más* segura: la
 * misma dosis repartida sobre más horas, comparada contra el mismo número.
 * Es al revés: más horas expuesto es más daño y menos tiempo para
 * eliminarlo, que es justo lo que el factor recoge.
 */
export function factorJornada(horas: number): number {
  if (horas <= 8) return 1;
  return Math.max(0.1, (8 / horas) * ((24 - horas) / 16));
}

/** Cada fila usa únicamente la dosis, duración y límite de su día. */
export function mapJornadaExposicion(fila: FilaJornadaExposicion, limiteBase: number | null, aplicaExposicion = true): JornadaExposicion {
  const jornadaMin = Number(fila.jornada_min);
  const coberturaMin = Number(fila.cobertura_min);
  const jornadaHoras = horasJornada(jornadaMin);
  const factor = aplicaExposicion ? factorJornada(jornadaHoras) : 1;
  const calidad = evaluarCalidad(jornadaMin, coberturaMin, fila.cadencia_min === null ? null : Number(fila.cadencia_min));
  const twa = aplicaExposicion && calidad.indicadoresDisponibles ? twaDia(Number(fila.dosis), jornadaMin) : null;
  const limiteTwa = aplicaExposicion && limiteBase !== null ? Math.round(limiteBase * factor * 1000) / 1000 : null;
  const confiable = twa !== null && twaConfiable(coberturaMin) && calidad.cadenciaAdecuada;
  return {
    fecha: fila.fecha, inicio: fila.inicio, fin: fila.fin, lecturas: Number(fila.lecturas),
    jornadaMin, jornadaHoras, horasReparto: horasReparto(jornadaMin), coberturaMin,
    factorJornada: factor, limiteTwaBase: limiteBase, limiteTwa, twa,
    porcentajeDelLimite: twa !== null && limiteTwa !== null && limiteTwa > 0 ? (twa / limiteTwa) * 100 : null,
    confiable, aplicaExposicion, calidad,
    motivo: !aplicaExposicion ? 'No aplica TWA: evaluación por valores instantáneos.'
      : !calidad.indicadoresDisponibles ? calidad.motivos[0]
      : !confiable ? 'No confiable: se requieren al menos 6 h medidas y cadencia adecuada.' : null,
  };
}

/** Gases que se evalúan por mínimo/máximo instantáneo, no por media de exposición. */
const GASES_SIN_EXPOSICION = new Set(['O2', 'LEL']);

/**
 * Minutos sin ninguna lectura que separan dos alarmas del mismo gas y nivel.
 * Si en ese hueco no se grabó nada no se sabe si el gas volvió, así que hasta
 * este tope se da por la misma alarma y por encima por dos hechos distintos.
 * Una lectura ya dentro del límite corta siempre, esté a la distancia que esté
 * (HU-02; reemplaza la fusión de RQ-09). Lo usan igual la pantalla y el
 * reporte en PDF: si no
 * coincidieran, el informe contaría otras alarmas que la pantalla.
 */
export const CORTE_ALARMA_MIN = 10;

/**
 * Tope de alarmas que devuelve una consulta de jornadas. Con diez minutos de
 * corte una jornada real trae una o dos; el tope es para que una señal que
 * rebote no deje la pantalla sin responder.
 */
const MAX_ALARMAS_RANGO = 500;

/**
 * Lecturas que se piden a cada lado del rango de HU-02 para que una alarma que
 * cruza el borde conserve sus horas reales. Una alarma más larga que esto
 * saldría con el inicio o el fin cortados en el margen.
 */
const MARGEN_RANGO_ALARMAS_MS = 86_400_000;

/** Lo más largo que puede ser el rango de la consulta de alarmas. */
const MAX_RANGO_ALARMAS_MS = 31 * 86_400_000;

/**
 * Segundos que puede haber entre la última lectura fuera y la primera que ya
 * volvió para dar el fin de la alarma por medido. Mientras alarma el detector
 * graba cada 10 s y anota "High threshold ended" en el instante en que el gas
 * vuelve: el 2026-08-24, a las 06:39:28, 4 s después de la última lectura en
 * 19.5 %vol. Un salto mayor es que no estaba grabando seguido y el fin cae en
 * algún punto de ese hueco.
 */
export const MAX_SALTO_CIERRE_SEG = 60;

/**
 * Cómo se sabe cuándo terminó una alarma:
 * - `medido`: hay una lectura ya dentro del límite a `MAX_SALTO_CIERRE_SEG` o
 *   menos de la última fuera; el fin es esa lectura.
 * - `aproximado`: la siguiente lectura ya está dentro pero llegó más tarde
 *   (hasta `CORTE_ALARMA_MIN`); el fin es esa lectura y la duración es un
 *   máximo, no una medida.
 * - `sin-lectura`: después de la última lectura fuera no hay ninguna dentro en
 *   `CORTE_ALARMA_MIN` (se apagó el detector, se acabó el archivo o el gas
 *   siguió subiendo al nivel de evacuación); el fin es la última lectura fuera
 *   y la duración es un mínimo.
 */
export type CierreAlarma = 'medido' | 'aproximado' | 'sin-lectura';

/** Una fila de `sqlAlarmas`. Horas en `YYYY-MM-DDTHH:mm:ss`. */
export type FilaAlarma = {
  fecha: string;
  gas: string;
  unidad: string;
  nivel: 'alta' | 'baja';
  sentido: 'sobre' | 'bajo';
  umbral: number;
  inicio: string;
  fin: string;
  cierre: CierreAlarma;
  duracion_seg: number;
  lecturas: number;
  pico: number;
  pico_en: string;
  eventos: string[] | null;
};

/**
 * Las alarmas de las lecturas que cumplen `filtro` (alias `l`, un solo
 * equipo). La pantalla y el PDF salen de aquí: dos copias de esta consulta ya
 * contaron alarmas distintas una vez, y el informe no puede decir otra cosa
 * que la pantalla.
 *
 * - Empieza en la primera lectura que toca o cruza un nivel de SSOst0026
 *   §6.1.5.A. Tocar el límite ya es cruzarlo (>= / <=): el detector alarma en
 *   ese mismo valor, y con > / < estrictos el O₂ en 19.5 %vol contra un límite
 *   de 19.5 no salía.
 * - Termina cuando el gas vuelve, no en la última lectura fuera (ver
 *   `CierreAlarma`). Cortarla en la última lectura fuera dejaba la del
 *   2026-08-24 en 10 s (06:39:14 → 06:39:24), cuando el propio detector anotó
 *   el fin a las 06:39:28: son 14 s.
 * - Es un tramo continuo: si entre dos cruces del mismo gas y nivel hay una
 *   lectura ya dentro del límite, son dos alarmas (HU-02). Sin ninguna lectura
 *   entre ellos, también lo son si el hueco pasa de `CORTE_ALARMA_MIN`.
 * - Cuenta en el día en que empezó, aunque termine pasada la medianoche.
 */
export function sqlAlarmas(filtro: SQL): SQL {
  return sql`
    WITH cruces AS (
      SELECT l.programa_id, l.equipo, l.gas, l.unidad, l.fecha_local AS t, l.valor::float8 AS v, l.eventos,
             CASE WHEN u.evacuacion IS NOT NULL AND l.valor >= u.evacuacion THEN 'alta' ELSE 'baja' END AS nivel,
             CASE WHEN u.limite_inferior IS NOT NULL AND l.valor <= u.limite_inferior THEN 'bajo' ELSE 'sobre' END AS sentido,
             CASE
               WHEN u.evacuacion IS NOT NULL AND l.valor >= u.evacuacion THEN u.evacuacion
               WHEN u.limite_inferior IS NOT NULL AND l.valor <= u.limite_inferior THEN u.limite_inferior
               ELSE u.limite_superior
             END::float8 AS umbral
      FROM gas_lecturas l
      JOIN gas_umbrales u ON u.programa_id = l.programa_id AND u.gas = l.gas
      WHERE ${filtro}
        AND (
          (u.evacuacion IS NOT NULL AND l.valor >= u.evacuacion)
          OR (u.limite_superior IS NOT NULL AND l.valor >= u.limite_superior)
          OR (u.limite_inferior IS NOT NULL AND l.valor <= u.limite_inferior)
        )
    ),
    -- Islas y huecos: empieza una alarma nueva cuando entre este cruce y el
    -- anterior del mismo gas y nivel hay una lectura ya dentro del límite
    -- (sea del archivo que sea), o cuando el detector calló más de
    -- CORTE_ALARMA_MIN. Dos lecturas en el mismo instante no cortan: si una
    -- sigue fuera, ese instante ya es un cruce y queda en los extremos.
    previos AS (
      SELECT c.*, LAG(t) OVER (PARTITION BY equipo, gas, nivel, sentido ORDER BY t) AS t_previo
      FROM cruces c
    ),
    marcada AS (
      SELECT p.*,
             CASE
               WHEN p.t - p.t_previo <= make_interval(mins => ${CORTE_ALARMA_MIN})
                    AND NOT EXISTS (
                      SELECT 1 FROM gas_lecturas l3
                      WHERE l3.programa_id = p.programa_id AND l3.equipo = p.equipo AND l3.gas = p.gas
                        AND NOT l3.es_prueba AND l3.fecha_local > p.t_previo AND l3.fecha_local < p.t
                        AND CASE WHEN p.sentido = 'bajo' THEN l3.valor::float8 > p.umbral ELSE l3.valor::float8 < p.umbral END
                    ) THEN 0
               ELSE 1
             END AS corte
      FROM previos p
    ),
    islas AS (
      SELECT m.*, SUM(corte) OVER (PARTITION BY equipo, gas, nivel, sentido ORDER BY t) AS ep FROM marcada m
    ),
    tramos AS (
      SELECT programa_id, equipo, gas, nivel, sentido, ep,
             MIN(unidad) AS unidad, MIN(umbral) AS umbral,
             MIN(t) AS inicio, MAX(t) AS ultima, COUNT(*)::int AS lecturas,
             -- El O₂ se sale por deficiencia: ahí el peor valor es el mínimo.
             (CASE WHEN sentido = 'bajo' THEN MIN(v) ELSE MAX(v) END) AS pico,
             (ARRAY_AGG(t ORDER BY (CASE WHEN sentido = 'bajo' THEN v ELSE -v END), t))[1] AS pico_en
      FROM islas
      GROUP BY programa_id, equipo, gas, nivel, sentido, ep
    ),
    -- La lectura que sigue a la última fuera, sea del archivo que sea y aunque
    -- caiga fuera del rango pedido. Si en ese instante hay dos lecturas y una
    -- sigue fuera, manda esa: el gas todavía no volvió.
    cerrados AS (
      SELECT tr.*, sig.t AS vuelta, sig.eventos AS eventos_vuelta,
             CASE
               WHEN sig.dentro AND sig.t - tr.ultima <= make_interval(secs => ${MAX_SALTO_CIERRE_SEG}) THEN 'medido'
               WHEN sig.dentro AND sig.t - tr.ultima <= make_interval(mins => ${CORTE_ALARMA_MIN}) THEN 'aproximado'
               ELSE 'sin-lectura'
             END AS cierre
      FROM tramos tr
      LEFT JOIN LATERAL (
        SELECT l2.fecha_local AS t, l2.eventos,
               CASE WHEN tr.sentido = 'bajo' THEN l2.valor::float8 > tr.umbral ELSE l2.valor::float8 < tr.umbral END AS dentro
        FROM gas_lecturas l2
        WHERE l2.programa_id = tr.programa_id AND l2.equipo = tr.equipo AND l2.gas = tr.gas
          AND NOT l2.es_prueba AND l2.fecha_local > tr.ultima
        ORDER BY l2.fecha_local, 3
        LIMIT 1
      ) sig ON true
    )
    SELECT c.equipo, to_char(c.inicio::date, 'YYYY-MM-DD') AS fecha, c.gas, c.unidad, c.nivel, c.sentido, c.umbral,
           to_char(c.inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
           to_char(f.fin, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
           c.cierre,
           EXTRACT(EPOCH FROM (f.fin - c.inicio))::int AS duracion_seg,
           c.lecturas, c.pico,
           to_char(c.pico_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS pico_en,
           -- Lo que anotó el propio detector de principio a fin, en el orden en
           -- que lo anotó: el "…threshold ended" viene en la lectura de vuelta.
           -- "Location" es el latido del GPS y "All sensor threshold events
           -- ended" repite el fin: se guardan, pero aquí solo harían ruido.
           ARRAY(
             SELECT x.e FROM (
               SELECT e, i.t FROM islas i CROSS JOIN LATERAL unnest(i.eventos) AS e
               WHERE i.equipo = c.equipo AND i.gas = c.gas AND i.nivel = c.nivel AND i.sentido = c.sentido AND i.ep = c.ep
               UNION ALL
               SELECT e, c.vuelta FROM unnest(CASE WHEN c.cierre = 'sin-lectura' THEN '{}'::text[] ELSE c.eventos_vuelta END) AS e
             ) x
             WHERE lower(x.e) NOT IN ('location', 'all sensor threshold events ended')
             GROUP BY x.e
             ORDER BY MIN(x.t), x.e
           ) AS eventos
    FROM cerrados c
    CROSS JOIN LATERAL (SELECT CASE WHEN c.cierre = 'sin-lectura' THEN c.ultima ELSE c.vuelta END AS fin) f
    ORDER BY c.inicio
  `;
}

// La tolerancia de deriva no se siembra: la base la inicia en 0 (migración 0121).
type UmbralSembrado = Omit<
  Umbral,
  'gas' | 'unidad' | 'equipo' | 'norma' | 'toleranciaDeriva'
>;

/** Referencia usada al iniciar los límites de MINSUR por primera vez. */
const REFERENCIA_SSO = 'SSOst0026 6.1.5.A';

/**
 * Valores de referencia de **SSOst0026 "Gases Peligrosos" v.02 §6.1.5.A**.
 * Se aplican a los gases cubiertos al importarlos por primera vez en MINSUR.
 * El STEL y el TWA de H2S y SO2 vienen del D.S. 024-2016-EM.
 *
 * El LEL no está en el estándar: sus valores son los que tienen configurados
 * los detectores del turno C1 (`1: COMB_ALARMA_BAJA (>= 10 %LEL)`).
 *
 * La tabla vigente del programa manda. Esta copia sirve para comprobar una
 * cita SSOst0026 declarada en una fila existente.
 */
const UMBRALES_REFERENCIA: Record<string, UmbralSembrado> = {
  O2: { limiteInferior: 19.5, limiteSuperior: 23.5, evacuacion: null, holgura: null, stel: null, twa: null, umbralCambio: 0.5, fuenteNorma: REFERENCIA_SSO },
  H2S: { limiteInferior: null, limiteSuperior: 10, evacuacion: 15, holgura: null, stel: 15, twa: 10, umbralCambio: 1, fuenteNorma: REFERENCIA_SSO },
  SO2: { limiteInferior: null, limiteSuperior: 2, evacuacion: 5, holgura: null, stel: 5, twa: 2, umbralCambio: 0.5, fuenteNorma: REFERENCIA_SSO },
  CO: { limiteInferior: null, limiteSuperior: 25, evacuacion: 50, holgura: null, stel: null, twa: 25, umbralCambio: 5, fuenteNorma: REFERENCIA_SSO },
  CO2: { limiteInferior: null, limiteSuperior: 5000, evacuacion: 30000, holgura: null, stel: null, twa: null, umbralCambio: 250, fuenteNorma: REFERENCIA_SSO },
  CL2: { limiteInferior: null, limiteSuperior: 0.5, evacuacion: 1, holgura: null, stel: null, twa: null, umbralCambio: 0.1, fuenteNorma: REFERENCIA_SSO },
  NH3: { limiteInferior: null, limiteSuperior: 25, evacuacion: 35, holgura: null, stel: null, twa: null, umbralCambio: 5, fuenteNorma: REFERENCIA_SSO },
  NOX: { limiteInferior: null, limiteSuperior: 3, evacuacion: 5, holgura: null, stel: null, twa: null, umbralCambio: 0.5, fuenteNorma: REFERENCIA_SSO },
  CS2: { limiteInferior: null, limiteSuperior: 10, evacuacion: 30, holgura: null, stel: null, twa: null, umbralCambio: 2, fuenteNorma: REFERENCIA_SSO },
  LEL: { limiteInferior: null, limiteSuperior: 10, evacuacion: 20, holgura: null, stel: null, twa: null, umbralCambio: 2, fuenteNorma: 'Config. detectores C1' },
};

const SIN_REFERENCIA: UmbralSembrado = {
  limiteInferior: null,
  limiteSuperior: null,
  evacuacion: null,
  holgura: null,
  stel: null,
  twa: null,
  umbralCambio: 1,
  fuenteNorma: null,
};

/**
 * Columna de la lectura instantánea. El export crudo la llama "Sensor Reading";
 * la tabla dinámica de la consola, "Promedio de Sensor Reading (Err Adj)" —
 * mismo dato agrupado por minuto, así que las ráfagas de 10 s se aplastan.
 */
/** Lectura instantánea tal como la transmitió el detector. */
const NOMBRES_LECTURA_CRUDA = ['sensor reading', 'reading', 'sensor reading (err adj)'];
/**
 * Lectura ya agregada por la tabla dinámica de la consola. No es la misma
 * medida: el pivot agrupa por minuto, así que aplasta las ráfagas de 10 s. El
 * mínimo real de O₂ del 2026-08-24 —19.5 %vol, el que hizo sonar la alarma—
 * sale de ahí como 19.55, un valor que el detector nunca midió y que además
 * cae del lado bueno del setpoint.
 */
const NOMBRES_LECTURA_PROMEDIADA = ['promedio de sensor reading (err adj)', 'promedio de sensor reading'];
const NOMBRES_LECTURA = [...NOMBRES_LECTURA_CRUDA, ...NOMBRES_LECTURA_PROMEDIADA];

/** Sensores por fila que se leen en el export ancho (DeviceLog llega a 11). */
const MAX_SENSORES_ANCHO = 12;

/**
 * Eventos que son una prueba del equipo, no exposición del trabajador. El
 * "Gas bump" del 2026-08-24 05:59 (H2S 5.2 / SO2 6.6 / O₂ 18.9 ppm) es la
 * verificación con gas patrón: si entra crudo a la serie se convierte en la
 * peor excedencia del día.
 */
const EVENTOS_PRUEBA = new Set(['gas bump', 'bump test', 'bump', 'calibration', 'calibracion', 'cal check', 'gas calibration']);

/**
 * El gas patrón no sale del sensor en el mismo segundo del bump: el
 * 2026-08-24 el Gas bump de las 05:59:06 marcó H2S 5.2 y a las 05:59:20 el
 * Device Log todavía registró 1.4 (SO2 0.7, O₂ 19.6) sin evento de prueba.
 * Contado como exposición, ese residuo fue el máximo de H2S del día y subió
 * el STEL y el TWA. Por eso también es prueba lo que sigue al bump hasta que
 * el gas vuelve a su nivel de antes, con este tope por si nunca vuelve.
 */
const COLA_BUMP_MIN = 5;

/**
 * El export repite el mismo instante con varios eventos: las 06:39:28 llegan
 * como "Peak reading", "High threshold ended" y "All sensor threshold events
 * ended" con la misma lectura. Se guardan todos en `eventos`; esto decide cuál
 * queda en `evento`, el que se usa cuando hace falta uno solo.
 */
const PRIORIDAD_EVENTO: Record<string, number> = {
  'gas bump': 100,
  'high threshold detected': 90,
  'low threshold detected': 90,
  'peak reading': 80,
  'secondary mode peak reading': 75,
  'high threshold ended': 70,
  'low threshold ended': 70,
  'all sensor threshold events ended': 60,
  'changed mode': 50,
  'device status': 40,
  'logged on': 30,
  'logged off': 30,
  'check-in': 20,
  location: 10,
};

/**
 * Identidad de una lectura: qué gas midió qué equipo, cuándo y cuánto. El
 * usuario y las coordenadas quedan fuera a propósito, porque los cinco exports
 * de la misma jornada los escriben distinto — el mismo 20.8 %vol de las
 * 05:39:25 llega con User "3571044063", "Unassigned" y vacío, y con la
 * latitud a 5 o a 7 decimales. Metiéndolos en el hash, importar los cinco
 * archivos triplicaba cada lectura en vez de fusionarla.
 */
function hashLectura(gas: string, equipo: string, fechaLocal: string, valor: number, unidad: string): string {
  return createHash('sha1').update([gas, equipo, fechaLocal, valor, unidad].join('|')).digest('hex');
}

function prioridadEvento(evento: string | null): number {
  if (!evento) return 0;
  return PRIORIDAD_EVENTO[normalizarTexto(evento)] ?? 15;
}

/** El más informativo de varios eventos; null si no hay ninguno. */
function eventoPrincipal(eventos: string[]): string | null {
  return eventos.reduce<string | null>((mejor, e) => (prioridadEvento(e) > prioridadEvento(mejor) ? e : mejor), null);
}

/**
 * `prioridadEvento` en SQL, para elegir el evento principal al fusionar una
 * lectura que ya estaba guardada con la del archivo nuevo. Tiene que dar lo
 * mismo que la de TS: si no, el resultado dependería del orden en que se suben
 * los archivos, que es justo lo que se quiere evitar.
 */
function prioridadEventoSql(columna: SQL): SQL {
  const casos = Object.entries(PRIORIDAD_EVENTO).map(([e, p]) => sql`WHEN ${e} THEN ${p}::int`);
  return sql`(CASE WHEN ${columna} IS NULL THEN 0 ELSE CASE lower(trim(${columna})) ${sql.join(casos, sql` `)} ELSE 15 END END)`;
}

/**
 * El mismo sensor de O₂ llega como "%vol" en el Device Log y como "vol" en el
 * Device Report. Sin unificar, la pantalla los trata como dos series.
 */
function normalizarUnidad(unidad: string): string {
  const t = unidad.trim();
  if (normalizarTexto(t) === 'vol') return '%vol';
  return t;
}

/**
 * Quita las lecturas repetidas dentro de un mismo archivo conservando la fila
 * con más contexto (evento más informativo, STEL/TWA del equipo). Va antes del
 * hash a propósito: el evento no entra en el hash, así que sin esto el mismo
 * pico entraría tres veces y el gráfico dibujaría tres puntos encima.
 *
 * Los eventos de las filas descartadas no se pierden: se juntan en `eventos`.
 * Quedarse solo con el más informativo borró el "High threshold ended" de las
 * 06:39:28, y con él el único dato del detector que dice cuándo terminó la
 * alarma del 2026-08-24.
 */
function deduplicarFilas(filas: FilaLectura[]): FilaLectura[] {
  const mejor = new Map<string, FilaLectura>();
  const eventos = new Map<string, Set<string>>();
  const prueba = new Set<string>();
  const peso = (f: FilaLectura) => prioridadEvento(f.evento) + (f.stelEquipo === null ? 0 : 1) + (f.twaEquipo === null ? 0 : 1);
  for (const f of filas) {
    const previa = mejor.get(f.hash);
    if (!previa || peso(f) > peso(previa)) mejor.set(f.hash, f);
    const vistos = eventos.get(f.hash) ?? new Set<string>();
    for (const e of f.eventos) vistos.add(e);
    eventos.set(f.hash, vistos);
    if (f.esPrueba) prueba.add(f.hash);
  }
  return [...mejor.values()].map((f) => {
    const todos = [...(eventos.get(f.hash) ?? [])].sort();
    return { ...f, eventos: todos, evento: eventoPrincipal(todos), esPrueba: prueba.has(f.hash) };
  });
}

// ── Parseo del Excel ──────────────────────────────────────────────────────────

interface FilaLectura {
  gas: string;
  equipo: string;
  origen: OrigenLecturas;
  usuario: string | null;
  organizacion: string | null;
  grupo: string | null;
  zona: string | null;
  fechaLocal: string;
  zonaHoraria: string | null;
  modo: string | null;
  bomba: string | null;
  valor: number;
  unidad: string;
  longitud: number | null;
  latitud: number | null;
  /** Event Type del export ancho ('Location', 'High threshold detected'…); el más informativo de `eventos`. */
  evento: string | null;
  /** Todos los Event Type con que llegó esta misma lectura, sin repetir. */
  eventos: string[];
  /** Fila de calibración (Gas bump): no es exposición del trabajador. */
  esPrueba: boolean;
  /** STEL y TWA que calculó el propio detector, cuando el export los trae. */
  stelEquipo: number | null;
  twaEquipo: number | null;
  hash: string;
}

/** Límites que el export trae en columnas, ya agrupados por gas. */
interface LimitesLeidos {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  stel: number | null;
  twa: number | null;
  sobreLimite: number | null;
}

interface ResultadoParseo {
  eventosDetectores?: EventoDetector[];
  filas: FilaLectura[];
  total: number;
  omitidas: number;
  /** Solo las tablas dinámicas de la consola traen columnas de límite. */
  limites?: LimitesLeidos[];
  tipo: TipoExport;
  /**
   * Por qué el archivo no dejó lecturas aunque se importara bien. Sin esto, un
   * pivot se anuncia como "405 filas sin lectura válida", que suena a error.
   */
  nota?: string;
}

/** Equipos que trae un archivo leído, para exigir el juego completo por equipo. */
function equiposDe(r: ResultadoParseo): string[] {
  return equipos(r.filas);
}

function equipos(filas: Array<{ equipo: string }>): string[] {
  return [...new Set(filas.map((f) => f.equipo))];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Fecha/hora del export a `YYYY-MM-DDTHH:mm:ss` (wall-clock, sin zona).
 * exceljs entrega las celdas de fecha como Date construido en UTC a partir del
 * serial de Excel, así que los componentes UTC son la hora local del detector.
 * También acepta el texto "2026-09-09 06:26 AM" y un serial numérico.
 */
/**
 * Rango del filtro de fechas de la pantalla. Cada extremo llega como día
 * (`2026-08-24`) o con hora (`2026-08-24T05:35:23`, los segundos opcionales).
 * Un `hasta` sin hora incluye todo ese día; con hora, incluye ese segundo.
 * `hastaExcl` es el corte para `fecha_local < hastaExcl`.
 */
export function rangoFechas(desde?: string | null, hasta?: string | null): { desde: string | null; hastaExcl: string | null } {
  const normal = (v?: string | null) => {
    const t = v?.trim();
    if (!t) return null;
    return parseFechaLocal(t.length === 10 ? `${t} 00:00` : t);
  };
  const d = normal(desde);
  const h = normal(hasta);
  const soloDia = (hasta?.trim().length ?? 0) === 10;
  return {
    desde: d,
    hastaExcl: h ? parseFechaLocal(new Date(Date.parse(`${h}Z`) + (soloDia ? 86_400_000 : 1000))) : null,
  };
}

function parseFechaLocal(v: unknown): string | null {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())}T${pad2(v.getUTCHours())}:${pad2(v.getUTCMinutes())}:${pad2(v.getUTCSeconds())}`;
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    return parseFechaLocal(new Date(Math.round((v - 25569) * 86400 * 1000)));
  }
  const texto = cellText(v);
  const m = texto.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = Number(m[4]);
  const ampm = m[7]?.toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return `${m[1]}-${m[2]}-${m[3]}T${pad2(h)}:${m[5]}:${m[6] ?? '00'}`;
}

const MESES: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
  sep: 9, set: 9, sept: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

/**
 * Fecha del CSV de Crowcon: "20/feb./2026 14:45:06" (mes abreviado en español
 * o inglés, con o sin punto) o "20/02/2026 14:45:06". Como respaldo acepta
 * el formato ISO de Blackline.
 */
function parseFechaCrowcon(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/^(\d{1,2})[/.-]([A-Za-zÀ-ÿ]+\.?|\d{1,2})[/.-](\d{4})[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/);
  if (!m) return parseFechaLocal(t);
  const mesTexto = m[2].replace('.', '');
  const mes = /^\d+$/.test(mesTexto) ? Number(mesTexto) : MESES[normalizarTexto(mesTexto).slice(0, 4)] ?? MESES[normalizarTexto(mesTexto).slice(0, 3)];
  if (!mes || mes < 1 || mes > 12) return null;
  let h = Number(m[4]);
  const ampm = m[7]?.toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  const dia = Number(m[1]);
  if (dia < 1 || dia > 31 || h > 23) return null;
  return `${m[3]}-${pad2(mes)}-${pad2(dia)}T${pad2(h)}:${m[5]}:${m[6] ?? '00'}`;
}

/** Una línea CSV → celdas (comillas dobles con "" escapadas). */
function partirCsv(linea: string): string[] {
  const celdas: string[] = [];
  let actual = '';
  let enComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (enComillas) {
      if (c === '"' && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else if (c === '"') enComillas = false;
      else actual += c;
    } else if (c === '"') enComillas = true;
    else if (c === ',' || c === ';') {
      celdas.push(actual);
      actual = '';
    } else actual += c;
  }
  celdas.push(actual);
  return celdas.map((x) => x.trim());
}

function parseNumero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = cellText(v).replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function textoONull(v: unknown, max: number): string | null {
  const t = cellText(v).trim();
  return t ? t.slice(0, max) : null;
}

/** Encabezados del export de Blackline → índice de columna (0-based). */
function mapearColumnas(fila: ExcelJS.Row): Record<string, number> {
  const idx: Record<string, number> = {};
  fila.eachCell({ includeEmpty: false }, (cell, col) => {
    idx[normalizarTexto(cellText(cell.value))] = col - 1;
  });
  return idx;
}

/**
 * Igual que `mapearColumnas` pero unificando los dos dialectos del formato
 * ancho: el Device Log escribe "Sensor 1 Type" y el Device Report
 * "Sensor_1_Gas". Los guiones bajos pasan a espacios y los espacios repetidos
 * se colapsan, así una sola lista de nombres cubre ambos.
 */
function mapearColumnasAncho(fila: ExcelJS.Row): Record<string, number> {
  const idx: Record<string, number> = {};
  fila.eachCell({ includeEmpty: false }, (cell, col) => {
    idx[normalizarTexto(cellText(cell.value)).replace(/_/g, ' ').replace(/\s+/g, ' ')] = col - 1;
  });
  return idx;
}

/**
 * Fecha del Device Report: "8/24/26 5:35" (M/D/YY, sin segundos). Solo se usa
 * cuando `parseFechaLocal` no reconoce la celda.
 */
function parseFechaCorta(texto: string): string | null {
  const m = texto.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/);
  if (!m) return null;
  const mes = Number(m[1]);
  const dia = Number(m[2]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const anio = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  let h = Number(m[4]);
  const ampm = m[7]?.toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  if (h > 23) return null;
  return `${anio}-${pad2(mes)}-${pad2(dia)}T${pad2(h)}:${m[5]}:${m[6] ?? '00'}`;
}

function columna(idx: Record<string, number>, ...nombres: string[]): number {
  for (const n of nombres) {
    const i = idx[n];
    if (i !== undefined) return i;
  }
  return -1;
}

/**
 * Columnas de límite de las tablas dinámicas de la consola. La tabla las
 * escribe con el prefijo del agregado ("Promedio de Low Limit") aunque el
 * valor sea constante para todo el gas.
 */
const NOMBRES_LIMITE = {
  inferior: ['low limit', 'promedio de low limit', 'low alarm', 'low set point'],
  superior: ['high limit', 'promedio de high limit', 'high alarm', 'high set point'],
  stel: ['stel limit', 'promedio de stel limit'],
  twa: ['twa limit', 'promedio de twa limit'],
  sobre: ['over limit', 'promedio de over limit'],
};

/**
 * Lee los límites que el propio export declara, uno por gas. No se aplican:
 * se guardan para enseñárselos al ingeniero junto a los vigentes, porque el
 * "Low Limit" de O₂ llega como 25 %vol —imposible como setpoint— y el "High
 * Limit" resulta ser el mismo número que el "TWA Limit".
 */
function leerLimitesEquipo(datos: ExcelJS.Row[], idx: Record<string, number>): LimitesLeidos[] {
  const cGas = columna(idx, 'sensor type');
  const cUnidad = columna(idx, 'units', 'unit', 'sensor units', 'sensor unit');
  const cols = {
    limiteInferior: columna(idx, ...NOMBRES_LIMITE.inferior),
    limiteSuperior: columna(idx, ...NOMBRES_LIMITE.superior),
    stel: columna(idx, ...NOMBRES_LIMITE.stel),
    twa: columna(idx, ...NOMBRES_LIMITE.twa),
    sobreLimite: columna(idx, ...NOMBRES_LIMITE.sobre),
  };
  const claves = Object.keys(cols) as Array<keyof typeof cols>;
  if (cGas < 0 || claves.every((k) => cols[k] < 0)) return [];

  const porGas = new Map<string, LimitesLeidos>();
  for (const row of datos) {
    const gas = cellText(row.getCell(cGas + 1).value).trim().toUpperCase().slice(0, 20);
    if (!gas) continue;
    const l =
      porGas.get(gas) ??
      { gas, unidad: '', limiteInferior: null, limiteSuperior: null, stel: null, twa: null, sobreLimite: null };
    // El primer valor no nulo manda: la tabla repite el mismo límite en todas
    // las filas del gas, pero deja en blanco las de los gases que no lo tienen.
    for (const clave of claves) {
      if (l[clave] === null && cols[clave] >= 0) l[clave] = parseNumero(row.getCell(cols[clave] + 1).value);
    }
    if (!l.unidad && cUnidad >= 0) l.unidad = normalizarUnidad(cellText(row.getCell(cUnidad + 1).value)).slice(0, 20);
    porGas.set(gas, l);
  }
  return [...porGas.values()].filter((l) => claves.some((k) => l[k] !== null));
}

// ── Servicio ──────────────────────────────────────────────────────────────────

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Número → columna `numeric` de postgres (que drizzle recibe como texto). */
function texto(v: number | null | undefined): string | null {
  return v === null || v === undefined ? null : String(v);
}

/**
 * ¿Los límites que se van a guardar siguen siendo los del estándar? Solo se
 * miran los valores normativos: la holgura y el umbral de cambio son ajustes
 * de la pantalla y no invalidan la cita.
 */
function sigueSiendoNorma(gas: string, input: GuardarUmbralInput): boolean {
  const ref = UMBRALES_REFERENCIA[gas];
  if (!ref) return false;
  const campos = ['limiteInferior', 'limiteSuperior', 'evacuacion', 'stel', 'twa'] as const;
  return campos.every((c) => ref[c] === input[c]);
}

function normaDe(gas: string, fuenteNorma: string | null): UmbralNorma | null {
  const ref = UMBRALES_REFERENCIA[gas];
  if (ref?.fuenteNorma !== REFERENCIA_SSO || fuenteNorma !== REFERENCIA_SSO) return null;
  const { limiteInferior, limiteSuperior, evacuacion, stel, twa } = ref;
  return { limiteInferior, limiteSuperior, evacuacion, stel, twa, fuente: ref.fuenteNorma };
}

/** Los límites editables de una fila, como números: lo que se guarda en la auditoría. */
function valoresUmbral(u: typeof gasUmbrales.$inferSelect): ValoresUmbral {
  return {
    limiteInferior: num(u.limiteInferior),
    limiteSuperior: num(u.limiteSuperior),
    evacuacion: num(u.evacuacion),
    holgura: num(u.holgura),
    stel: num(u.stel),
    twa: num(u.twa),
    umbralCambio: num(u.umbralCambio),
    toleranciaDeriva: num(u.toleranciaDeriva),
  };
}

function mapUmbral(u: typeof gasUmbrales.$inferSelect): Umbral {
  const equipo: UmbralEquipo = {
    limiteInferior: num(u.limiteInferiorEquipo),
    limiteSuperior: num(u.limiteSuperiorEquipo),
    stel: num(u.stelEquipo),
    twa: num(u.twaEquipo),
    sobreLimite: num(u.sobreLimiteEquipo),
    fuente: u.fuenteEquipo,
    vistoEn: u.equipoVistoEn,
  };
  const traeAlgo =
    equipo.limiteInferior !== null ||
    equipo.limiteSuperior !== null ||
    equipo.stel !== null ||
    equipo.twa !== null ||
    equipo.sobreLimite !== null;
  return {
    gas: u.gas,
    unidad: u.unidad,
    limiteInferior: num(u.limiteInferior),
    limiteSuperior: num(u.limiteSuperior),
    evacuacion: num(u.evacuacion),
    holgura: num(u.holgura),
    stel: num(u.stel),
    twa: num(u.twa),
    umbralCambio: num(u.umbralCambio) ?? 1,
    toleranciaDeriva: num(u.toleranciaDeriva) ?? 0,
    fuenteNorma: u.fuenteNorma,
    equipo: traeAlgo ? equipo : null,
    norma: normaDe(u.gas, u.fuenteNorma),
  };
}

/** `HH:MM` o `HH:MM:SS` → `HH:MM`; cualquier otra cosa, null. El DTO ya validó el formato. */
function hora(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  return /^\d{2}:\d{2}(:\d{2})?$/.test(t) ? t.slice(0, 5) : null;
}

function textoLimpio(v: string | null | undefined, max: number): string | null {
  const t = (v ?? '').trim();
  return t ? t.slice(0, max) : null;
}

function mapRegistroSeguridad(r: typeof gasRegistroSeguridad.$inferSelect): RegistroSeguridad {
  return {
    version: r.version,
    estado: r.estado,
    cerradoEn: r.cerradoEn ? iso(r.cerradoEn) : null,
    horaInicio: hora(r.horaInicio),
    horaFin: hora(r.horaFin),
    monitorista: r.monitorista,
    acompanante: r.acompanante,
    evacuacion: r.evacuacion,
    evacuacionHora: hora(r.evacuacionHora),
    comunicadoA: r.comunicadoA,
    comunicacionHora: hora(r.comunicacionHora),
    observaciones: r.observaciones,
    actualizadoEn: iso(r.updatedAt),
  };
}

/**
 * Identidad de una alarma, para casar el tramo recalculado con su
 * justificación guardada. El instante llega de dos sitios y con dos formatos:
 * la consulta lo arma con `to_char(... "T" ...)` y la tabla lo devuelve como
 * timestamp, con espacio y a veces con fracción de segundo. Se normalizan los
 * dos a `YYYY-MM-DDTHH:mm:ss`.
 */
function claveAlarma(gas: string, nivel: string, sentido: string, inicio: string): string {
  return [gas, nivel, sentido, inicio.replace(' ', 'T').slice(0, 19)].join('|');
}

function esTipoExport(v: string | null): v is TipoExport {
  return v !== null && v in APORTES;
}

/**
 * Une las excedencias que los distintos exports de la misma jornada cuentan
 * por separado. La alarma de O₂ del 2026-08-24 aparece en cuatro archivos: sin
 * fusionar, el aviso del lote la enseñaría cuatro veces.
 *
 * Los contadores no se suman —serían la misma lectura contada varias veces—:
 * se toma el mayor, que es el del export que más lecturas trajo de esa serie.
 */
function fusionarAlertas(alertas: AlertaImportacion[]): AlertaImportacion[] {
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
  return [...porSerie.values()].sort((x, y) => x.equipo.localeCompare(y.equipo) || x.gas.localeCompare(y.gas));
}

/** Un gas por fila: los pivots de límite del lote hablan del mismo equipo. */
function fusionarLimitesEquipo(limites: LimiteEquipoImportado[]): LimiteEquipoImportado[] {
  const porGas = new Map<string, LimiteEquipoImportado>();
  for (const l of limites) {
    const previa = porGas.get(l.gas);
    if (!previa) {
      porGas.set(l.gas, { ...l });
      continue;
    }
    // El primer valor no nulo manda, igual que al leerlos del archivo.
    for (const k of ['limiteInferior', 'limiteSuperior', 'stel', 'twa', 'sobreLimite'] as const) {
      if (previa[k] === null) previa[k] = l[k];
    }
  }
  return [...porGas.values()].sort((x, y) => x.gas.localeCompare(y.gas));
}

function mapImportacion(i: typeof gasImportaciones.$inferSelect, original?: { sha256: string; tamanoBytes: number } | null): Importacion {
  return {
    id: i.id,
    nombreArchivo: i.nombreArchivo,
    origen: i.origen === 'crowcon' ? 'crowcon' : 'blackline',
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

/** `timestamp` sin zona → `YYYY-MM-DDTHH:mm:ss` (postgres-js lo entrega como string con espacio). */
function iso(v: unknown): string {
  if (v instanceof Date) return parseFechaLocal(v) ?? '';
  return String(v ?? '').replace(' ', 'T').slice(0, 19);
}

/**
 * La cadena de CTEs sobre la que se calcula toda la serie: el promedio por
 * hora, el STEL y el TWA salen de aquí, así que las tres métricas hablan
 * siempre de las mismas lecturas.
 *
 *   lect   la lectura cruda, con `v` tal cual y `vc` con los negativos en 0
 *   bins   la malla fija de CADENCIA_MIN, con promedio, mín y máx del bloque
 *   dur    cuánto estuvo vigente cada lectura, topado en la cadencia
 *   movil  la media de 15 min ponderada por tiempo, y su cobertura
 *
 * `filas` es de dónde salen las lecturas y tiene que devolver las columnas
 * `t` (timestamp) y `valor` (numérico). En producción es `gas_lecturas`
 * filtrada; en las pruebas de QA, una lista de valores literal. El resto del
 * cálculo es el mismo en los dos casos, que es justamente lo que permite
 * verificarlo sin montar una jornada en la base.
 */
export function cteIntervalos(filas: SQL): SQL {
  const cadencia = sql`make_interval(mins => ${CADENCIA_MIN})`;
  return sql`
      lect AS (
        -- \`v\` es la lectura tal cual: la que se dibuja y la que da el mínimo.
        -- \`vc\` es la que entra en promedios, STEL y TWA, con los negativos en
        -- 0: un ppm negativo es deriva del cero del sensor, no gas, y restaba
        -- exposición (el SO₂ del 2026-08-24 marcó -2.1 a las 16:11:26 y dejaba
        -- el promedio del día en -0.01).
        SELECT t, valor::float8 AS v, GREATEST(valor::float8, 0) AS vc
        FROM (${filas}) AS fuente
      ),
      bins AS (
        SELECT date_bin(${cadencia}, t, TIMESTAMP '2000-01-01') AS b,
               AVG(vc) AS v, MIN(v) AS vmin, MAX(v) AS vmax, COUNT(*)::int AS n,
               MIN(t) AS tmin, MAX(t) AS tmax,
               -- Instante de la lectura más baja y de la más alta del bloque,
               -- no de la primera y la última: es lo que permite decir "el
               -- mínimo real fue 19.5 a las 06:39:14" dentro de un bloque cuyo
               -- promedio no cruza nada.
               (ARRAY_AGG(t ORDER BY v ASC, t))[1] AS t_vmin,
               (ARRAY_AGG(t ORDER BY v DESC, t))[1] AS t_vmax
        FROM lect
        GROUP BY 1
      ),
      dur AS (
        -- Cuánto estuvo vigente cada lectura: hasta la siguiente, topado en la
        -- cadencia nominal (los 26 min apagado no son exposición sostenida).
        -- LEAST ignora los NULL, así que sin el CASE la última lectura se
        -- llevaría una cadencia entera de exposición que nunca ocurrió.
        -- La siguiente se busca dentro del mismo día: la última lectura de
        -- una jornada no puede valer más porque la consulta incluya el día
        -- siguiente, o el TWA de ese día cambiaría con el rango (DEF-02).
        SELECT t, v, vc,
               CASE WHEN LEAD(t) OVER dia IS NULL THEN 0
                    ELSE LEAST(EXTRACT(EPOCH FROM (LEAD(t) OVER dia - t)), ${CADENCIA_MIN} * 60.0) END AS dt
        FROM lect
        WINDOW dia AS (PARTITION BY date_trunc('day', t) ORDER BY t)
      ),
      movil AS (
        -- Media de los últimos 15 min ponderada por tiempo, no por número de
        -- lecturas: en una ráfaga el detector graba cada 10 s y, contadas una
        -- a una, esas lecturas pesaban 30 veces más que una de 5 min. Así el
        -- gráfico STEL marcaba 0.47 ppm donde el cuarto de hora daba 0.23. De
        -- aquí salen la curva STEL y el STEL del resumen, así que coinciden.
        SELECT t, v, vc, dt,
               (SUM(vc * dt) OVER w / NULLIF(SUM(dt) OVER w, 0))::float8 AS media15,
               LEAST(SUM(dt) OVER w / 60.0, ${STEL_MIN})::float8 AS cob15
        FROM dur
        WINDOW w AS (ORDER BY t RANGE BETWEEN make_interval(mins => ${STEL_MIN}) PRECEDING AND CURRENT ROW)
      )
    `;
}

/**
 * Agregación hora a hora sobre la malla de `bins`: promedio, mínimo, máximo y
 * cuántos intervalos tuvieron dato. La `grilla` rellena las horas sin ninguna
 * lectura para que un corte se vea como corte y no como una hora que no existe.
 */
export function sqlHoras(intervalos: SQL): SQL {
  return sql`
      WITH ${intervalos},
      horas AS (
        SELECT date_trunc('hour', b) AS hora,
               SUM(n)::int AS n,
               COUNT(*)::int AS intervalos,
               to_char(MIN(tmin), 'HH24:MI') AS primera,
               to_char(MAX(tmax), 'HH24:MI') AS ultima,
               MIN(vmin) AS minimo,
               MAX(vmax) AS maximo,
               AVG(v)::float8 AS promedio
        FROM bins
        GROUP BY 1
      ),
      con_cambio AS (
        SELECT hora, n, intervalos, primera, ultima, minimo, maximo, promedio,
               promedio - LAG(promedio) OVER (ORDER BY hora) AS cambio,
               EXTRACT(EPOCH FROM (hora - LAG(hora) OVER (ORDER BY hora))) / 3600.0 AS horas_desde_anterior
        FROM horas
      ),
      grilla AS (
        SELECT generate_series(MIN(hora), MAX(hora), interval '1 hour') AS hora FROM horas
      )
      SELECT to_char(g.hora, 'YYYY-MM-DD"T"HH24:MI:SS') AS hora, c.n, c.intervalos, c.primera, c.ultima, c.minimo, c.maximo, c.promedio, c.cambio, c.horas_desde_anterior
      FROM grilla g
      LEFT JOIN con_cambio c USING (hora)
      ORDER BY g.hora
    `;
}

/**
 * Métricas de exposición de la serie. El STEL es el cuarto de hora de mayor
 * media móvil, prefiriendo los que llegan a 10 min de cobertura; el TWA es la
 * dosis del día que más acumuló, prefiriendo los días con al menos 6 h. En los
 * dos casos se devuelve la cobertura para que quien lo lea sepa si el número
 * es confiable o solo indicativo.
 */
export function sqlExposicion(intervalos: SQL): SQL {
  return sql`
      WITH ${intervalos},
      stel AS (
        SELECT t - make_interval(mins => ${STEL_MIN}) AS cuarto, media15 AS prom, cob15 AS cob FROM movil
        WHERE media15 IS NOT NULL
        ORDER BY (cob15 >= ${STEL_COBERTURA_MIN}) DESC, media15 DESC, t LIMIT 1
      ),
      dias AS (
        SELECT date_trunc('day', t) AS dia, SUM(vc * dt) AS dosis, SUM(dt) / 60.0 AS cob,
               MIN(t) AS primera, MAX(t) AS ultima, COUNT(*)::int AS lecturas,
               EXTRACT(EPOCH FROM (MAX(t) - MIN(t))) / 60.0 AS jornada
        FROM dur GROUP BY 1
      ),
      twa AS (
        SELECT dia, dosis, cob, jornada FROM dias
        ORDER BY (cob >= ${TWA_COBERTURA_MIN}) DESC, dosis DESC LIMIT 1
      ),
      pico AS (SELECT v, t FROM lect ORDER BY v DESC, t LIMIT 1),
      minimo AS (SELECT v, t FROM lect ORDER BY v ASC, t LIMIT 1),
      pasos AS (
        SELECT t, EXTRACT(EPOCH FROM (LEAD(t) OVER (PARTITION BY t::date ORDER BY t) - t)) / 60.0 AS minutos FROM lect
      ),
      totales AS (
        SELECT COUNT(*)::int AS lecturas,
               COUNT(*) FILTER (WHERE v < 0)::int AS negativas,
               (SELECT COUNT(*)::int FROM bins) AS intervalos,
               (SELECT COALESCE(SUM(dt), 0) / 60.0 FROM dur)::float8 AS cobertura_medida_min,
               (SELECT COALESCE(
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos >= 1),
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos > 0)
               ) FROM pasos)::float8 AS cadencia_min,
               (EXTRACT(EPOCH FROM (MAX(t) - MIN(t))) / 60.0)::float8 AS periodo_min
        FROM lect
      )
      SELECT totales.lecturas, totales.negativas, totales.intervalos, totales.periodo_min, totales.cobertura_medida_min, totales.cadencia_min,
             pico.v AS pico_valor, to_char(pico.t, 'YYYY-MM-DD"T"HH24:MI:SS') AS pico_hora,
             minimo.v AS min_valor, to_char(minimo.t, 'YYYY-MM-DD"T"HH24:MI:SS') AS min_hora,
             stel.prom::float8 AS stel_valor, to_char(stel.cuarto, 'YYYY-MM-DD"T"HH24:MI:SS') AS stel_inicio, stel.cob::float8 AS stel_cobertura,
             twa.dosis::float8 AS twa_dosis, to_char(twa.dia, 'YYYY-MM-DD') AS twa_fecha, twa.cob::float8 AS twa_cobertura,
             twa.jornada::float8 AS twa_jornada,
             COALESCE((SELECT jsonb_agg(jsonb_build_object(
               'fecha', to_char(d.dia, 'YYYY-MM-DD'), 'inicio', to_char(d.primera, 'YYYY-MM-DD"T"HH24:MI:SS'),
               'fin', to_char(d.ultima, 'YYYY-MM-DD"T"HH24:MI:SS'), 'lecturas', d.lecturas,
               'dosis', d.dosis, 'jornada_min', d.jornada, 'cobertura_min', d.cob,
               'cadencia_min', (SELECT COALESCE(
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY p.minutos) FILTER (WHERE p.minutos >= 1),
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY p.minutos) FILTER (WHERE p.minutos > 0)
               ) FROM pasos p WHERE p.t::date = d.dia::date)
             ) ORDER BY d.dia) FROM dias d), '[]'::jsonb) AS jornadas
      FROM totales
      LEFT JOIN pico ON TRUE
      LEFT JOIN minimo ON TRUE
      LEFT JOIN stel ON TRUE
      LEFT JOIN twa ON TRUE
    `;
}

/**
 * Cómo va el TWA de cada jornada, lectura a lectura, para la curva del
 * gráfico: la dosis acumulada del día repartida sobre la jornada de ESE día
 * (de su primera a su última lectura, con el mínimo de 8 h de `horasReparto`). Va sobre `movil`.
 *
 * Antes se repartía sobre la jornada del día elegido para el TWA, una sola
 * para todo el rango: con un día de 7 h y otro de 12 h, la curva del de 7 h
 * acababa en 2.92 ppm en vez de 4.375, el valor que da consultándolo solo.
 * Así cada curva acaba en el TWA de su día, consulte el rango que se consulte.
 */
export function sqlTwaAcumulado(): SQL {
  return sql`SUM(vc * dt) OVER (PARTITION BY date_trunc('day', t) ORDER BY t)
      / GREATEST(EXTRACT(EPOCH FROM (MAX(t) OVER (PARTITION BY date_trunc('day', t)) - MIN(t) OVER (PARTITION BY date_trunc('day', t)))), ${JORNADA_NORMA_H} * 3600.0)`;
}

/** El límite dibujado y los puntos que se conservan también son propios de cada día. */
export function sqlLimiteTwaJornada(limiteBase: number | null): SQL {
  const horas = sql`(EXTRACT(EPOCH FROM (MAX(t) OVER (PARTITION BY t::date) - MIN(t) OVER (PARTITION BY t::date))) / 3600.0)`;
  return sql`ROUND((${limiteBase}::numeric * CASE WHEN ${horas} <= 8 THEN 1
    ELSE GREATEST(0.1, (8 / NULLIF(${horas}, 0)) * ((24 - ${horas}) / 16)) END)::numeric, 3)`;
}

@Injectable()
export class AnalisisDatosService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AnalisisDatosService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  /**
   * Las lecturas importadas antes de existir `COLA_BUMP_MIN` siguen contando
   * el residuo del bump como exposición: al arrancar se marcan en todos los
   * programas. Es idempotente y, pasada la primera vez, no cambia nada.
   */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const n = (await this.marcarColaDeBump(null, null)).size;
      if (n > 0) this.logger.log(`Cola del bump: ${n} lecturas marcadas como prueba.`);
    } catch (e) {
      this.logger.warn(`No se pudo marcar la cola del bump: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** id del programa del espacio activo (el de la petición). Lo usa también el reporte. */
  async programaId(): Promise<string> {
    const ctx = programaActual();
    if (!ctx) throw new NotFoundException('No se pudo resolver el espacio de la petición: entra desde un espacio.');
    return ctx.id;
  }

  async detectores() { return consultarDetectores(this.db, await this.programaId()); }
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
    const filas = await this.db.execute<{ equipo: string; gases: string[]; gas_alarma: string | null;
      alarmas: number; horas: number; sin_registro: number; calibracion: DetectorFlota['estadoCalibracion']; proxima: string | null }>(
      sqlFlota(programaId, inicio, fin, params.hasta, sqlAlarmas(filtro)),
    );
    const todos = filas.map((f): DetectorFlota => {
      const d = { equipo: f.equipo, gas: f.gas_alarma ?? f.gases[0], gases: f.gases,
        alarmas: Number(f.alarmas), horasFueraLimite: Number(f.horas), jornadasSinRegistrar: Number(f.sin_registro),
        estadoCalibracion: f.calibracion, fechaProximaCalibracion: f.proxima };
      return { ...d, motivos: motivosFlota(d) };
    });
    const excepciones = todos.filter((d) => d.motivos.length > 0);
    return { desde: params.desde, hasta: params.hasta, totalEquipos: todos.length,
      equiposConExcepciones: excepciones.length, equipos: params.soloExcepciones ? excepciones : todos };
  }

  // ── Resumen ────────────────────────────────────────────────────────────────

  async resumen(): Promise<Resumen> {
    const programaId = await this.programaId();
    const [importaciones, series, umbrales] = await Promise.all([
      this.db
        .select({ importacion: gasImportaciones, sha256: gasArchivosOriginales.sha256, tamanoBytes: gasArchivosOriginales.tamanoBytes })
        .from(gasImportaciones)
        .leftJoin(gasArchivosOriginales, and(eq(gasArchivosOriginales.importacionId, gasImportaciones.id), eq(gasArchivosOriginales.programaId, programaId)))
        .where(eq(gasImportaciones.programaId, programaId))
        .orderBy(desc(gasImportaciones.createdAt)),
      this.seriesDisponibles(programaId),
      this.db.select().from(gasUmbrales).where(eq(gasUmbrales.programaId, programaId)).orderBy(gasUmbrales.gas),
    ]);
    return {
      importaciones: importaciones.map((i) => mapImportacion(i.importacion,
        i.sha256 !== null && i.tamanoBytes !== null ? { sha256: i.sha256, tamanoBytes: i.tamanoBytes } : null)),
      series,
      umbrales: umbrales.map(mapUmbral),
    };
  }

  private async seriesDisponibles(programaId: string): Promise<SerieDisponible[]> {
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
  async importar(buffer: Buffer, nombreArchivo: string, usuarioId: string | null, confirmarCadencia = false,
    detectores: EleccionDetector[] = []): Promise<ResultadoImportacion> {
    const leido = await this.leerArchivo(buffer, nombreArchivo);
    const faltantes = faltantesBlackline([{ tipo: leido.tipo, equipos: equiposDe(leido) }]);
    if (faltantes.length > 0) throw new BadRequestException(mensajeFaltantes(faltantes));
    this.exigirConfirmacionCadencia(revisarCadencia([{ nombreArchivo, filas: leido.filas }]), confirmarCadencia);
    await this.identificarDetectores([{ nombreArchivo, leido, error: null }], detectores);
    return this.guardarArchivo(leido, nombreArchivo, usuarioId);
  }

  /** Parsea sin tocar la base: el lote valida el juego completo antes de guardar. */
  private async leerArchivo(buffer: Buffer, nombreArchivo: string): Promise<ArchivoLeido> {
    // La copia se obtiene antes de que cualquier parser acceda al contenido.
    const archivoOriginal = prepararOriginal(Buffer.from(buffer), nombreArchivo);
    const esCsv = /\.csv$/i.test(nombreArchivo);
    const r = esCsv ? this.parsearCsvCrowcon(buffer) : await this.parsearExcel(buffer);
    const { filas, limites = [] } = r;
    // Un archivo sin lecturas pero con columnas de límite (el export de TWA) no
    // es un error: se registra igual y aporta los límites que declara el equipo.
    if (filas.length === 0 && limites.length === 0 && !(r.eventosDetectores?.length)) {
      throw new BadRequestException(
        esCsv
          ? 'El CSV no tiene lecturas reconocibles. Se espera el export de Crowcon: columna "Time" y una columna por gas, p. ej. "O2 (%vol)".'
          : 'El archivo no tiene lecturas reconocibles. Se acepta el export largo de Blackline ("Sensor Type", "Date/Time", "Device ID", "Sensor Reading", "Units"/"Sensor Units") y el ancho del Device Log / Device Report ("Date/Time" o "User_DateTime" más "Sensor 1 Type"/"Sensor 1 Reading").',
      );
    }
    return { ...r, esCsv, detectoresNuevos: [] as DetectorNuevo[], archivoOriginal };
  }

  private async guardarArchivo(
    leido: ArchivoLeido,
    nombreArchivo: string,
    usuarioId: string | null,
  ): Promise<ResultadoImportacion> {
    const programaId = await this.programaId();
    const { filas, total, omitidas, limites = [], tipo, nota, esCsv } = leido;
    const origen: OrigenLecturas = esCsv ? 'crowcon' : 'blackline';
    const fechas = [...filas, ...(leido.eventosDetectores ?? [])].map((f) => f.fechaLocal).sort();

    const importacion = await this.db.transaction(async (tx) => {
      await new DetectoresImportacion(this.db).registrar(tx, leido.detectoresNuevos ?? [], usuarioId);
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

      await tx.insert(gasArchivosOriginales).values({ id: imp.id, importacionId: imp.id, programaId,
        ...leido.archivoOriginal, creadoPor: usuarioId });

      let importadas = 0;
      for (let i = 0; i < filas.length; i += LOTE_INSERT) {
        const lote = filas.slice(i, i + LOTE_INSERT).map((f) => ({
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
            .values(escritas.map((r) => ({ lecturaId: r.id, importacionId: imp.id })))
            .onConflictDoNothing();
        }
      }

      const [final] = await tx
        .update(gasImportaciones)
        .set({ filasImportadas: importadas, filasDuplicadas: filas.length - importadas })
        .where(eq(gasImportaciones.id, imp.id))
        .returning();

      // Siembra los umbrales de los gases nuevos para que la pantalla ya los
      // tenga editables, y guarda aparte los que declara el archivo.
      const porGas = new Map(limites.map((l) => [l.gas, l]));
      const gases = [...new Set([...filas.map((f) => f.gas), ...porGas.keys()])];
      const ahora = new Date().toISOString();
      for (const gas of gases) {
        const lim = porGas.get(gas) ?? null;
        const unidad = filas.find((f) => f.gas === gas)?.unidad ?? lim?.unidad ?? '';
        // La primera importación de MINSUR inicia los gases cubiertos con la
        // referencia solicitada. Un gas ajeno al estándar queda sin límites.
        const candidato = UMBRALES_REFERENCIA[gas];
        const ref = programaActual()?.codigo.toUpperCase() === 'MINSUR' &&
          candidato?.fuenteNorma === REFERENCIA_SSO ? candidato : SIN_REFERENCIA;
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
          : insercion.onConflictDoNothing({ target: [gasUmbrales.programaId, gasUmbrales.gas] }));
      }

      await actualizarDetectoresImportados(tx, programaId, [...filas, ...(leido.eventosDetectores ?? [])]);
      return final;
    });

    // La cola del bump puede venir en otro archivo que el bump (el Device Log
    // no trae la fila "Gas bump"), así que se marca sobre la base, no aquí.
    const cola = await this.marcarColaDeBump(programaId, equipos(filas));
    for (const f of filas) if (cola.has(f.hash)) f.esPrueba = true;

    const [series, alertas] = await Promise.all([this.seriesDisponibles(programaId), this.alertasDeImportacion(programaId, filas)]);
    return {
      importacion: mapImportacion(importacion, leido.archivoOriginal),
      series,
      alertas,
      limitesEquipo: limites.map(({ unidad: _unidad, ...l }) => l),
      nota: nota ?? null,
    };
  }

  /**
   * Marca como prueba las lecturas que siguen a cada bump del equipo mientras
   * el gas no vuelve al nivel que tenía antes (`COLA_BUMP_MIN`). Devuelve el
   * hash de todas las de la cola, también las ya marcadas por otro archivo.
   */
  private async marcarColaDeBump(programaId: string | null, equiposLote: string[] | null): Promise<Set<string>> {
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
  private async leerLote(archivos: Array<{ buffer: Buffer; nombreArchivo: string }>) {
    if (archivos.length === 0) throw new BadRequestException('No llegó ningún archivo.');

    const leidos: Array<{ nombreArchivo: string; leido: ArchivoLeido | null; error: string | null }> = [];
    for (const a of archivos) {
      try {
        leidos.push({ nombreArchivo: a.nombreArchivo, leido: await this.leerArchivo(a.buffer, a.nombreArchivo), error: null });
      } catch (e) {
        leidos.push({
          nombreArchivo: a.nombreArchivo,
          leido: null,
          error: e instanceof BadRequestException ? e.message : 'No se pudo leer el archivo.',
        });
      }
    }
    const faltantes = faltantesBlackline(leidos.flatMap((l) => (l.leido ? [{ tipo: l.leido.tipo, equipos: equiposDe(l.leido) }] : [])));
    if (faltantes.length > 0) {
      const ilegibles = leidos.filter((l) => l.error);
      throw new BadRequestException(
        mensajeFaltantes(faltantes) +
          (ilegibles.length > 0 ? ` Además no se pudo leer: ${ilegibles.map((l) => `${l.nombreArchivo} (${l.error})`).join('; ')}.` : ''),
      );
    }

    if (leidos.every((a) => !a.leido)) throw new BadRequestException(leidos[0]?.error ?? 'No se pudo leer ningún archivo.');

    return leidos;
  }

  private revisionCadencia(leidos: Awaited<ReturnType<AnalisisDatosService['leerLote']>>): RevisionCadencia {
    return revisarCadencia(leidos.filter((a) => a.leido && (a.leido.tipo === 'largo' || a.leido.esCsv))
      .map((a) => ({ nombreArchivo: a.nombreArchivo, filas: a.leido!.filas })));
  }

  async revisarDetectores(archivos: Array<{ buffer: Buffer; nombreArchivo: string }>) {
    return new DetectoresImportacion(this.db).revisar(await this.leerLote(archivos));
  }

  private async identificarDetectores(leidos: Awaited<ReturnType<AnalisisDatosService['leerLote']>>, detectores: EleccionDetector[]) {
    const plan = await new DetectoresImportacion(this.db).planificar(leidos, detectores);
    leidos.forEach((a, indice) => {
      if (!a.leido) return;
      const asignaciones = plan.filter((p) => p.indice === indice);
      a.leido.filas = a.leido.filas.map((f) => {
        const asignacion = asignaciones.find((p) => p.anterior === null || p.anterior === f.equipo);
        if (!asignacion) throw new BadRequestException('No se pudo identificar el detector de todas las lecturas.');
        return { ...f, equipo: asignacion.numeroSerie,
          hash: hashLectura(f.gas, asignacion.numeroSerie, f.fechaLocal, f.valor, f.unidad) };
      });
      a.leido.detectoresNuevos = asignaciones.flatMap((p) => p.nuevo ? [p.nuevo] : []);
    });
  }

  async previsualizarLote(archivos: Array<{ buffer: Buffer; nombreArchivo: string }>, detectores?: EleccionDetector[]): Promise<RevisionCadencia> {
    const leidos = await this.leerLote(archivos);
    if (detectores !== undefined) await this.identificarDetectores(leidos, detectores);
    return this.revisionCadencia(leidos);
  }

  private exigirConfirmacionCadencia(revision: RevisionCadencia, confirmar: boolean) {
    if (revision.requiereConfirmacion && !confirmar)
      throw new ConflictException({ statusCode: 409, code: 'CADENCIA_REQUIERE_CONFIRMACION',
        message: 'Revisa la cadencia antes de importar y confirma si deseas continuar.', revision });
  }

  async importarLote(
    archivos: Array<{ buffer: Buffer; nombreArchivo: string }>,
    usuarioId: string | null,
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ): Promise<ResultadoLoteImportacion> {
    const leidos = await this.leerLote(archivos);
    this.exigirConfirmacionCadencia(this.revisionCadencia(leidos), confirmarCadencia);
    await this.identificarDetectores(leidos, detectores);

    const resultados: ArchivoLote[] = [];
    const alertas: AlertaImportacion[] = [];
    const limitesEquipo: LimiteEquipoImportado[] = [];
    // Primero el que trae el Gas bump: así la cola del bump ya está marcada
    // cuando se calculan las excedencias del Device Log, que no lo trae.
    const conBump = (l: (typeof leidos)[number]) => (l.leido?.filas.some((f) => f.esPrueba) ? 0 : 1);
    for (const a of [...leidos].sort((x, y) => conBump(x) - conBump(y))) {
      try {
        if (!a.leido) throw new BadRequestException(a.error ?? 'No se pudo leer el archivo.');
        const r = await this.guardarArchivo(a.leido, a.nombreArchivo, usuarioId);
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
          error: e instanceof BadRequestException || e instanceof ConflictException ? e.message : 'No se pudo importar el archivo.',
        });
      }
    }
    if (resultados.every((r) => r.importacion === null)) {
      throw new BadRequestException(resultados[0].error ?? 'No se pudo importar ninguno de los archivos.');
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
    const filas = await this.db.execute<{ origen: OrigenLecturas; tipo: TipoExport; equipos: string[] | null }>(sql`
      SELECT i.origen, i.tipo_export AS tipo,
             ARRAY_REMOVE(ARRAY_AGG(DISTINCT l.equipo), NULL) AS equipos
      FROM gas_importaciones i
      LEFT JOIN gas_lectura_fuentes f ON f.importacion_id = i.id
      LEFT JOIN gas_lecturas l ON l.id = f.lectura_id
      WHERE i.programa_id = ${programaId}
      GROUP BY i.id, i.origen, i.tipo_export
    `);

    const origen: OrigenLecturas = filas.length > 0 && filas.every((f) => f.origen === 'crowcon') ? 'crowcon' : 'blackline';
    const archivos = filas.filter((f) => esTipoExport(f.tipo)).map((f) => ({ tipo: f.tipo, equipos: f.equipos ?? [] }));
    const cubierto = new Set<AporteExport>();
    for (const a of archivos) for (const aporte of APORTES[a.tipo]) cubierto.add(aporte);

    // Crowcon es un solo CSV y no declara ni eventos ni límites: pedírselos
    // sería marcarle para siempre un hueco que su consola no puede llenar.
    const esperados: AporteExport[] = origen === 'crowcon' ? ['lecturas'] : ['lecturas', 'eventos', 'exposicion', 'limites'];

    // El mismo juicio que rechaza un lote incompleto, ahora sobre lo guardado.
    // Sin esto, perder un archivo a mitad de la subida —porque el proceso se
    // cayó entre dos— dejaba la jornada sin un obligatorio y la pantalla decía
    // que estaba todo cubierto: DEF-05. `faltantesBlackline` ya se aplica al
    // importar, pero solo contra los archivos de ese lote, y un lote que nunca
    // llegó a terminar no vuelve a pasar por ahí.
    const jornadasIncompletas = faltantesBlackline(archivos).map((j) => ({
      ...j,
      nombres: j.faltan.map((t) => NOMBRE_OBLIGATORIO[t] ?? t),
    }));

    return {
      origen,
      cubierto: esperados.filter((a) => cubierto.has(a)),
      falta: esperados.filter((a) => !cubierto.has(a)),
      jornadasIncompletas,
    };
  }

  async estadoGases(params: { equipo: string; desde?: string; hasta?: string }): Promise<EstadoGas[]> {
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
               CASE WHEN (u.limite_inferior IS NOT NULL AND h.minimo <= u.limite_inferior)
                      OR (u.limite_superior IS NOT NULL AND h.maximo >= u.limite_superior)
                    THEN true ELSE false END AS fuera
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
      pico: f.pico_valor !== null ? { valor: Number(f.pico_valor), hora: iso(f.pico_hora) } : null,
      minimo: f.min_valor !== null ? { valor: Number(f.min_valor), hora: iso(f.min_hora) } : null,
    }));
  }

  /** Series del archivo con lecturas fuera de los límites vigentes del gas. */
  private async alertasDeImportacion(programaId: string, filas: FilaLectura[]): Promise<AlertaImportacion[]> {
    const umbrales = new Map(
      (await this.db.select().from(gasUmbrales).where(eq(gasUmbrales.programaId, programaId))).map((u) => [u.gas, mapUmbral(u)]),
    );
    const porSerie = new Map<string, AlertaImportacion>();
    for (const f of filas) {
      // El Gas bump queda fuera igual que en la serie y en las jornadas: es gas patrón soplado
      // al sensor en la prueba de respuesta, no atmósfera del área. Sin esto el único archivo
      // que trae esa fila (el Device Report) avisa de una excedencia que nadie respiró.
      if (f.esPrueba) continue;
      const u = umbrales.get(f.gas);
      if (!u || (u.limiteInferior === null && u.limiteSuperior === null)) continue;
      // Tocar el punto de ajuste ya es excedencia, no pasarlo por un decimal: el propio detector
      // registró su evento de alarma con la lectura justo en 19.5 %vol de O₂.
      const bajo = u.limiteInferior !== null && f.valor <= u.limiteInferior;
      const sobre = u.limiteSuperior !== null && f.valor >= u.limiteSuperior;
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
      if (f.valor < a.minimo.valor) a.minimo = { valor: f.valor, hora: f.fechaLocal };
      if (f.valor > a.maximo.valor) a.maximo = { valor: f.valor, hora: f.fechaLocal };
      if (f.fechaLocal < a.desde) a.desde = f.fechaLocal;
      if (f.fechaLocal > a.hasta) a.hasta = f.fechaLocal;
      porSerie.set(clave, a);
    }
    return [...porSerie.values()].sort((x, y) => x.equipo.localeCompare(y.equipo) || x.gas.localeCompare(y.gas));
  }

  private async parsearExcel(buffer: Buffer): Promise<ResultadoParseo> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    } catch {
      throw new BadRequestException('No se pudo leer el archivo. Debe ser un Excel (.xlsx) exportado desde Blackline.');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('El libro no tiene hojas.');

    const filasExcel: ExcelJS.Row[] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      filasExcel.push(row);
    });
    const lecturas = this.parsearLecturasExcel(filasExcel);
    const eventosDetectores = eventosDetectoresExcel(filasExcel, parseFechaLocal);
    if (!lecturas.filas.length && !lecturas.limites?.length && eventosDetectores.length) {
      return { ...lecturas, total: eventosDetectores.length, omitidas: 0, eventosDetectores,
        nota: 'Se actualizaron los eventos de los detectores. Este archivo no aporta lecturas de exposición.' };
    }
    return { ...lecturas, eventosDetectores };
  }

  private parsearLecturasExcel(filasExcel: ExcelJS.Row[]): ResultadoParseo {
    if (filasExcel.length === 0) return { filas: [], total: 0, omitidas: 0, tipo: 'desconocido' };

    // El encabezado puede no estar en la primera fila.
    let idxEncabezado = -1;
    let idx: Record<string, number> = {};
    for (let i = 0; i < Math.min(filasExcel.length, 20); i++) {
      const candidato = mapearColumnas(filasExcel[i]);
      if (columna(candidato, 'sensor type') >= 0 && columna(candidato, ...NOMBRES_LECTURA) >= 0) {
        idxEncabezado = i;
        idx = candidato;
        break;
      }
    }
    if (idxEncabezado < 0) {
      // El export de TWA trae "Sensor Type" y el acumulado, pero ninguna
      // lectura instantánea: no puede ser una serie. Aun así vale la pena
      // importarlo, porque es el único que declara el "TWA Limit" del equipo.
      for (let i = 0; i < Math.min(filasExcel.length, 20); i++) {
        const candidato = mapearColumnas(filasExcel[i]);
        if (columna(candidato, 'sensor type') >= 0 && columna(candidato, 'twa reading', 'promedio de twa reading') >= 0) {
          const datos = filasExcel.slice(i + 1);
          const limites = leerLimitesEquipo(datos, candidato);
          if (limites.length > 0)
            return {
              filas: [],
              total: datos.length,
              omitidas: datos.length,
              limites,
              tipo: 'pivot-twa',
              nota: 'Este export trae el TWA acumulado, no la lectura instantánea: no se importa como serie. Sí aporta el "TWA Limit" que declara el equipo.',
            };
          throw new BadRequestException(
            'Este export solo trae el TWA acumulado, no la lectura instantánea, así que no se puede dibujar como serie. El TWA ya viene dentro del export con "STEL Reading"/"TWA Reading": importa ese archivo.',
          );
        }
      }
      return this.parsearFilasAncho(filasExcel);
    }

    // El pivot de "Promedio de Sensor Reading" mide otra cosa que el detector:
    // agrupa por minuto y aplasta las ráfagas de 10 s. Importarlo como serie
    // mete una lectura que nunca existió al lado de la buena —el 06:39:14 del
    // 2026-08-24 llega como O₂ 19.55 mientras los otros tres exports traen el
    // 19.5 que disparó la alarma— y como el valor entra en el hash de
    // identidad, las dos conviven en el mismo segundo. Se importa solo por sus
    // columnas de límite, igual que el de TWA.
    const datosPivot = filasExcel.slice(idxEncabezado + 1);
    if (columna(idx, ...NOMBRES_LECTURA_CRUDA) < 0 && columna(idx, ...NOMBRES_LECTURA_PROMEDIADA) >= 0) {
      const limites = leerLimitesEquipo(datosPivot, idx);
      if (limites.length > 0)
        return {
          filas: [],
          total: datosPivot.length,
          omitidas: datosPivot.length,
          limites,
          tipo: 'pivot-promedio',
          nota:
            'Este export promedia las lecturas por minuto, así que no es la serie del detector: no se importa como tal. ' +
            'Sí aporta los límites que declara el equipo. La serie real está en el export con "Sensor Reading".',
        };
      throw new BadRequestException(
        'Este export trae la lectura promediada por minuto, no la que transmitió el detector, así que no se puede dibujar como serie. Importa el export con "Sensor Reading" (el que además trae "STEL Reading"/"TWA Reading").',
      );
    }

    const cGas = columna(idx, 'sensor type');
    const cFecha = columna(idx, 'date/time', 'date time', 'datetime', 'fecha/hora', 'incident date');
    const cValor = columna(idx, ...NOMBRES_LECTURA);
    const cUnidad = columna(idx, 'units', 'unit', 'sensor units', 'sensor unit');
    const cStel = columna(idx, 'stel reading', 'stel', 'promedio de stel reading');
    const cTwa = columna(idx, 'twa reading', 'twa', 'promedio de twa reading');
    const cPico = columna(idx, 'peak reading');
    const cEvento = columna(idx, 'event type', 'event_type');
    // La tabla dinámica no trae "Device ID": el número de equipo va en "User".
    const cEquipo = columna(idx, 'device id', 'device', 'user');
    const cUsuario = columna(idx, 'user');
    const cOrg = columna(idx, 'organization');
    const cGrupo = columna(idx, 'group');
    const cZona = columna(idx, 'zone name', 'zone');
    const cTz = columna(idx, 'time zone', 'timezone');
    const cModo = columna(idx, 'mode');
    const cBomba = columna(idx, 'pump');
    const cLon = columna(idx, 'longitude');
    const cLat = columna(idx, 'latitude');
    if (cFecha < 0 || cEquipo < 0 || cUnidad < 0) return this.parsearFilasAncho(filasExcel);

    const celda = (row: ExcelJS.Row, c: number): unknown => (c < 0 ? null : row.getCell(c + 1).value);

    const filas: FilaLectura[] = [];
    let omitidas = 0;
    const datos = filasExcel.slice(idxEncabezado + 1);
    for (const row of datos) {
      const gas = cellText(celda(row, cGas)).trim().toUpperCase().slice(0, 20);
      const equipoRaw = cellText(celda(row, cEquipo)).trim();
      const equipo = equipoRaw ? serieDetector(equipoRaw) : '';
      const fechaLocal = parseFechaLocal(celda(row, cFecha));
      const valor = parseNumero(celda(row, cValor));
      const unidad = normalizarUnidad(cellText(celda(row, cUnidad))).slice(0, 20);
      if (!gas || !equipo || !fechaLocal || valor === null || !unidad) {
        omitidas += 1;
        continue;
      }
      const usuario = textoONull(celda(row, cUsuario), 200);
      const longitud = parseNumero(celda(row, cLon));
      const latitud = parseNumero(celda(row, cLat));
      // "Peak Reading" no trae un número sino la marca "Peak": es el instante
      // que el detector guardó como pico del episodio.
      const evento = textoONull(celda(row, cEvento), 60) ?? (cellText(celda(row, cPico)).trim() ? 'Peak reading' : null);
      const hash = hashLectura(gas, equipo, fechaLocal, valor, unidad);
      filas.push({
        gas,
        equipo,
        origen: 'blackline',
        usuario,
        organizacion: textoONull(celda(row, cOrg), 200),
        grupo: textoONull(celda(row, cGrupo), 200),
        zona: textoONull(celda(row, cZona), 200),
        fechaLocal,
        zonaHoraria: textoONull(celda(row, cTz), 60),
        modo: textoONull(celda(row, cModo), 80),
        bomba: textoONull(celda(row, cBomba), 20),
        valor,
        unidad,
        longitud,
        latitud,
        evento,
        eventos: evento ? [evento] : [],
        esPrueba: EVENTOS_PRUEBA.has(normalizarTexto(evento ?? '')),
        stelEquipo: parseNumero(celda(row, cStel)),
        twaEquipo: parseNumero(celda(row, cTwa)),
        hash,
      });
    }
    return { filas: deduplicarFilas(filas), total: datos.length, omitidas, limites: leerLimitesEquipo(datos, idx), tipo: 'largo' };
  }


  /**
   * Formato ancho de Blackline: un instante por fila y los sensores repartidos
   * en columnas ("Sensor 1 Type"/"Sensor 1 Reading"/"Sensor 1 Unit" en el
   * Device Log, "Sensor_1_Gas"/"Sensor_1_Reading"/"Sensor_1_Unit" en el Device
   * Report). Es el único formato que trae "Event Type", y por tanto las
   * alarmas, el Gas bump y las ráfagas de 10 s con su contexto.
   *
   * El Device Log declara hasta 11 sensores aunque solo 3 estén conectados: un
   * par sin nombre de gas se descarta aunque traiga lectura (Sensor 4 llega con
   * 0.0000 ppm y sin tipo). Las filas de servicio ("Logged on", "Device
   * status") no traen ninguna lectura: cuentan como omitidas, no como error.
   */
  private parsearFilasAncho(filasExcel: ExcelJS.Row[]): ResultadoParseo {
    const nombresFecha = ['date/time', 'date time', 'datetime', 'user_datetime', 'user datetime', 'fecha/hora'];

    let idxEncabezado = -1;
    let idx: Record<string, number> = {};
    for (let i = 0; i < Math.min(filasExcel.length, 20); i++) {
      const candidato = mapearColumnasAncho(filasExcel[i]);
      const tieneFecha = columna(candidato, ...nombresFecha) >= 0;
      const tieneSensor = columna(candidato, 'sensor 1 type', 'sensor 1 gas') >= 0 && columna(candidato, 'sensor 1 reading') >= 0;
      if (tieneFecha && tieneSensor) {
        idxEncabezado = i;
        idx = candidato;
        break;
      }
    }
    if (idxEncabezado < 0) return { filas: [], total: filasExcel.length, omitidas: filasExcel.length, tipo: 'desconocido' };

    // Los dos exports anchos se distinguen por cómo nombran el sensor: el
    // Device Report escribe "Sensor_1_Gas" y el Device Log "Sensor 1 Type".
    // Importa saberlo porque solo el Report trae la fila de "Gas bump", y
    // porque cada uno tiene lecturas que al otro le faltan.
    const tipo: TipoExport = columna(idx, 'sensor 1 gas') >= 0 ? 'device-report' : 'device-log';

    const cFecha = columna(idx, ...nombresFecha);
    const cEquipo = columna(idx, 'device id', 'unit_id', 'unit id', 'device');
    const cEvento = columna(idx, 'event type', 'event_type');
    const cUsuario = columna(idx, 'user', 'device_user_name', 'device user name');
    const cOrg = columna(idx, 'organization');
    const cGrupo = columna(idx, 'group');
    const cZona = columna(idx, 'zone name', 'zone');
    const cTz = columna(idx, 'time zone', 'timezone');
    const cModo = columna(idx, 'mode');
    const cBomba = columna(idx, 'pump');
    const cLon = columna(idx, 'longitude');
    const cLat = columna(idx, 'latitude');
    if (cEquipo < 0) return { filas: [], total: filasExcel.length - 1, omitidas: filasExcel.length - 1, tipo };

    // Columnas de cada sensor, resueltas una sola vez.
    const sensores: { cTipo: number; cValor: number; cUnidad: number }[] = [];
    for (let n = 1; n <= MAX_SENSORES_ANCHO; n++) {
      const cTipo = columna(idx, `sensor ${n} type`, `sensor ${n} gas`);
      const cValor = columna(idx, `sensor ${n} reading`);
      const cUnidad = columna(idx, `sensor ${n} unit`, `sensor ${n} units`);
      if (cTipo >= 0 && cValor >= 0) sensores.push({ cTipo, cValor, cUnidad });
    }
    if (sensores.length === 0) return { filas: [], total: filasExcel.length - 1, omitidas: filasExcel.length - 1, tipo };

    const celda = (row: ExcelJS.Row, c: number): unknown => (c < 0 ? null : row.getCell(c + 1).value);

    const filas: FilaLectura[] = [];
    let omitidas = 0;
    const datos = filasExcel.slice(idxEncabezado + 1);
    for (const row of datos) {
      const equipoRaw = cellText(celda(row, cEquipo)).trim();
      const equipo = equipoRaw ? serieDetector(equipoRaw) : '';
      const fechaLocal = parseFechaLocal(celda(row, cFecha)) ?? parseFechaCorta(cellText(celda(row, cFecha)));
      if (!equipo || !fechaLocal) {
        omitidas += 1;
        continue;
      }
      const evento = textoONull(celda(row, cEvento), 60);
      const esPrueba = EVENTOS_PRUEBA.has(normalizarTexto(evento ?? ''));
      const usuario = textoONull(celda(row, cUsuario), 200);
      const longitud = parseNumero(celda(row, cLon));
      const latitud = parseNumero(celda(row, cLat));
      const organizacion = textoONull(celda(row, cOrg), 200);
      const grupo = textoONull(celda(row, cGrupo), 200);
      const zona = textoONull(celda(row, cZona), 200);
      const zonaHoraria = textoONull(celda(row, cTz), 60);
      const modo = textoONull(celda(row, cModo), 80);
      const bomba = textoONull(celda(row, cBomba), 20);

      let leidas = 0;
      for (const sensor of sensores) {
        const gas = cellText(celda(row, sensor.cTipo)).trim().toUpperCase().slice(0, 20);
        const valor = parseNumero(celda(row, sensor.cValor));
        const unidad = normalizarUnidad(cellText(celda(row, sensor.cUnidad))).slice(0, 20);
        // Sin nombre de gas la lectura no se puede atribuir a nada (Sensor 4
        // del Device Log): se descarta en silencio, no es un error de la fila.
        if (!gas || valor === null || !unidad) continue;
        const hash = hashLectura(gas, equipo, fechaLocal, valor, unidad);
        filas.push({
          gas,
          equipo,
          origen: 'blackline',
          usuario,
          organizacion,
          grupo,
          zona,
          fechaLocal,
          zonaHoraria,
          modo,
          bomba,
          valor,
          unidad,
          longitud,
          latitud,
          evento,
          eventos: evento ? [evento] : [],
          esPrueba,
          stelEquipo: null,
          twaEquipo: null,
          hash,
        });
        leidas += 1;
      }
      if (leidas === 0) omitidas += 1;
    }
    return { filas: deduplicarFilas(filas), total: datos.length, omitidas, tipo };
  }

  /**
   * CSV de Crowcon: formato ancho. Primera fila "Time,<gas (unidad)>,…"; cada
   * fila siguiente es una lectura por minuto de todos los gases a la vez. No
   * trae identificador de equipo: se resuelve contra el catálogo antes de guardar.
   */
  private parsearCsvCrowcon(buffer: Buffer): ResultadoParseo {
    const texto = buffer.toString('utf8').replace(/^\uFEFF/, '');
    const lineas = texto.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lineas.length === 0) return { filas: [], total: 0, omitidas: 0, tipo: 'crowcon' };

    // Encabezado: "Time" y columnas "GAS (unidad)".
    let idxEncabezado = -1;
    let cFecha = -1;
    let gases: Array<{ col: number; gas: string; unidad: string }> = [];
    for (let i = 0; i < Math.min(lineas.length, 20); i++) {
      const celdas = partirCsv(lineas[i]);
      const iTime = celdas.findIndex((c) => ['time', 'date/time', 'fecha', 'fecha/hora', 'datetime'].includes(normalizarTexto(c)));
      if (iTime < 0) continue;
      const candidatos = celdas
        .map((c, col) => ({ col, m: c.match(/^\s*([A-Za-z0-9]+)\s*\((.+?)\)\s*$/) }))
        .filter((x): x is { col: number; m: RegExpMatchArray } => x.m !== null && x.col !== iTime)
        .map((x) => ({ col: x.col, gas: x.m[1].toUpperCase().slice(0, 20), unidad: x.m[2].trim().slice(0, 20) }));
      if (candidatos.length === 0) continue;
      idxEncabezado = i;
      cFecha = iTime;
      gases = candidatos;
      break;
    }
    if (idxEncabezado < 0) return { filas: [], total: lineas.length, omitidas: lineas.length, tipo: 'crowcon' };

    // Solo sirve durante el parseo. Antes de guardar se exige la serie del catálogo.
    const equipo = 'Detector por identificar';
    const filas: FilaLectura[] = [];
    let omitidas = 0;
    const datos = lineas.slice(idxEncabezado + 1);
    for (const linea of datos) {
      const celdas = partirCsv(linea);
      const fechaLocal = parseFechaCrowcon(celdas[cFecha] ?? '');
      if (!fechaLocal) {
        omitidas += 1;
        continue;
      }
      let alguna = false;
      for (const g of gases) {
        const valor = parseNumero(celdas[g.col]);
        if (valor === null) continue;
        alguna = true;
        const hash = hashLectura(g.gas, equipo, fechaLocal, valor, g.unidad);
        filas.push({
          gas: g.gas,
          equipo,
          origen: 'crowcon',
          usuario: null,
          organizacion: null,
          grupo: null,
          zona: null,
          fechaLocal,
          zonaHoraria: null,
          modo: null,
          bomba: null,
          valor,
          unidad: g.unidad,
          longitud: null,
          latitud: null,
          evento: null,
          eventos: [],
          esPrueba: false,
          stelEquipo: null,
          twaEquipo: null,
          hash,
        });
      }
      if (!alguna) omitidas += 1;
    }
    return { filas, total: datos.length, omitidas, tipo: 'crowcon' };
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
    const [original] = await this.db.select().from(gasArchivosOriginales)
      .where(and(eq(gasArchivosOriginales.id, id), eq(gasArchivosOriginales.programaId, programaId))).limit(1);
    if (!original) throw new NotFoundException('No hay archivo original disponible para esta importación.');
    return { nombreArchivo: original.nombreArchivo, tipoMime: original.tipoMime, sha256: original.sha256,
      contenido: verificarOriginal(original) };
  }

  private async registrarEliminaciones(tx: PostgresJsDatabase<typeof schema>, importaciones: Array<typeof gasImportaciones.$inferSelect>,
    usuarioId: string | null, ip: string | null) {
    if (!importaciones.length) return;
    const [actor] = usuarioId ? await tx.select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1) : [];
    const originales = await tx.select({ id: gasArchivosOriginales.id, sha256: gasArchivosOriginales.sha256,
      tamanoBytes: gasArchivosOriginales.tamanoBytes }).from(gasArchivosOriginales)
      .where(inArray(gasArchivosOriginales.importacionId, importaciones.map((i) => i.id)));
    const porId = new Map(originales.map((o) => [o.id, o]));
    await tx.insert(auditoriaAcciones).values(importaciones.map((i) => ({
      usuarioId, ipOrigen: ip, accion: ACCION_ELIMINAR_IMPORTACION, tablaAfectada: 'gas_importaciones', registroId: i.id,
      createdAt: sql`clock_timestamp()`,
      datosAntes: { programaId: i.programaId, nombreArchivo: i.nombreArchivo, origen: i.origen,
        filasImportadas: i.filasImportadas, usuarioId,
        usuarioNombre: actor ? `${actor.nombres ?? ''} ${actor.apellidos ?? ''}`.trim() : null,
        originalId: porId.get(i.id)?.id ?? null, sha256: porId.get(i.id)?.sha256 ?? null,
        tamanoBytes: porId.get(i.id)?.tamanoBytes ?? null },
    })));
  }

  async historialImportaciones() {
    const programaId = await this.programaId();
    const filas = await this.db.select({ id: auditoriaAcciones.id, fecha: auditoriaAcciones.createdAt,
      importacionId: auditoriaAcciones.registroId, usuarioId: auditoriaAcciones.usuarioId, datos: auditoriaAcciones.datosAntes })
      .from(auditoriaAcciones).where(and(eq(auditoriaAcciones.accion, ACCION_ELIMINAR_IMPORTACION),
        sql`${auditoriaAcciones.datosAntes}->>'programaId' = ${programaId}`))
      .orderBy(desc(auditoriaAcciones.createdAt), desc(auditoriaAcciones.id)).limit(100);
    return filas.map((f) => {
      const datos = f.datos as { nombreArchivo: string; usuarioId: string | null; usuarioNombre: string | null;
        originalId: string | null; sha256: string | null; tamanoBytes: number | null };
      return { id: f.id, importacionId: f.importacionId!, fecha: new Date(f.fecha).toISOString(),
        nombreArchivo: datos.nombreArchivo, usuarioId: datos.usuarioId ?? f.usuarioId,
        usuario: datos.usuarioNombre, originalDisponible: !!datos.originalId,
        originalSha256: datos.sha256, originalTamanoBytes: datos.tamanoBytes };
    });
  }

  async eliminarImportacion(id: string, usuarioId: string | null = null, ip: string | null = null): Promise<void> {
    const programaId = await this.programaId();
    await this.db.transaction(async (tx) => {
      const [existe] = await tx
        .select()
        .from(gasImportaciones)
        .where(and(eq(gasImportaciones.id, id), eq(gasImportaciones.programaId, programaId)))
        .limit(1).for('update');
      if (!existe) throw new NotFoundException('Importación no encontrada.');

      await this.registrarEliminaciones(tx, [existe], usuarioId, ip);

      await tx.delete(gasLecturaFuentes).where(eq(gasLecturaFuentes.importacionId, id));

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

      await tx.delete(gasImportaciones).where(and(eq(gasImportaciones.id, id), eq(gasImportaciones.programaId, programaId)));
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
  async limpiarImportaciones(usuarioId: string | null = null, ip: string | null = null): Promise<{ eliminadas: number }> {
    const programaId = await this.programaId();
    return this.db.transaction(async (tx) => {
      const importaciones = await tx.select().from(gasImportaciones)
        .where(eq(gasImportaciones.programaId, programaId)).orderBy(gasImportaciones.id).for('update');
      await this.registrarEliminaciones(tx, importaciones, usuarioId, ip);
      if (importaciones.length) {
        const ids = importaciones.map((i) => i.id);
        // Las referencias compuestas de tenant también deben quedar resueltas
        // antes de eliminar los padres, además de sus cascadas individuales.
        await tx.delete(gasLecturaFuentes).where(inArray(gasLecturaFuentes.importacionId, ids));
        await tx.delete(gasLecturas).where(eq(gasLecturas.programaId, programaId));
        await tx.delete(gasImportaciones).where(inArray(gasImportaciones.id, ids));
      }
      return { eliminadas: importaciones.length };
    });
  }

  // ── Umbrales ───────────────────────────────────────────────────────────────

  /**
   * Guarda los límites VIGENTES de un gas y deja constancia en
   * `auditoria_acciones` de quién, cuándo y qué valores cambió (HU-17). Los
   * que trae el equipo no pasan por aquí: solo los escribe la importación.
   * Guardar sin cambiar nada no deja registro.
   */
  async guardarUmbral(gas: string, input: GuardarUmbralInput, usuarioId: string | null = null, ip: string | null = null): Promise<Umbral> {
    if (
      input.limiteInferior !== null && input.limiteSuperior !== null &&
      input.limiteInferior >= input.limiteSuperior
    ) {
      throw new BadRequestException('El límite inferior debe ser menor que el límite superior.');
    }
    if (input.evacuacion !== null && input.limiteSuperior !== null && input.limiteSuperior >= input.evacuacion) {
      throw new BadRequestException('La alarma baja (acción) debe ser menor que la alarma alta (evacuación).');
    }
    const programaId = await this.programaId();
    const gasLimpio = gas.trim().toUpperCase();
    const fuenteDeclarada = input.fuenteNorma?.trim() || null;
    if (fuenteDeclarada === REFERENCIA_SSO &&
      (UMBRALES_REFERENCIA[gasLimpio]?.fuenteNorma !== REFERENCIA_SSO || !sigueSiendoNorma(gasLimpio, input))) {
      throw new BadRequestException('Los valores cambiaron; indica la fuente que respalda los límites configurados.');
    }
    return this.db.transaction(async (tx) => {
      // Serializa las ediciones del mismo gas. El estado anterior debe leerse
      // dentro de la transacción y con bloqueo para que la auditoría refleje
      // el último valor confirmado, incluso con dos configuradores a la vez.
      const [existente] = await tx
        .select()
        .from(gasUmbrales)
        .where(and(eq(gasUmbrales.programaId, programaId), eq(gasUmbrales.gas, gasLimpio)))
        .limit(1)
        .for('update');
      if (!existente) throw new NotFoundException(`No hay umbral para el gas "${gasLimpio}" en este espacio.`);
      const limitesCambiaron = !(['limiteInferior', 'limiteSuperior', 'evacuacion', 'stel', 'twa'] as const)
        .every((campo) => num(existente[campo]) === input[campo]);
      if (limitesCambiaron && fuenteDeclarada !== null && fuenteDeclarada === existente.fuenteNorma) {
        throw new BadRequestException('Los límites cambiaron; indica una fuente actualizada o deja la fuente vacía.');
      }
      const antes = valoresUmbral(existente);
      const valores: ValoresUmbral = {
        limiteInferior: input.limiteInferior,
        limiteSuperior: input.limiteSuperior,
        evacuacion: input.evacuacion,
        holgura: input.holgura,
        stel: input.stel,
        twa: input.twa,
        umbralCambio: input.umbralCambio,
        toleranciaDeriva: input.toleranciaDeriva ?? antes.toleranciaDeriva ?? 0,
      };
      const fuenteNueva = input.fuenteNorma === undefined
        ? (limitesCambiaron ? null : existente.fuenteNorma)
        : fuenteDeclarada;
      const valoresCambiaron = CAMPOS_UMBRAL_EDITABLES.some(
        (campo) => antes[campo] !== valores[campo],
      );
      if (!valoresCambiaron && fuenteNueva === existente.fuenteNorma) {
        return mapUmbral(existente);
      }
      const [actualizado] = await tx
        .update(gasUmbrales)
        .set({
          limiteInferior: texto(input.limiteInferior),
          limiteSuperior: texto(input.limiteSuperior),
          evacuacion: texto(input.evacuacion),
          holgura: texto(input.holgura),
          stel: texto(input.stel),
          twa: texto(input.twa),
          umbralCambio: String(input.umbralCambio),
          toleranciaDeriva: String(valores.toleranciaDeriva),
          // Al cambiar un valor normativo sin indicar una nueva fuente, la
          // cita anterior deja de ser válida. Los ajustes de pantalla no
          // invalidan los límites configurados.
          fuenteNorma: fuenteNueva,
          updatedAt: sql`now()`,
        })
        .where(eq(gasUmbrales.id, existente.id))
        .returning();
      const despues = valoresUmbral(actualizado);
      if (valoresCambiaron || fuenteNueva !== existente.fuenteNorma) {
        await tx.insert(auditoriaAcciones).values({
          usuarioId,
          accion: ACCION_UMBRAL,
          tablaAfectada: 'gas_umbrales',
          registroId: existente.id,
          datosAntes: { programaId, gas: gasLimpio, ...antes, fuenteNorma: existente.fuenteNorma },
          datosDespues: { programaId, gas: gasLimpio, ...despues, fuenteNorma: actualizado.fuenteNorma },
          ipOrigen: ip?.slice(0, 45) ?? null,
        });
      }
      return mapUmbral(actualizado);
    });
  }

  /** Cambios de los límites vigentes de un gas en el espacio, del más reciente al más antiguo (HU-17). */
  async historialUmbral(gas: string): Promise<CambioUmbral[]> {
    const programaId = await this.programaId();
    const gasLimpio = gas.trim().toUpperCase();
    const [umbral] = await this.db
      .select({ id: gasUmbrales.id })
      .from(gasUmbrales)
      .where(and(eq(gasUmbrales.programaId, programaId), eq(gasUmbrales.gas, gasLimpio)))
      .limit(1);
    if (!umbral) throw new NotFoundException(`No hay umbral para el gas "${gasLimpio}" en este espacio.`);
    const filas = await this.db
      .select({
        fecha: auditoriaAcciones.createdAt,
        antes: auditoriaAcciones.datosAntes,
        despues: auditoriaAcciones.datosDespues,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
      })
      .from(auditoriaAcciones)
      .leftJoin(usuarios, eq(usuarios.id, auditoriaAcciones.usuarioId))
      .where(and(eq(auditoriaAcciones.accion, ACCION_UMBRAL), eq(auditoriaAcciones.registroId, umbral.id)))
      .orderBy(desc(auditoriaAcciones.createdAt));
    return filas.map(cambioUmbralDesde);
  }

  /**
   * HU-12: todos los cambios de configuración de gases del espacio, de todos
   * los gases, del más reciente al más antiguo. Es el historial de la pantalla
   * de Configuración; el de un solo gas sigue en `historialUmbral`.
   */
  async historialConfiguracion(): Promise<CambioConfiguracionGas[]> {
    const programaId = await this.programaId();
    const filas = await this.db
      .select({
        gas: gasUmbrales.gas,
        fecha: auditoriaAcciones.createdAt,
        antes: auditoriaAcciones.datosAntes,
        despues: auditoriaAcciones.datosDespues,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
      })
      .from(auditoriaAcciones)
      .innerJoin(gasUmbrales, eq(gasUmbrales.id, auditoriaAcciones.registroId))
      .leftJoin(usuarios, eq(usuarios.id, auditoriaAcciones.usuarioId))
      .where(
        and(
          eq(auditoriaAcciones.accion, ACCION_UMBRAL),
          eq(gasUmbrales.programaId, programaId),
        ),
      )
      .orderBy(desc(auditoriaAcciones.createdAt))
      .limit(LIMITE_HISTORIAL_CONFIGURACION);
    return filas.map((f) => ({ gas: f.gas, ...cambioUmbralDesde(f) }));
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

  // ── Justificaciones por hora ───────────────────────────────────────────────

  /** Crea o reemplaza la justificación de una hora; texto vacío la borra. */
  async guardarJustificacion(input: GuardarJustificacionInput, usuarioId: string | null): Promise<Justificacion> {
    const programaId = await this.programaId();
    const equipo = input.equipo.trim();
    const gas = input.gas.trim().toUpperCase();
    const hora = parseFechaLocal(input.hora);
    if (!equipo || !gas || !hora) throw new BadRequestException('Indica equipo, gas y hora.');
    const texto = input.texto.trim();
    const filtro = and(eq(gasJustificaciones.programaId, programaId), eq(gasJustificaciones.equipo, equipo), eq(gasJustificaciones.gas, gas), eq(gasJustificaciones.hora, hora));
    if (!texto) {
      await this.db.delete(gasJustificaciones).where(filtro);
      return { equipo, gas, hora, texto: null };
    }
    await this.db
      .insert(gasJustificaciones)
      .values({ programaId, equipo, gas, hora, texto, creadoPor: usuarioId })
      .onConflictDoUpdate({
        target: [gasJustificaciones.programaId, gasJustificaciones.equipo, gasJustificaciones.gas, gasJustificaciones.hora],
        set: { texto, creadoPor: usuarioId, updatedAt: sql`now()` },
      });
    return { equipo, gas, hora, texto };
  }

  // ── Seguridad de la jornada (SSOst0026) ────────────────────────────────────

  /**
   * Jornadas de un equipo: una por cada día con lecturas, con lo que registró
   * la persona (hora de inicio y fin, acompañante, evacuación) y los cruces de
   * alarma del día, que son los que obligan a registrarla. Días sin lectura no
   * aparecen: si no hubo monitoreo no hay nada que declarar.
   */
  async seguridad(params: ParamsSeguridad): Promise<JornadaSeguridad[]> {
    const programaId = await this.programaId();
    const equipo = params.equipo.trim();
    if (!equipo) throw new BadRequestException('Indica el equipo.');
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);

    // El Gas bump queda fuera igual que en la serie: es gas patrón soplado al
    // sensor, no atmósfera del área, y dispararía cruces de alarma falsos.
    const filtro = sql`
      l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
      AND (${desde}::timestamp IS NULL OR l.fecha_local >= ${desde}::timestamp)
      AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
    `;

    const [dias, { alarmas }, registros, calidades] = await Promise.all([
      this.db.execute<{ fecha: string; lecturas: number; primera: string; ultima: string; gases: string[] }>(sql`
        SELECT to_char(l.fecha_local::date, 'YYYY-MM-DD') AS fecha,
               COUNT(*)::int AS lecturas,
               to_char(MIN(l.fecha_local), 'HH24:MI') AS primera,
               to_char(MAX(l.fecha_local), 'HH24:MI') AS ultima,
               ARRAY_AGG(DISTINCT l.gas ORDER BY l.gas) AS gases
        FROM gas_lecturas l
        WHERE ${filtro}
        GROUP BY 1
        ORDER BY 1 DESC
      `),
      this.episodiosAlarma(programaId, equipo, filtro),
      this.db
        .select()
        .from(gasRegistroSeguridad)
        .where(and(eq(gasRegistroSeguridad.programaId, programaId), eq(gasRegistroSeguridad.equipo, equipo))),
      this.db.execute<{ fecha: string; gas: string; periodo_min: number; cobertura_min: number; cadencia_min: number | null }>(sql`
        WITH instantes AS (
          SELECT DISTINCT l.fecha_local AS t, l.gas FROM gas_lecturas l WHERE ${filtro}
        ), pasos AS (
          SELECT t, gas, EXTRACT(EPOCH FROM (LEAD(t) OVER (PARTITION BY t::date, gas ORDER BY t) - t)) / 60.0 AS minutos
          FROM instantes
        )
        SELECT to_char(t::date, 'YYYY-MM-DD') AS fecha, gas,
          (EXTRACT(EPOCH FROM (MAX(t) - MIN(t))) / 60.0)::float8 AS periodo_min,
          COALESCE(SUM(LEAST(minutos, ${CADENCIA_MIN})) FILTER (WHERE minutos IS NOT NULL), 0)::float8 AS cobertura_min,
          COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos >= 1),
            percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos > 0))::float8 AS cadencia_min
        FROM pasos GROUP BY t::date, gas ORDER BY t::date, gas
      `),
    ]);

    const registroPorFecha = new Map(registros.map((r) => [r.fecha, mapRegistroSeguridad(r)]));
    const alarmasPorFecha = new Map<string, EpisodioAlarma[]>();
    for (const a of alarmas) {
      const fecha = a.inicio.slice(0, 10);
      alarmasPorFecha.set(fecha, [...(alarmasPorFecha.get(fecha) ?? []), a]);
    }

    return dias.map((d) => ({
      fecha: d.fecha,
      calidadPorGas: calidades.filter((c) => c.fecha === d.fecha).map((c) => ({ gas: c.gas,
        calidad: evaluarCalidad(Number(c.periodo_min), Number(c.cobertura_min), num(c.cadencia_min)) })),
      gases: d.gases ?? [],
      lecturas: d.lecturas,
      primeraLectura: d.primera,
      ultimaLectura: d.ultima,
      registro: registroPorFecha.get(d.fecha) ?? null,
      alarmas: alarmasPorFecha.get(d.fecha) ?? [],
    }));
  }

  /**
   * Las alarmas que pasan por un rango horario (HU-02), para la tabla
   * "Detalle hora a hora": cada tramo continuo fuera de límite con sus horas
   * al segundo, el pico y el límite que cruzó, y los límites vigentes de cada
   * gas para poder nombrarlo.
   *
   * No recalcula nada: son los episodios de `sqlAlarmas`, los mismos de la
   * jornada y el PDF. Lo único propio es el recorte. Las lecturas se piden con
   * `MARGEN_RANGO_ALARMAS_MS` a cada lado para que una alarma que cruza el
   * borde del bloque conserve su inicio y su fin reales; si se filtrara justo
   * al rango, la de las 09:58 a las 10:03 aparecería en el bloque de las 10:00
   * empezando a las 10:00, y en el de las 09:00 sin vuelta.
   */
  async alarmasRango(params: ParamsAlarmasRango): Promise<AlarmasRango> {
    const programaId = await this.programaId();
    const equipo = params.equipo.trim();
    const gas = params.gas?.trim().toUpperCase() || null;
    if (!equipo) throw new BadRequestException('Indica el equipo.');
    const conHora = (v: string) => /^\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(:\d{2})?$/.test(v.trim());
    if (!conHora(params.desde ?? '') || !conHora(params.hasta ?? '')) {
      throw new BadRequestException('El rango necesita hora de inicio y de fin (YYYY-MM-DDTHH:mm[:ss]).');
    }
    // `hasta` es excluyente, a diferencia de `rangoFechas`: los bloques son
    // contiguos (10:00–11:00, 11:00–12:00) y una alarma de las 11:00:00 justas
    // no puede salir en los dos.
    const desde = parseFechaLocal(params.desde.trim());
    const hastaExcl = parseFechaLocal(params.hasta.trim());
    if (!desde || !hastaExcl) throw new BadRequestException('El rango no es una fecha válida.');
    const msDesde = Date.parse(`${desde}Z`);
    const msHasta = Date.parse(`${hastaExcl}Z`);
    if (msHasta <= msDesde) throw new BadRequestException('La hora de fin debe ser posterior a la de inicio.');
    if (msHasta - msDesde > MAX_RANGO_ALARMAS_MS) throw new BadRequestException('El rango de alarmas no puede pasar de 31 días.');
    const conMargen = (ms: number) => parseFechaLocal(new Date(ms));

    const filtro = sql`
      l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
      AND (${gas}::text IS NULL OR l.gas = ${gas})
      AND l.fecha_local >= ${conMargen(msDesde - MARGEN_RANGO_ALARMAS_MS)}::timestamp
      AND l.fecha_local < ${conMargen(msHasta + MARGEN_RANGO_ALARMAS_MS)}::timestamp
    `;
    // `inicio` y `fin` salen de `to_char` en el mismo formato que `desde` y
    // `hastaExcl`, así que se comparan como texto. Una alarma que acaba justo
    // en `desde` ya había vuelto y no entra; una de una sola lectura sin
    // vuelta (inicio = fin) en ese mismo instante, sí.
    const [{ alarmas, truncado }, umbrales] = await Promise.all([
      this.episodiosAlarma(programaId, equipo, filtro, sql`WHERE a.inicio < ${hastaExcl} AND (a.fin > ${desde} OR a.inicio >= ${desde})`),
      this.db.execute<{ gas: string; unidad: string; limite_inferior: string | null; limite_superior: string | null; evacuacion: string | null; fuente_norma: string | null }>(sql`
        SELECT u.gas, u.unidad, u.limite_inferior, u.limite_superior, u.evacuacion, u.fuente_norma
        FROM gas_umbrales u
        WHERE u.programa_id = ${programaId}
          AND u.gas IN (
            SELECT DISTINCT l.gas FROM gas_lecturas l
            WHERE l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
              AND (${gas}::text IS NULL OR l.gas = ${gas})
              AND l.fecha_local >= ${desde}::timestamp AND l.fecha_local < ${hastaExcl}::timestamp
          )
        ORDER BY u.gas
      `),
    ]);

    return {
      desde,
      hasta: hastaExcl,
      limites: umbrales.map((u) => ({
        gas: u.gas,
        unidad: u.unidad,
        limiteInferior: num(u.limite_inferior),
        limiteSuperior: num(u.limite_superior),
        evacuacion: num(u.evacuacion),
        fuenteNorma: u.fuente_norma,
      })),
      alarmas,
      truncado,
    };
  }

  /**
   * Los episodios de `sqlAlarmas` sobre las lecturas de `filtro`, cada uno con
   * su justificación guardada. `donde` filtra los episodios ya cerrados (alias
   * `a`), no las lecturas: recortar las lecturas le cambiaría a la alarma el
   * inicio o el fin.
   */
  private async episodiosAlarma(programaId: string, equipo: string, filtro: SQL, donde: SQL = sql``, conexion = this.db): Promise<{ alarmas: EpisodioAlarma[]; truncado: boolean }> {
    const [episodios, justificaciones] = await Promise.all([
      // Tope de seguridad: una señal que rebota podría generar miles de
      // tramos y dejar la pantalla sin responder. Se pide uno más para saber
      // si se cortó.
      conexion.execute<FilaAlarma>(sql`SELECT * FROM (${sqlAlarmas(filtro)}) a ${donde} ORDER BY a.inicio, a.gas LIMIT ${MAX_ALARMAS_RANGO + 1}`),
      // El instante lo formatea Postgres, igual que en la consulta de alarmas:
      // leído como `timestamp` el driver lo entrega como Date y el texto que
      // sale depende de la zona horaria del proceso, así que las dos claves
      // dejaban de casar y la justificación no se volvía a encontrar nunca.
      conexion.execute<{ gas: string; nivel: string; sentido: string; inicio: string; texto: string }>(sql`
        SELECT gas, nivel, sentido, to_char(inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio, texto
        FROM gas_alarma_justificaciones
        WHERE programa_id = ${programaId} AND equipo = ${equipo}
      `),
    ]);
    const textoPorAlarma = new Map(justificaciones.map((j) => [claveAlarma(j.gas, j.nivel, j.sentido, j.inicio), j.texto]));
    const alarmas = episodios.slice(0, MAX_ALARMAS_RANGO).map(
      (e): EpisodioAlarma => ({
        gas: e.gas,
        unidad: e.unidad,
        nivel: e.nivel,
        sentido: e.sentido,
        umbral: Number(e.umbral),
        inicio: e.inicio,
        fin: e.fin,
        cierre: e.cierre,
        duracionSeg: e.duracion_seg ?? 0,
        lecturas: e.lecturas,
        pico: Number(e.pico),
        picoEn: e.pico_en,
        eventos: e.eventos ?? [],
        justificacion: textoPorAlarma.get(claveAlarma(e.gas, e.nivel, e.sentido, e.inicio)) ?? null,
      }),
    );
    return { alarmas, truncado: episodios.length > MAX_ALARMAS_RANGO };
  }

  /**
   * Crea o reemplaza la justificación de una alarma; texto vacío la borra.
   * Es lo que sustenta el informe: por qué el gas llegó a ese nivel en ese
   * tramo. No valida que la alarma exista, a propósito —se recalcula en cada
   * consulta y el rango pedido puede no incluirla—; una justificación cuya
   * alarma ya no está simplemente deja de leerse.
   */
  async guardarJustificacionAlarma(input: GuardarJustificacionAlarmaInput, usuarioId: string | null): Promise<JustificacionAlarma> {
    const programaId = await this.programaId();
    const equipo = input.equipo.trim();
    const gas = input.gas.trim().toUpperCase();
    if (!equipo || !gas) throw new BadRequestException('Indica el equipo y el gas.');
    const inicio = input.inicio.trim().replace('T', ' ');
    const texto = input.texto.trim();
    const filtro = and(
      eq(gasAlarmaJustificaciones.programaId, programaId),
      eq(gasAlarmaJustificaciones.equipo, equipo),
      eq(gasAlarmaJustificaciones.gas, gas),
      eq(gasAlarmaJustificaciones.nivel, input.nivel),
      eq(gasAlarmaJustificaciones.sentido, input.sentido),
      eq(gasAlarmaJustificaciones.inicio, inicio),
    );
    const salida = { equipo, gas, nivel: input.nivel, sentido: input.sentido, inicio: input.inicio };
    if (!texto) {
      await this.db.delete(gasAlarmaJustificaciones).where(filtro);
      return { ...salida, texto: null };
    }
    await this.db
      .insert(gasAlarmaJustificaciones)
      .values({ programaId, equipo, gas, nivel: input.nivel, sentido: input.sentido, inicio, texto, creadoPor: usuarioId })
      .onConflictDoUpdate({
        target: [
          gasAlarmaJustificaciones.programaId,
          gasAlarmaJustificaciones.equipo,
          gasAlarmaJustificaciones.gas,
          gasAlarmaJustificaciones.nivel,
          gasAlarmaJustificaciones.sentido,
          gasAlarmaJustificaciones.inicio,
        ],
        set: { texto, creadoPor: usuarioId, updatedAt: new Date().toISOString() },
      });
    return { ...salida, texto };
  }

  /** Crea o reemplaza el registro de una jornada (equipo + día). */
  async guardarRegistroSeguridad(input: GuardarRegistroSeguridadInput, usuarioId: string | null): Promise<RegistroSeguridad> {
    const programaId = await this.programaId();
    const equipo = input.equipo.trim();
    if (!equipo || equipo.length > 60) throw new BadRequestException('Indica un equipo valido.');
    const fecha = new Date(`${input.fecha}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fecha) || !Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== input.fecha)
      throw new BadRequestException('La fecha de la jornada debe ser una fecha valida YYYY-MM-DD.');
    const estado = input.estado ?? 'borrador';
    if (!['borrador', 'cerrada'].includes(estado)) throw new BadRequestException('Estado de jornada invalido.');
    for (const campo of ['horaInicio', 'horaFin', 'evacuacionHora', 'comunicacionHora'] as const) {
      if (input[campo] != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input[campo]!))
        throw new BadRequestException(`Hora invalida: ${campo}.`);
    }
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
      await tx.execute(sql`SET LOCAL statement_timeout = '30s'`);
      // Mantener las evidencias estables durante el cierre. La migracion 0115
      // invalida el cierre si estas cambian despues del COMMIT.
      if (estado === 'cerrada')
        await tx.execute(sql`LOCK TABLE gas_lecturas, gas_umbrales, gas_alarma_justificaciones IN SHARE MODE`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${programaId}|${equipo}|${input.fecha}`}, 0))`);
      const [anterior] = await tx.select().from(gasRegistroSeguridad).where(and(
        eq(gasRegistroSeguridad.programaId, programaId), eq(gasRegistroSeguridad.equipo, equipo), eq(gasRegistroSeguridad.fecha, input.fecha),
      )).for('update');
      if (anterior?.estado === 'cerrada') throw new ConflictException('La jornada ya esta cerrada. Recarga los datos.');
      if (input.version !== undefined && (anterior?.version ?? null) !== input.version)
        throw new ConflictException('La jornada cambio en otra sesion. Recarga antes de guardar.');
      const datos = { ...anterior, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) };
      const valores = {
        horaInicio: hora(datos.horaInicio), horaFin: hora(datos.horaFin),
        monitorista: textoLimpio(datos.monitorista, 200), acompanante: textoLimpio(datos.acompanante, 200),
        evacuacion: datos.evacuacion === true, evacuacionHora: hora(datos.evacuacionHora),
        comunicadoA: textoLimpio(datos.comunicadoA, 200), comunicacionHora: hora(datos.comunicacionHora),
        observaciones: textoLimpio(datos.observaciones, 2000), estado, version: (anterior?.version ?? 0) + 1,
        cerradoEn: estado === 'cerrada' ? sql`now()` : null,
      };
      if (valores.horaInicio && valores.horaFin && valores.horaInicio > valores.horaFin)
        throw new BadRequestException('La hora de inicio no puede ser posterior a la hora de fin.');
      if (estado === 'cerrada') {
        if (!valores.monitorista)
          throw new BadRequestException('Indica el trabajador que llevo el detector: sin el la jornada no identifica a nadie.');
        if (!valores.horaInicio || !valores.horaFin)
          throw new BadRequestException('Indica la hora de inicio y fin para cerrar la jornada.');
        if (valores.evacuacion && !valores.comunicadoA)
          throw new BadRequestException('Indica a quien se comunico la evacuacion.');
        if (valores.evacuacion && (!valores.evacuacionHora || !valores.comunicacionHora))
          throw new BadRequestException('Indica la hora de evacuación y la hora de la comunicación.');
        const [lectura] = await tx.select({ id: gasLecturas.id }).from(gasLecturas).where(and(
          eq(gasLecturas.programaId, programaId), eq(gasLecturas.equipo, equipo), eq(gasLecturas.esPrueba, false),
          sql`${gasLecturas.fechaLocal} >= ${input.fecha}::date AND ${gasLecturas.fechaLocal} < ${input.fecha}::date + interval '1 day'`,
        )).limit(1);
        if (!lectura) throw new BadRequestException('No hay lecturas de campo para cerrar esta jornada.');
        const { alarmas, truncado } = await this.episodiosAlarma(programaId, equipo,
          sql`l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba`,
          sql`WHERE a.inicio::date = ${input.fecha}::date`, tx);
        if (truncado) throw new BadRequestException('Hay demasiadas alarmas para validar el cierre completo.');
        if (alarmas.some((a) => a.nivel === 'alta') && !valores.evacuacion)
          throw new BadRequestException('Registra la evacuacion y su comunicacion: la jornada tiene alarma alta.');
        if (alarmas.some((a) => !a.justificacion?.trim()))
          throw new BadRequestException('Justifica todas las alarmas de todos los gases antes de cerrar la jornada.');
      }
      const [fila] = await tx.insert(gasRegistroSeguridad)
        .values({ programaId, equipo, fecha: input.fecha, ...valores, creadoPor: usuarioId })
        .onConflictDoUpdate({
          target: [gasRegistroSeguridad.programaId, gasRegistroSeguridad.equipo, gasRegistroSeguridad.fecha],
          set: { ...valores, creadoPor: usuarioId, updatedAt: sql`clock_timestamp()` },
        }).returning();
      return mapRegistroSeguridad(fila);
    }).catch((error: unknown) => {
      const causa = error as { code?: string; cause?: { code?: string } };
      if (['55P03', '40P01', '57014'].includes(causa.code ?? causa.cause?.code ?? ''))
        throw new ConflictException('Hay otra operacion sobre los datos. Reintenta guardar la jornada.');
      throw error;
    });
  }

  // ── Serie (agregación horaria + exposición) ────────────────────────────────

  async serie(params: ParamsSerie): Promise<Serie> {
    const programaId = await this.programaId();
    const equipo = params.equipo.trim();
    const gas = params.gas.trim().toUpperCase();
    if (!equipo || !gas) throw new BadRequestException('Indica equipo y gas.');
    // `hasta` sin hora incluye todo ese día; con hora, hasta ese segundo.
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);

    const [umbralFila] = await this.db
      .select()
      .from(gasUmbrales)
      .where(and(eq(gasUmbrales.programaId, programaId), eq(gasUmbrales.gas, gas)))
      .limit(1);
    const umbral: Umbral = umbralFila
      ? mapUmbral(umbralFila)
      : {
          gas,
          unidad: '',
          ...SIN_REFERENCIA,
          toleranciaDeriva: 0,
          equipo: null,
          norma: null,
        };

    // Filtro común: lecturas de la serie en el rango.
    const filtro = sql`
      programa_id = ${programaId} AND equipo = ${equipo} AND gas = ${gas}
      AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
      AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
    `;
    // El mismo filtro calificado, para las consultas que unen `gas_lecturas`
    // con la tabla puente de procedencia.
    const filtroL = sql`
      l.programa_id = ${programaId} AND l.equipo = ${equipo} AND l.gas = ${gas}
      AND (${desde}::timestamp IS NULL OR l.fecha_local >= ${desde}::timestamp)
      AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
    `;

    // Malla Blackline: cada lectura cae en el intervalo de `CADENCIA_MIN` que
    // la contiene (alineado al reloj: :00, :05, :10…). Un intervalo con varias
    // lecturas se promedia; mín/máx se conservan para marcar límites.
    const cadencia = sql`make_interval(mins => ${CADENCIA_MIN})`;
    const intervalos = cteIntervalos(sql`
      SELECT fecha_local AS t, valor
      FROM gas_lecturas
      -- El Gas bump es gas patrón soplado al sensor: si entra aquí se
      -- convierte en el pico del día y arrastra el TWA.
      WHERE ${filtro} AND NOT es_prueba
    `);

    const horasFilas = await this.db.execute<{
      hora: unknown;
      n: number | null;
      intervalos: number | null;
      primera: string | null;
      ultima: string | null;
      minimo: number | null;
      promedio: number | null;
      maximo: number | null;
      cambio: number | null;
      horas_desde_anterior: number | null;
    }>(sqlHoras(intervalos));

    const aplicaExposicion = !GASES_SIN_EXPOSICION.has(gas);
    const inf = umbral.limiteInferior;
    const sup = umbral.limiteSuperior;
    const justificaciones = await this.db
      .select({ hora: gasJustificaciones.hora, texto: gasJustificaciones.texto })
      .from(gasJustificaciones)
      .where(and(eq(gasJustificaciones.programaId, programaId), eq(gasJustificaciones.equipo, equipo), eq(gasJustificaciones.gas, gas)));
    const justificacionPorHora = new Map(justificaciones.map((j) => [iso(j.hora), j.texto]));

    const horas: HoraAgregada[] = horasFilas.map((h) => {
      const minimo = num(h.minimo);
      const maximo = num(h.maximo);
      const cambio = num(h.cambio);
      const fueraLimite = (inf !== null && minimo !== null && minimo <= inf) || (sup !== null && maximo !== null && maximo >= sup);
      const nIntervalos = h.intervalos ?? 0;
      return {
        hora: iso(h.hora),
        lecturas: h.n ?? 0,
        intervalos: nIntervalos,
        coberturaMin: nIntervalos * CADENCIA_MIN,
        primeraLectura: h.primera ?? null,
        ultimaLectura: h.ultima ?? null,
        minimo,
        promedio: num(h.promedio),
        maximo,
        cambio,
        horasDesdeAnterior: num(h.horas_desde_anterior),
        fueraLimite,
        inflexion: cambio !== null && Math.abs(cambio) >= umbral.umbralCambio,
        justificacion: justificacionPorHora.get(iso(h.hora)) ?? null,
      };
    });

    // Exposición: pico y mínimo de las lecturas crudas; STEL = el máximo de
    // la media móvil de 15 min ponderada por tiempo (`movil`); TWA = día de mayor
    // dosis (lectura × tiempo vigente, de `dur`), repartida después sobre la
    // jornada igual que la curva acumulada: antes era el promedio de los
    // bloques de 5 min, que contaba la ráfaga por lecturas y dividía solo por
    // lo medido, y el rótulo daba 0.0047 donde la curva terminaba en 0.0036.
    // Cada métrica reporta cuántos minutos tuvo dato, y el umbral a partir del
    // cual se da por "confiable" lo deciden `stelConfiable` y `twaConfiable`.
    const [expo] = await this.db.execute<{
      jornadas: FilaJornadaExposicion[];
      cobertura_medida_min: number | null;
      cadencia_min: number | null;
      lecturas: number;
      negativas: number;
      intervalos: number | null;
      periodo_min: number | null;
      pico_valor: number | null;
      pico_hora: unknown;
      min_valor: number | null;
      min_hora: unknown;
      stel_valor: number | null;
      stel_inicio: unknown;
      stel_cobertura: number | null;
      twa_dosis: number | null;
      twa_fecha: unknown;
      twa_cobertura: number | null;
      twa_jornada: number | null;
    }>(sqlExposicion(intervalos));

    const redondear = (v: number | null, d = 1) => (v === null ? 0 : Math.round(v * 10 ** d) / 10 ** d);
    // Cada jornada va de la primera a la última lectura del día local del
    // detector. El rango entero nunca se usa como duración de una jornada.
    // Sin redondear: 05:35:58→18:23:26 son 767.47 min, y pasados por
    // `redondear` (767.5) la pantalla mostraba 12 h 48 min en vez de 12 h 47.
    const jornadas = (expo?.jornadas ?? []).map((d) => mapJornadaExposicion(d, umbral.twa, aplicaExposicion));
    // El escalar se conserva para clientes anteriores, como referencia explícita
    // a la jornada con mayor proporción de su propio límite, no a la suma del rango.
    const referencia = [...jornadas].filter((d) => d.twa !== null)
      .sort((a, b) => (b.porcentajeDelLimite ?? b.twa ?? 0) - (a.porcentajeDelLimite ?? a.twa ?? 0))[0]
      ?? [...jornadas].sort((a, b) => b.coberturaMin - a.coberturaMin)[0];
    const twaJornada = referencia?.jornadaMin ?? 0;
    const jornadaHoras = referencia?.jornadaHoras ?? 0;
    const calidad = referencia?.calidad ?? evaluarCalidad(0, 0, null);
    const exposicion: Exposicion = {
      pico: num(expo?.pico_valor) === null ? null : { valor: num(expo.pico_valor)!, hora: iso(expo.pico_hora) },
      minimo: num(expo?.min_valor) === null ? null : { valor: num(expo.min_valor)!, hora: iso(expo.min_hora) },
      stel:
        !calidad.indicadoresDisponibles || num(expo?.stel_valor) === null
          ? null
          : {
              valor: num(expo.stel_valor)!,
              inicio: iso(expo.stel_inicio),
              coberturaMin: redondear(num(expo.stel_cobertura)),
              confiable: stelConfiable(num(expo.stel_cobertura)) && calidad.cadenciaAdecuada,
            },
      twa:
        !referencia || referencia.twa === null
          ? null
          : {
              valor: referencia.twa,
              fecha: referencia.fecha,
              coberturaMin: referencia.coberturaMin,
              confiable: referencia.confiable,
            },
      aplicaExposicion,
      lecturas: expo?.lecturas ?? 0,
      negativas: expo?.negativas ?? 0,
      coberturaMin: redondear(num(expo?.cobertura_medida_min)),
      periodoMin: redondear(num(expo?.periodo_min)),
    };

    // El límite de TWA viaja ya ajustado al turno, así que la pantalla compara dos cosas que hablan
    // de la misma jornada; `twaNorma` conserva el valor configurado sin ajustar
    // para mostrarlo y editarlo sin reescribir el límite de la base.
    const jornadaMin = twaJornada;
    const factor = aplicaExposicion ? factorJornada(jornadaHoras) : 1;
    const twaNorma = umbral.twa;
    if (factor !== 1 && umbral.twa !== null) umbral.twa = Math.round(umbral.twa * factor * 1000) / 1000;

    // Malla completa entre el primer y el último intervalo con dato (los
    // huecos van como null → corte en la línea). Si el rango es enorme se
    // devuelve vacía y el frontend pide acotar fechas.
    const [tam] = await this.db.execute<{ total: number | null }>(sql`
      WITH ${intervalos}
      SELECT (EXTRACT(EPOCH FROM (MAX(b) - MIN(b))) / (${CADENCIA_MIN} * 60))::int + 1 AS total FROM bins
    `);
    const totalIntervalos = num(tam?.total) ?? 0;
    const mallaFilas =
      totalIntervalos > 0 && totalIntervalos <= MAX_INTERVALOS
        ? await this.db.execute<{
            t: unknown;
            v: number | null;
            vmin: number | null;
            vmax: number | null;
            n: number | null;
            t_vmin: string | null;
            t_vmax: string | null;
          }>(sql`
            WITH ${intervalos},
            malla AS (SELECT generate_series(MIN(b), MAX(b), ${cadencia}) AS b FROM bins)
            SELECT to_char(malla.b, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, bins.v::float8 AS v,
                   bins.vmin::float8 AS vmin, bins.vmax::float8 AS vmax, bins.n,
                   to_char(bins.t_vmin, 'YYYY-MM-DD"T"HH24:MI:SS') AS t_vmin,
                   to_char(bins.t_vmax, 'YYYY-MM-DD"T"HH24:MI:SS') AS t_vmax
            FROM malla LEFT JOIN bins USING (b)
            ORDER BY malla.b
          `)
        : [];

    // Lecturas crudas para el detalle. Si pasan de MAX_PUNTOS se recortan sin
    // perder picos: se parten en tramos de `paso` lecturas seguidas y de cada
    // uno quedan la lectura más alta y la más baja, y lo mismo de la media de
    // 15 min. Una de cada N a secas podía saltarse justo el 19.5 de una ráfaga
    // de 10 s. Las que cruzan un límite quedan todas, porque de ellas salen los
    // puntos rojos, cuántos son y entre qué horas.
    const puntosTotales = exposicion.lecturas;
    // Hasta cuatro lecturas por tramo, así el recorte cabe en MAX_PUNTOS.
    const paso = puntosTotales <= MAX_PUNTOS ? 1 : Math.ceil((puntosTotales * 4) / MAX_PUNTOS);
    // Lo mismo que el gráfico pinta de rojo; tocar el límite ya cuenta.
    const { limiteInferior: li, limiteSuperior: ls } = umbral;
    const cruzaMedia =
      aplicaExposicion && umbral.stel !== null ? sql`media15 >= ${umbral.stel}` : sql`(media15 >= ${ls} OR media15 <= ${li})`;
    // Los tres trazos del gráfico salen de una sola pasada sobre las lecturas
    // crudas, así quedan alineados al mismo instante:
    //   v        lectura instantánea,
    //   media15  media móvil de 15 min (el STEL donde aplica),
    //   acum     cómo va la jornada — dosis acumulada normalizada a la
    //            jornada de cada día en los gases de exposición, o el peor
    //            valor visto hasta ese instante en O₂ y LEL.
    //
    // La dosis pondera cada lectura por el tiempo que estuvo vigente (hasta la
    // siguiente), topado en la cadencia nominal: los 26 min que el equipo pasó
    // apagado son tiempo no medido, no exposición sostenida. Vuelve a cero
    // cada día, igual que `dias` en `sqlExposicion`, y cada día se reparte
    // sobre su propia jornada (`sqlTwaAcumulado`): en un rango de varios días
    // cada curva acaba en su propio TWA, y la del día elegido en el mismo
    // número del rótulo.
    const acumSql = aplicaExposicion
      ? sqlTwaAcumulado()
      : gas === 'LEL'
        ? sql`MAX(v) OVER (ORDER BY t)`
        : sql`MIN(v) OVER (ORDER BY t)`;
    const puntosFilas = await this.db.execute<{ t: unknown; v: number; media15: number | null; acum: number | null }>(sql`
      WITH ${intervalos},
      trazos AS (
        SELECT t, v, media15, (${acumSql})::float8 AS acum,
               (${sqlLimiteTwaJornada(twaNorma)})::float8 AS limite_twa,
               ROW_NUMBER() OVER (ORDER BY t) AS rn, COUNT(*) OVER () AS total,
               ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY t) AS primera_dia,
               ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY t DESC) AS ultima_dia,
               ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY v, t) AS minimo_dia,
               ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY v DESC, t) AS maximo_dia
        FROM movil
      ),
      marcadas AS (
        SELECT t, v, media15, acum, rn, total, primera_dia, ultima_dia, minimo_dia, maximo_dia,
               (rn - 1) / ${paso}::bigint AS tramo,
               COALESCE(v >= ${ls} OR v <= ${li} OR ${cruzaMedia}, false) AS cruza,
               -- El instante en que el TWA llega a su límite: de ahí en
               -- adelante todas cruzan y no se guardan una a una.
               COALESCE(acum >= limite_twa AND COALESCE(LAG(acum) OVER (PARTITION BY t::date ORDER BY t) < limite_twa, true), false) AS llega_twa
        FROM trazos
      ),
      extremos AS (
        SELECT *,
               COUNT(*) FILTER (WHERE cruza) OVER () AS cruces,
               ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY v, t) AS r_vmin,
               ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY v DESC, t) AS r_vmax,
               ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY media15 NULLS LAST, t) AS r_mmin,
               ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY media15 DESC NULLS LAST, t) AS r_mmax
        FROM marcadas
      )
      SELECT to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, v, media15, acum FROM extremos
      WHERE rn = 1 OR rn = total OR primera_dia = 1 OR ultima_dia = 1 OR minimo_dia = 1 OR maximo_dia = 1
         OR r_vmin = 1 OR r_vmax = 1 OR r_mmin = 1 OR r_mmax = 1 OR llega_twa
         -- Un sensor pegado fuera de rango semanas enteras no puede llenar el
         -- gráfico: ahí solo quedan los extremos de cada tramo.
         OR (cruza AND cruces <= ${MAX_PUNTOS})
      ORDER BY t
    `);

    // Eventos del export: lo que el detector registró por sí mismo. 'Location'
    // es el latido de rutina (202 de 216 filas del Device Log) y no se marca.
    const eventosFilas = await this.db.execute<{ t: unknown; evento: string; v: number; es_prueba: boolean }>(sql`
      SELECT to_char(fecha_local, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, evento, valor::float8 AS v, es_prueba
      FROM gas_lecturas
      WHERE ${filtro} AND evento IS NOT NULL AND evento <> 'Location'
      ORDER BY fecha_local
      LIMIT 500
    `);

    // Tramos de cadencia alta: donde hay detalle real de segundos. Un tramo se
    // cierra en cuanto pasan más de 15 s entre lecturas.
    const rafagasFilas = await this.db.execute<{ inicio: unknown; fin: unknown; n: number }>(sql`
      WITH ${intervalos},
      saltos AS (
        SELECT t, CASE WHEN EXTRACT(EPOCH FROM (t - LAG(t) OVER (ORDER BY t))) <= 15 THEN 0 ELSE 1 END AS corte
        FROM (SELECT DISTINCT t FROM lect) d
      ),
      tramos AS (SELECT t, SUM(corte) OVER (ORDER BY t) AS tramo FROM saltos)
      SELECT to_char(MIN(t), 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
             to_char(MAX(t), 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
             COUNT(*)::int AS n
      FROM tramos GROUP BY tramo HAVING COUNT(*) >= 3
      ORDER BY MIN(t)
      LIMIT 200
    `);

    // Huecos: tramos sin ninguna lectura del gas. Se calculan aquí y no en el
    // cliente porque `puntos` llega muestreado cuando pasa de MAX_PUNTOS y
    // ahí cualquier salto parecería un hueco.
    const huecosFilas = await this.db.execute<{ inicio: unknown; fin: unknown; minutos: number; apagado: boolean }>(sql`
      WITH l AS (
        SELECT fecha_local AS t, BOOL_OR(evento ILIKE 'logged off') AS off
        FROM gas_lecturas WHERE ${filtro} AND NOT es_prueba
        GROUP BY 1
      ),
      s AS (
        SELECT LAG(t) OVER w AS inicio, LAG(off) OVER w AS apagado, t AS fin
        FROM l WINDOW w AS (ORDER BY t)
      )
      SELECT to_char(inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
             to_char(fin, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
             (EXTRACT(EPOCH FROM (fin - inicio)) / 60)::float8 AS minutos,
             COALESCE(apagado, false) AS apagado
      FROM s
      WHERE fin - inicio > make_interval(mins => ${HUECO_MIN})
      ORDER BY inicio
      LIMIT 200
    `);

    // Huecos por archivo que otro archivo rellena. Los que se solapan con un
    // hueco real de la serie se descartan: ese ya sale como franja gris.
    const cubiertosFilas = await this.db.execute<{
      archivo: string;
      inicio: unknown;
      fin: unknown;
      minutos: number;
      cubren: string[];
    }>(sql`
      WITH lf AS (
        SELECT f.importacion_id, l.fecha_local AS t
        FROM gas_lecturas l JOIN gas_lectura_fuentes f ON f.lectura_id = l.id
        WHERE ${filtroL} AND NOT l.es_prueba
        GROUP BY 1, 2
      ),
      s AS (
        SELECT importacion_id, LAG(t) OVER (PARTITION BY importacion_id ORDER BY t) AS inicio, t AS fin
        FROM lf
      ),
      g AS (SELECT * FROM s WHERE fin - inicio > make_interval(mins => ${HUECO_MIN}))
      SELECT i.nombre_archivo AS archivo,
             to_char(g.inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
             to_char(g.fin, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
             (EXTRACT(EPOCH FROM (g.fin - g.inicio)) / 60)::float8 AS minutos,
             c.cubren
      FROM g
      JOIN gas_importaciones i ON i.id = g.importacion_id
      CROSS JOIN LATERAL (
        SELECT ARRAY_AGG(DISTINCT i2.nombre_archivo ORDER BY i2.nombre_archivo) AS cubren
        FROM lf JOIN gas_importaciones i2 ON i2.id = lf.importacion_id
        WHERE lf.importacion_id <> g.importacion_id AND lf.t > g.inicio AND lf.t < g.fin
      ) c
      WHERE c.cubren IS NOT NULL
      ORDER BY i.nombre_archivo, g.inicio
      LIMIT 200
    `);
    const huecos = huecosFilas.map((h) => ({ inicio: iso(h.inicio), fin: iso(h.fin), minutos: Number(h.minutos), apagado: Boolean(h.apagado) }));
    const huecosCubiertos = cubiertosFilas
      .map((h) => ({ archivo: h.archivo, inicio: iso(h.inicio), fin: iso(h.fin), minutos: Number(h.minutos), cubiertoPor: h.cubren }))
      .filter((c) => !huecos.some((h) => h.inicio < c.fin && c.inicio < h.fin));

    // Procedencia: qué archivo trajo qué. Como los exports se solapan, lo que
    // distingue a uno no es su número de lecturas sino cuántas trae en
    // exclusiva y cada cuánto muestrea (la mediana del salto delata al pivot
    // por minuto frente al que conserva las ráfagas de 10 s).
    const fuentesFilas = await this.db.execute<{
      importacion_id: string;
      nombre_archivo: string;
      origen: OrigenLecturas;
      lecturas: number;
      exclusivas: number;
      desde: unknown;
      hasta: unknown;
      dt_mediana: number | null;
    }>(sql`
      WITH lect AS (
        SELECT l.id, l.fecha_local AS t FROM gas_lecturas l WHERE ${filtroL} AND NOT l.es_prueba
      ),
      presencia AS (
        SELECT f.importacion_id, f.lectura_id, lect.t,
               COUNT(*) OVER (PARTITION BY f.lectura_id) AS archivos
        FROM gas_lectura_fuentes f JOIN lect ON lect.id = f.lectura_id
      ),
      saltos AS (
        SELECT importacion_id,
               EXTRACT(EPOCH FROM (t - LAG(t) OVER (PARTITION BY importacion_id ORDER BY t))) AS dt
        FROM presencia
      ),
      medianas AS (
        SELECT importacion_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY dt)::float8 AS dt_mediana
        FROM saltos WHERE dt IS NOT NULL GROUP BY 1
      ),
      resumen AS (
        SELECT importacion_id,
               COUNT(*)::int AS lecturas,
               COUNT(*) FILTER (WHERE archivos = 1)::int AS exclusivas,
               MIN(t) AS desde, MAX(t) AS hasta
        FROM presencia GROUP BY 1
      )
      SELECT r.importacion_id, i.nombre_archivo, i.origen, r.lecturas, r.exclusivas,
             to_char(r.desde, 'YYYY-MM-DD"T"HH24:MI:SS') AS desde,
             to_char(r.hasta, 'YYYY-MM-DD"T"HH24:MI:SS') AS hasta,
             m.dt_mediana
      FROM resumen r
      JOIN gas_importaciones i ON i.id = r.importacion_id
      LEFT JOIN medianas m USING (importacion_id)
      ORDER BY r.lecturas DESC, i.nombre_archivo
    `);

    // Una curva por archivo, muestreada aparte: al dibujarlas juntas se ve
    // dónde un export aplana lo que otro registró.
    const comparacionFilas = params.comparar
      ? await this.db.execute<{ importacion_id: string; t: unknown; v: number }>(sql`
          WITH lect AS (
            SELECT l.id, l.fecha_local AS t, l.valor::float8 AS v
            FROM gas_lecturas l WHERE ${filtroL} AND NOT l.es_prueba
          ),
          p AS (
            SELECT f.importacion_id, lect.t, lect.v,
                   ROW_NUMBER() OVER (PARTITION BY f.importacion_id ORDER BY lect.t) AS rn,
                   COUNT(*) OVER (PARTITION BY f.importacion_id) AS total
            FROM gas_lectura_fuentes f JOIN lect ON lect.id = f.lectura_id
          ),
          -- Recorte sin perder picos, como en la serie: de cada tramo de
          -- lecturas seguidas quedan la más alta y la más baja. El cast deja
          -- la división entera; CEIL devuelve numeric.
          q AS (
            SELECT *, (rn - 1) / CEIL(total * 2.0 / ${MAX_PUNTOS_FUENTE})::bigint AS tramo FROM p
          ),
          r AS (
            SELECT *,
                   ROW_NUMBER() OVER (PARTITION BY importacion_id, tramo ORDER BY v, t) AS r_min,
                   ROW_NUMBER() OVER (PARTITION BY importacion_id, tramo ORDER BY v DESC, t) AS r_max
            FROM q
          )
          SELECT importacion_id, to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, v
          FROM r
          WHERE total <= ${MAX_PUNTOS_FUENTE} OR rn = 1 OR rn = total OR r_min = 1 OR r_max = 1
          ORDER BY importacion_id, t
        `)
      : [];
    const curvas = new Map<string, Array<[string, number]>>();
    for (const p of comparacionFilas) {
      const curva = curvas.get(p.importacion_id) ?? [];
      curva.push([iso(p.t), Number(p.v)]);
      curvas.set(p.importacion_id, curva);
    }

    const [origenFila] = await this.db.execute<{ origen: OrigenLecturas | null }>(sql`
      SELECT MODE() WITHIN GROUP (ORDER BY origen) AS origen FROM gas_lecturas WHERE ${filtro}
    `);

    return {
      equipo,
      origen: origenFila?.origen ?? 'blackline',
      jornadas,
      calidad,
      detector: (await consultarDetectores(this.db, programaId, equipo))[0] ?? null,
      gas,
      unidad: umbral.unidad,
      umbral,
      cadenciaMin: CADENCIA_MIN,
      puntosPorHora: PUNTOS_POR_HORA,
      horas,
      exposicion,
      intervalos: mallaFilas.map(
        (p): BloqueMalla => ({
          t: iso(p.t),
          v: num(p.v),
          min: num(p.vmin),
          max: num(p.vmax),
          tMin: p.t_vmin ? iso(p.t_vmin) : null,
          tMax: p.t_vmax ? iso(p.t_vmax) : null,
          lecturas: p.n ?? 0,
        }),
      ),
      puntos: puntosFilas.map((p) => [iso(p.t), Number(p.v)]),
      puntosTotales,
      media15: !calidad.indicadoresDisponibles && aplicaExposicion ? [] : puntosFilas.filter((p) => num(p.media15) !== null).map((p): [string, number] => [iso(p.t), num(p.media15)!]),
      acumulado: !calidad.indicadoresDisponibles && aplicaExposicion ? [] : puntosFilas.filter((p) => num(p.acum) !== null).map((p): [string, number] => [iso(p.t), num(p.acum)!]),
      tipoAcumulado: aplicaExposicion ? 'twa' : gas === 'LEL' ? 'maximo' : 'minimo',
      jornadaMin,
      jornadaHoras,
      horasReparto: Math.max(jornadaHoras, JORNADA_NORMA_H),
      factorJornada: factor,
      twaNorma,
      eventos: eventosFilas.map((e) => ({ t: iso(e.t), evento: e.evento, valor: Number(e.v), esPrueba: Boolean(e.es_prueba) })),
      rafagas: rafagasFilas.map((r) => ({ inicio: iso(r.inicio), fin: iso(r.fin), lecturas: Number(r.n) })),
      huecos,
      huecosCubiertos,
      fuentes: fuentesFilas.map((f) => ({
        importacionId: f.importacion_id,
        nombreArchivo: f.nombre_archivo,
        origen: f.origen,
        lecturas: Number(f.lecturas),
        exclusivas: Number(f.exclusivas),
        desde: f.desde ? iso(f.desde) : null,
        hasta: f.hasta ? iso(f.hasta) : null,
        intervaloMedianoSeg: num(f.dt_mediana),
      })),
      comparacion: params.comparar ? fuentesFilas.map((f) => ({ importacionId: f.importacion_id, puntos: curvas.get(f.importacion_id) ?? [] })) : null,
    };
  }
}
