/**
 * Contrato del API de "Análisis de gases": los tipos que viajan entre el
 * backend y el frontend. Es la única definición: el backend los usa al armar
 * las respuestas y `frontend/modules/monitoreo/analisis-datos.api.ts` los
 * reexporta tal cual (HT-88). Antes había dos copias a mano que ya se habían
 * separado: el frontend tenía `jornadas` y `calidad` como opcionales y el
 * backend los mandaba siempre.
 *
 * Reglas para que el frontend pueda importarlo sin arrastrar el backend:
 * - Sin `import` de ningún tipo. Todo lo que necesite un tipo de aquí se
 *   declara aquí.
 * - Solo `type` e `interface`: nada que exista en tiempo de ejecución.
 *
 * Todas las fechas son wall-clock del detector (`YYYY-MM-DDTHH:mm:ss`, sin
 * zona), salvo `createdAt`, `actualizadoEn` y las de auditoría, que son ISO.
 */

// ── Origen de los datos ──────────────────────────────────────────────────────

/**
 * Fabricante del detector cuyo export se importó. Cada valor tiene su parser
 * en `analisis-datos-parsers.ts`, que no compila si falta alguno.
 */
export type OrigenLecturas = 'blackline' | 'crowcon' | 'hanwei';

/**
 * Cuál de los exports de la consola es el archivo. No es una etiqueta
 * decorativa: decide si sus filas entran como serie y qué aporta al conjunto.
 * Se reconoce por las columnas, nunca por el nombre — "PROMEDIO", "STEL" y
 * "TWA" no son nombres de Blackline sino los que alguien escribió al armar el
 * pivot en la consola, y cambian entre operadores.
 */
export type TipoExport =
  | 'device-log'
  | 'device-report'
  | 'largo'
  | 'pivot-promedio'
  | 'pivot-twa'
  | 'crowcon'
  | 'hanwei'
  | 'desconocido';

/** Qué cubre cada tipo de export. Es lo que el checklist compara. */
export type AporteExport = 'lecturas' | 'eventos' | 'exposicion' | 'limites';

// ── Límites ──────────────────────────────────────────────────────────────────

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
  /** Cambio de promedio entre horas a partir del cual se marca una inflexión. */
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

/** Valores de una plantilla de norma elegida explícitamente. */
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

/** Los límites que se pueden editar. Los del equipo salen del archivo y no se tocan. */
export type CampoUmbralEditable =
  | 'limiteInferior'
  | 'limiteSuperior'
  | 'evacuacion'
  | 'holgura'
  | 'stel'
  | 'twa'
  | 'umbralCambio'
  | 'toleranciaDeriva';

