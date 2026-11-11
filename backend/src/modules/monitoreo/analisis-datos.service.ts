import {
  consultarDetectores,
  guardarDetector,
  type EntradaDetector,
  type Detector,
} from './detectores';
import {
  rangoFlota,
  sqlFlota,
  motivosFlota,
  type ParamsFlota,
  type FlotaGases,
  type DetectorFlota,
} from './flota-gases';
import {
  revisarCadencia,
  CalidadMedicion,
  RevisionCadencia,
} from './calidad-medicion';
export {
  STEL_COBERTURA_MIN,
  TWA_COBERTURA_MIN,
  stelConfiable,
  twaConfiable,
} from './calidad-medicion';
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
import { programaActual } from '../../common/programa-contexto';
import {
  DetectoresImportacion,
  type EleccionDetector,
} from './detectores-importacion';

import {
  APORTES,
  type AporteExport,
  type OrigenLecturas,
  type ResultadoParseo,
  type TipoExport,
} from './analisis-datos-parser';

import { hashLectura } from './analisis-datos-parseo-comun';

import { iso, rangoFechas } from './analisis-datos-valores';
import { sqlAlarmas, type CierreAlarma } from './analisis-datos-alarmas';
import { AnalisisDatosJornada } from './analisis-datos-jornada';
import {
  AnalisisDatosUmbrales,
  mapUmbral,
  type CampoUmbralEditable,
} from './analisis-datos-umbrales';
import { consultarSerie } from './analisis-datos-serie';
import {
  AnalisisDatosImportacion,
  equipos,
  esTipoExport,
  mapImportacion,
  type ArchivoLeido,
} from './analisis-datos-importacion';
export { CADENCIA_MIN, rangoFechas } from './analisis-datos-valores';
export {
  CORTE_ALARMA_MIN,
  MAX_SALTO_CIERRE_SEG,
  sqlAlarmas,
  sqlExisteAlarma,
  type CierreAlarma,
  type FilaAlarma,
} from './analisis-datos-alarmas';
export { desordenEvacuacion } from './analisis-datos-jornada';
export { incoherenciaDeLimites } from './analisis-datos-umbrales';
export {
  STEL_MIN,
  JORNADA_NORMA_H,
  horasJornada,
  horasReparto,
  twaDia,
  factorJornada,
  mapJornadaExposicion,
  cteIntervalos,
  sqlHoras,
  sqlExposicion,
  sqlTwaAcumulado,
  sqlLimiteTwaJornada,
} from './analisis-datos-serie';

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
export type { OrigenLecturas, TipoExport } from './analisis-datos-parser';

/** Qué cubre cada tipo de export. Es lo que el checklist compara. */
export type { AporteExport } from './analisis-datos-parser';

/**
 * Qué aporta cada export, medido sobre la jornada del 2026-08-24 (ver
 * drizzle/0083). Ninguno es prescindible del todo y ninguno basta solo:
 * DeviceLog trae el stream más completo pero le faltan 62 lecturas que solo
 * están en el Device Report, y el STEL/TWA por lectura solo lo trae el largo.
 */

/**
 * Los tres exports de Blackline que arman el gráfico. Ninguno basta solo: el
 * Device Log deja tramos de 10 a 30 min sin filas que el largo (STEL.xlsx)
 * cubre cada 5 min, el largo no trae las alarmas con su hora exacta y solo el
 * Device Report trae el Gas bump. Importar uno sin los otros dibujó huecos que
 * no existieron en la jornada del 2026-08-24; por eso se exigen juntos, por
 * equipo, y el lote se rechaza entero si falta alguno.
 */
export const EXPORTS_OBLIGATORIOS_BLACKLINE: readonly TipoExport[] = [
  'largo',
  'device-log',
  'device-report',
];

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
  const blackline = archivos.filter(
    (a) => a.tipo !== 'crowcon' && a.tipo !== 'desconocido',
  );
  if (blackline.length === 0) return [];
  const conSerie = blackline.filter((a) =>
    EXPORTS_OBLIGATORIOS_BLACKLINE.includes(a.tipo),
  );
  const equipos = [...new Set(conSerie.flatMap((a) => a.equipos))].sort();
  if (equipos.length === 0)
    return [{ equipo: null, faltan: [...EXPORTS_OBLIGATORIOS_BLACKLINE] }];
  return equipos
    .map((equipo) => ({
      equipo,
      faltan: EXPORTS_OBLIGATORIOS_BLACKLINE.filter(
        (t) =>
          !conSerie.some((a) => a.tipo === t && a.equipos.includes(equipo)),
      ),
    }))
    .filter((e) => e.faltan.length > 0);
}