export interface GuardarUmbralInput {
  /** Obligatoria para crear un gas; no modifica unidades existentes. */
  unidad?: string;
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

/** Un cambio de los límites vigentes de un gas: quién, cuándo y qué campo pasó de cuánto a cuánto. */
export interface CambioUmbral {
  fecha: string;
  usuario: string | null;
  /** SS-12: identidad del autor; opcional para conservar compatibilidad con respuestas anteriores. */
  usuarioId?: string | null;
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

// ── Importaciones ────────────────────────────────────────────────────────────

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

export interface LimiteEquipoImportado {
  gas: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  stel: number | null;
  twa: number | null;
  sobreLimite: number | null;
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

export interface ArchivoLote {
  nombreArchivo: string;
  /** null si el archivo se rechazó; entonces `error` dice por qué. */
  importacion: Importacion | null;
  tipoExport: TipoExport;
  nota: string | null;
  error: string | null;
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

/**
 * Un equipo al que, mirando todo lo importado, le falta alguno de los
 * exports obligatorios de su fabricante. No es lo mismo que un aporte sin
 * cubrir: el Device Log y el Device Report aportan los dos `lecturas` y
 * `eventos`, así que con uno solo el checklist de aportes queda entero y aun
 * así se han perdido las lecturas que solo traía el otro. Ver DEF-05.
 */
export interface JornadaIncompleta {
  /** `null` solo si no hay ninguna lectura a la que atribuir el hueco. */
  equipo: string | null;
  faltan: TipoExport[];
  /** Los que faltan, con el nombre que les da la consola del fabricante. */
  nombres: string[];
}

/**
 * Qué cubre lo importado hasta ahora y qué falta. Es informativo, nunca
 * bloquea: quien solo tiene dos de los cinco exports tiene que poder trabajar
 * con ellos, pero sabiendo qué se está perdiendo.
 */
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

/** Un archivo borrado del módulo, tal como quedó en la auditoría. */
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

// ── Calidad de la medición ───────────────────────────────────────────────────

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

export interface AvisoCadencia {
  archivo: string;
  equipo: string;
  gas: string;
  fecha: string;
  cadenciaMin: number;
  cadenciaMaxMin: number;
}

export interface RevisionCadencia {
  requiereConfirmacion: boolean;
  advertencias: AvisoCadencia[];
}

// ── Detectores ───────────────────────────────────────────────────────────────

export interface EntradaDetector {
  serie: string;
  marca: string;
  modelo: string;
  fechaCalibracion: string;
  fechaVencimiento: string;
  ultimoBump?: string | null;
}

export type EstadoCalibracion =
  | 'vigente'
  | 'por_vencer'
  | 'vencida'
  | 'sin_certificado';

export interface Detector {
  id: string;
  serie: string;
  marca: string | null;
  modelo: string | null;
  fechaCalibracion: string | null;
  fechaVencimiento: string | null;
  ultimoBump: string | null;
  ultimaCalibracionEvento: string | null;
  estado: EstadoCalibracion;
  pendienteCompletar: boolean;
}

/** Cómo resolvió la persona el detector de un archivo al importarlo. */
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

export interface DetectorPendiente {
  /** Más de un detector activo compatible: requiere corregir el catálogo. */
  motivo?: 'ambiguo';
  clave: string;
  origen: OrigenLecturas;
  numeroSerie: string | null;
  archivos: string[];
}

export interface RevisionDetectores {
  catalogo: DetectorCatalogo[];
  pendientes: DetectorPendiente[];
}

export type MotivoFlota =
  | 'alarmas'
  | 'fuera_limite'
  | 'sin_registro'
  | 'calibracion_vencida'
  | 'sin_certificado';

export interface DetectorFlota {
  equipo: string;
  gas: string;
  gases: string[];
  alarmas: number;
  horasFueraLimite: number;
  jornadasSinRegistrar: number;
  estadoCalibracion: EstadoCalibracion;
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

// ── Veredicto por jornada (HU-08) ────────────────────────────────────────────

/**
 * Cómo salió una jornada (equipo + día), de peor a mejor:
 * - `no_conforme`: algún gas llegó al nivel de evacuación (alarma `alta`) o
 *   tuvo un TWA confiable por encima de su límite ajustado a la jornada:
 *   sobreexposición aunque ninguna lectura hiciera saltar la alarma.
 * - `con_alarmas`: hubo alarmas, todas en el punto de ajuste (`baja`).
 * - `incompleta`: sin alarmas, pero algún gas no tiene medición suficiente
 *   por disponibilidad, cobertura o cadencia (`CalidadMedicion.motivos`): no se
 *   puede afirmar que fue conforme.
 * - `conforme`: sin alarmas y con todos los gases medidos.
 */
export type EstadoJornada =
  | 'conforme'
  | 'con_alarmas'
  | 'no_conforme'
  | 'incompleta';

/**
 * El gas que decide el veredicto y su peor valor frente al límite que cruzó o
 * al que más se acercó:
 * - con alarmas, el pico de la más grave (primero las de evacuación);
 * - sin alarma de evacuación pero con TWA excedido, el TWA del día frente a
 *   su límite ajustado (`tipoLimite: 'twa'`, `hora` = última lectura);
 * - sin alarmas, el gas tóxico con el máximo más cerca de su límite superior.
 *   El O₂ (que tiene límite inferior) solo entra si no hay otro: su 20.9 %vol
 *   está siempre al 93 % del 19.5 y taparía al gas que de verdad se acercó.
 */
export interface GasCriticoJornada {
  gas: string;
  unidad: string;
  valor: number;
  /** Instante del valor, `YYYY-MM-DDTHH:mm:ss`. */
  hora: string;
  limite: number | null;
  /** Qué límite: evacuación, punto de ajuste superior o inferior, o TWA ajustado. */
  tipoLimite: 'evacuacion' | 'twa' | 'superior' | 'inferior' | null;
  sentido: SentidoAlarma;
  /** Valor / límite (o límite / valor cuando el gas baja), en %. */
  porcentaje: number | null;
}

/** Una jornada con su veredicto, sin lecturas: lo que cabe en una fila de la lista. */
export interface VeredictoJornada {
  equipo: string;
  /** `YYYY-MM-DD`, día del reloj del detector. */
  fecha: string;
  /** El monitorista del registro de la jornada o, sin registro, el usuario del export. */
  trabajador: string | null;
  /**
   * De dónde salió `trabajador`. El usuario del export es a quien estaba
   * asignado el equipo, no necesariamente quien lo llevó ese día.
   */
  trabajadorOrigen: 'registro' | 'export' | null;
  estado: EstadoJornada;
  gases: string[];
  lecturas: number;
  /** Primera y última lectura del día (`HH:MM`). */
  primeraLectura: string;
  ultimaLectura: string;
  alarmas: number;
  /** Las de nivel `alta`: las que hacen la jornada no conforme. */
  alarmasEvacuacion: number;
  /** Gases con avisos de disponibilidad, cobertura o cadencia de la jornada. */
  gasesIncompletos: string[];
  /** Gases con TWA confiable por encima de su límite ajustado a la jornada. */
  gasesTwaExcedido: string[];
  /** `null` solo si el día no tiene ninguna lectura con valor. */
  gasCritico: GasCriticoJornada | null;
}

export interface JornadasVeredicto {
  /** Rango consultado (`YYYY-MM-DD`); `null` si no hay ninguna lectura. */
  desde: string | null;
  hasta: string | null;
  /** De la más reciente a la más antigua, ya filtradas por equipo y trabajador. */
  jornadas: VeredictoJornada[];
  /**
   * Opciones de los filtros: todos los equipos y trabajadores del rango, sin
   * aplicar los filtros de equipo y trabajador, para poder cambiar de uno a otro.
   */
  equipos: string[];
  trabajadores: string[];
}

// ── Serie ────────────────────────────────────────────────────────────────────

export interface HoraAgregada {
  /** Inicio de la hora, wall-clock del detector: `YYYY-MM-DDTHH:00:00`. */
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

export interface EstadoGas {
  gas: string;
  unidad: string;
  horasConDatos: number;
  horasFuera: number;
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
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

/** El TWA de un día calendario del detector, con su propia jornada y su límite ajustado. */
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

/**
 * Tramo de más de `HUECO_MIN` sin ninguna lectura, entre la última antes del
 * silencio y la primera después. `apagado` = el tramo empieza con el "Logged
 * off" del equipo; si no, estuvo encendido y no grabó.
 */
export interface Hueco {
  /** Última lectura antes del silencio. */
  inicio: string;
  /** Primera lectura después. */
  fin: string;
  minutos: number;
  apagado: boolean;
}

/**
 * Hueco de un archivo que otro archivo sí cubre, así que en la serie
 * combinada no hay hueco. Caso típico: el Device Log solo graba cada 20-30
 * min en tramos que el STEL.xlsx cubre cada 5 min. La pantalla lo aclara para
 * que nadie abra un archivo suelto y crea que faltan datos.
 */
export interface HuecoCubierto {
  archivo: string;
  inicio: string;
  fin: string;
  minutos: number;
  /** Los archivos que sí traen lecturas en ese tramo. */
  cubiertoPor: string[];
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
  huecos: Hueco[];
  huecosCubiertos: HuecoCubierto[];
  /** Qué aportó cada archivo importado a esta serie. */
  fuentes: FuenteSerie[];
  /** Una curva de lecturas crudas por archivo. `null` si no se pidió comparar. */
  comparacion: CurvaFuente[] | null;
  /**
   * HU-18: con qué escenario se calculó. `null` = con lo vigente. Mientras no
   * sea `null`, `umbral`, los estados y los indicadores son simulados.
   */
  simulacion: SimulacionSerie | null;
}

export interface ParamsSerie {
  equipo: string;
  gas: string;
  desde?: string;
  hasta?: string;
  /** Añade una curva por archivo de origen para contrastarlos entre sí. */
  comparar?: boolean;
  /**
   * HU-18: calcula la serie con este escenario en lugar de lo vigente. Solo
   * en memoria: no se guarda nada (SIG-812).
   */
  escenario?: EscenarioSimulado;
}

// ── Simulación «¿qué pasaría si?» (HU-18, SIG-746) ───────────────────────────

/**
 * Las variables que el higienista puede probar sobre una serie sin guardarlas
 * (SIG-811). Son los límites que deciden los estados —puntos de ajuste,
 * evacuación, STEL, TWA— y la jornada sobre la que se reparte el TWA. Nada
 * más: las lecturas, la holgura, el umbral de cambio, la tolerancia de deriva
 * y los límites del equipo no se simulan.
 */
export type VariableSimulable =
  | 'limiteInferior'
  | 'limiteSuperior'
  | 'evacuacion'
  | 'stel'
  | 'twa'
  | 'jornadaHoras';

/**
 * Un escenario: lo que cambia frente a lo vigente. Cada campo:
 * - ausente (`undefined`): se queda el valor vigente;
 * - `null`: el escenario quita ese límite (o, en `jornadaHoras`, usa las
 *   horas del Excel);
 * - un número: el valor a probar.
 *
 * `twa` es el límite de 8 h, sin ajustar al turno: el ajuste por jornada se
 * aplica después, igual que a los vigentes.
 */
export type EscenarioSimulado = Partial<
  Record<VariableSimulable, number | null>
>;

/** Un valor que el escenario cambió, para mostrar vigente frente a simulado. */
export interface CambioSimulado {
  variable: VariableSimulable;
  /** Lo vigente: el límite configurado, o las horas del Excel en la jornada. */
  vigente: number | null;
  simulado: number | null;
}

/** Marca de una serie calculada con un escenario y no con lo vigente. */
export interface SimulacionSerie {
  escenario: EscenarioSimulado;
  cambios: CambioSimulado[];
}

// ── Seguridad: lo que registra la persona, no el detector ────────────────────

/**
 * Qué tan seguro es el fin de una alarma:
 * - `medido`: la lectura de vuelta llegó a un minuto o menos de la última fuera.
 * - `aproximado`: llegó más tarde; la duración es un máximo.
 * - `sin-lectura`: no hubo lectura dentro en `CORTE_ALARMA_MIN` (detector
 *   apagado, fin del archivo); `fin` es la última fuera y la duración es un
 *   mínimo.
 */
export type CierreAlarma = 'medido' | 'aproximado' | 'sin-lectura';

export type NivelAlarma = 'alta' | 'baja';
export type SentidoAlarma = 'sobre' | 'bajo';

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
  nivel: NivelAlarma;
  sentido: SentidoAlarma;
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
 * Justificación de una alarma concreta. La alarma no está guardada en ninguna
 * tabla —se recalcula sobre las lecturas—, así que se identifica por dónde
 * empezó: gas, nivel, sentido e instante de la primera lectura que cruzó.
 * Texto vacío la borra.
 */
export interface GuardarJustificacionAlarmaInput {
  equipo: string;
  gas: string;
  nivel: NivelAlarma;
  sentido: SentidoAlarma;
  /** `YYYY-MM-DDTHH:mm:ss`. */
  inicio: string;
  texto: string;
}

export interface JustificacionAlarma extends Omit<
  GuardarJustificacionAlarmaInput,
  'texto'
> {
  texto: string | null;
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

// ── Asistente IA ─────────────────────────────────────────────────────────────

export type PrioridadRecomendacion = 'alta' | 'media' | 'baja';

export interface Recomendacion {
  prioridad: PrioridadRecomendacion;
  titulo: string;
  detalle: string;
}

export type NivelRiesgo = 'critico' | 'alto' | 'moderado' | 'bajo';

export interface AnalisisAsistente {
  /** Quién redactó: el modelo de IA o las reglas locales. */
  motor: 'ia' | 'reglas';
  modelo: string | null;
  /** Aviso cuando se cayó a reglas por un problema con la IA. */
  aviso: string | null;
  /** Advertencia de privacidad del proveedor (nivel gratuito de Gemini). Null si no aplica. */
  privacidad: string | null;
  riesgo: NivelRiesgo;
  resumen: string;
  hallazgos: string[];
  recomendaciones: Recomendacion[];
  /** Una sola decisión, en imperativo, para el responsable del área. */
  decision: string;
  /** Verdadero cuando el texto sale de la caché en BD: no se llamó (ni se pagó) a la IA. */
  cacheado: boolean;
  /** Cuándo se redactó el análisis guardado. Null si se acaba de generar. */
  generadoEn: string | null;
  /** Modelo de la cadena que lo redactó ("A", "B"…). Null si salió de reglas o de la caché. */
  letra?: string | null;
}

export type ProveedorIANombre = 'gemini' | 'anthropic' | 'groq';

/** Cuota del día de un modelo. Es de la clave del servidor: la comparte toda la plataforma. */
export interface EstadoCuota {
  /** Peticiones que salieron bien hoy desde este proceso. */
  usadasHoy: number;
  limiteDiario: number | null;
  /** Peticiones que quedan hoy; null si nadie lo sabe. */
  restantes: number | null;
  /**
   * De dónde sale `restantes`: lo dijo la API, lo cuenta el servidor, o la
   * API lo dirá con su primera respuesta (`pendiente`). Null: nadie lo sabe.
   */
  fuente: 'api' | 'conteo' | 'pendiente' | null;
  /** Agotado hasta esta hora (ISO); null si responde. */
  agotadoHasta: string | null;
}

export interface EstadoModeloIA {
  /** "A", "B"…: el orden de la cadena. */
  letra: string;
  proveedor: ProveedorIANombre;
  /** Nombre comercial para la pantalla: Gemini, Groq, Claude. */
  nombre: string;
  modelo: string;
  cuota: EstadoCuota | null;
  /**
   * Preguntas que caben en lo que queda: restantes / llamadas por pregunta.
   * Null si no se sabe cuántas peticiones quedan.
   */
  preguntasRestantes: number | null;
}

export interface EstadoIA {
  modelos: EstadoModeloIA[];
  /** Letra del que atenderá la próxima pregunta; null: responde el motor de reglas. */
  activo: string | null;
  /** Peticiones a la IA que gasta en promedio una pregunta (las vueltas de herramientas cuentan). */
  llamadasPorPregunta: number;
}

/** Una pregunta o respuesta del chat. El servidor no guarda el hilo: viaja entero. */
export interface MensajeChat {
  rol: 'usuario' | 'asistente';
  texto: string;
}

export interface RespuestaChat {
  motor: 'ia' | 'reglas';
  modelo: string | null;
  texto: string;
  aviso: string | null;
  privacidad: string | null;
  /** Qué herramientas consultó el modelo, en orden: es la traza de dónde salen las cifras. */
  herramientas: string[];
  /** Lo que la persona podría responder a continuación; la pantalla lo ofrece como atajos. */
  sugerencias: string[];
  /** Verdadero cuando la IA falló por algo pasajero y tiene sentido volver a preguntar. */
  reintentable: boolean;
  /** Modelo de la cadena que respondió ("A", "B"…). Null si respondió el motor de reglas. */
  letra: string | null;
  /** Cómo queda la IA tras esta respuesta: quién atiende la siguiente y cuánto le queda. */
  ia: EstadoIA;
}

// ── Jornadas agrupadas (HT-06) ───────────────────────────────────────────────

/** Parámetros de GET /jornadas/agrupadas; los valida `validarAgrupacion`. */
export interface ConsultaAgrupacionJornadas {
  desde: string;
  hasta: string;
  agrupacion?: 'dia' | 'turno';
  inicioTurno?: string;
  horasTurno?: number;
  equipo?: string;
  gas?: string;
}

export type GrupoJornada = {
  equipo: string;
  inicio: string;
  fin: string;
  primeraLectura: string;
  ultimaLectura: string;
  lecturas: number;
  gases: string[];
};