function mensajeFaltantes(
  faltantes: Array<{ equipo: string | null; faltan: TipoExport[] }>,
): string {
  const partes = faltantes.map(({ equipo, faltan }) => {
    const nombres = faltan.map((t) => NOMBRE_OBLIGATORIO[t] ?? t).join(', ');
    return equipo
      ? `al equipo ${equipo} le falta ${nombres}`
      : `faltan ${nombres}`;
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
  stel: {
    valor: number;
    inicio: string;
    coberturaMin: number;
    confiable: boolean;
  } | null;
  /** Día de mayor exposición: promedio de sus intervalos con dato. */
  twa: {
    valor: number;
    fecha: string;
    coberturaMin: number;
    confiable: boolean;
  } | null;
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
  fecha: string;
  inicio: string;
  fin: string;
  lecturas: number;
  dosis: number;
  jornada_min: number;
  cobertura_min: number;
  cadencia_min: number | null;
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
  eventos: Array<{
    t: string;
    evento: string;
    valor: number;
    esPrueba: boolean;
  }>;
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
  huecos: Array<{
    inicio: string;
    fin: string;
    minutos: number;
    apagado: boolean;
  }>;
  /**
   * Huecos de un archivo que otro archivo sí cubre, así que en la serie
   * combinada no hay hueco. Caso típico: el Device Log solo graba cada 20-30
   * min en tramos que el STEL.xlsx cubre cada 5 min. La pantalla lo aclara
   * para que nadie abra un archivo suelto y crea que faltan datos.
   */
  huecosCubiertos: Array<{
    archivo: string;
    inicio: string;
    fin: string;
    minutos: number;
    cubiertoPor: string[];
  }>;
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
export type LimitesAlarmaGas = Pick<
  Umbral,
  | 'gas'
  | 'unidad'
  | 'limiteInferior'
  | 'limiteSuperior'
  | 'evacuacion'
  | 'fuenteNorma'
>;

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

export interface GuardarRegistroSeguridadInput extends Partial<
  Pick<
    RegistroSeguridad,
    | 'horaInicio'
    | 'horaFin'
    | 'monitorista'
    | 'acompanante'
    | 'evacuacion'
    | 'evacuacionHora'
    | 'comunicadoA'
    | 'comunicacionHora'
    | 'observaciones'
  >
> {
  equipo: string;
  fecha: string;
  estado?: 'borrador' | 'cerrada';
  version?: number | null;
}

/** Un cambio de los límites vigentes de un gas: quién, cuándo y qué campo pasó de cuánto a cuánto. */
export interface CambioUmbral {
  fecha: string;
  usuario: string | null;
  cambios: Array<{
    campo: CampoUmbralEditable;
    antes: number | null;
    despues: number | null;
  }>;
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

/** Equipos que trae un archivo leído, para exigir el juego completo por equipo. */
function equiposDe(r: ResultadoParseo): string[] {
  return equipos(r.filas);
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
  return [...porSerie.values()].sort(
    (x, y) => x.equipo.localeCompare(y.equipo) || x.gas.localeCompare(y.gas),
  );
}

/** Un gas por fila: los pivots de límite del lote hablan del mismo equipo. */
function fusionarLimitesEquipo(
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
      const n = (await this.marcarColaDeBump(null, null)).size;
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
    const faltantes = faltantesBlackline([
      { tipo: leido.tipo, equipos: equiposDe(leido) },
    ]);
    if (faltantes.length > 0)
      throw new BadRequestException(mensajeFaltantes(faltantes));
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
    const faltantes = faltantesBlackline(
      leidos.flatMap((l) =>
        l.leido ? [{ tipo: l.leido.tipo, equipos: equiposDe(l.leido) }] : [],
      ),
    );
    if (faltantes.length > 0) {
      const ilegibles = leidos.filter((l) => l.error);
      throw new BadRequestException(
        mensajeFaltantes(faltantes) +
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
      origen: OrigenLecturas;
      tipo: TipoExport;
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

    const origen: OrigenLecturas =
      filas.length > 0 && filas.every((f) => f.origen === 'crowcon')
        ? 'crowcon'
        : 'blackline';
    const archivos = filas
      .filter((f) => esTipoExport(f.tipo))
      .map((f) => ({ tipo: f.tipo, equipos: f.equipos ?? [] }));
    const cubierto = new Set<AporteExport>();
    for (const a of archivos)
      for (const aporte of APORTES[a.tipo]) cubierto.add(aporte);

    // Crowcon es un solo CSV y no declara ni eventos ni límites: pedírselos
    // sería marcarle para siempre un hueco que su consola no puede llenar.
    const esperados: AporteExport[] =
      origen === 'crowcon'
        ? ['lecturas']
        : ['lecturas', 'eventos', 'exposicion', 'limites'];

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
