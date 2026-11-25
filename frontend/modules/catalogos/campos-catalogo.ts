/**
 * Manifiesto de los catálogos de la familia excel_plantilla: qué campo de selección tiene
 * cada cadena y cuáles comparte con las demás.
 *
 * Es la **fuente única de verdad** de dos cosas a la vez:
 *  - la pantalla `/espacios/[codigo]/catalogos`, que arma su navegación (General + una
 *    entrada por cadena) recorriendo este archivo;
 *  - los 14 `page.tsx` de agente, que importan de aquí la clave del catálogo
 *    que alimenta cada `<select>` en vez de repetir el string a mano.
 *
 * ## General vs. por cadena
 *
 * Un campo va a `GENERAL` cuando el mismo concepto aparece en más de una
 * cadena (jornada laboral, régimen, filtros usados, ...): una sola lista para
 * todas, así el supervisor la mantiene una vez y no doce. Un campo va al grupo
 * de su cadena cuando solo existe ahí y sus valores no tienen sentido en otra
 * (la metodología NIOSH de Plomo no sirve para Iluminación, el rango LUX del
 * luxómetro no existe fuera de Iluminación).
 *
 * ⚠ Las claves `dosimetria_*` que quedan son las de campos que **solo** tiene
 * Dosimetría. Las que eran compartidas se renombraron a `cv_*` en la migración
 * `0070_catalogos_por_cadena.sql` (los valores cargados por el cliente se
 * conservaron; las fichas guardan el texto elegido, nunca la clave, así que
 * nada se rompió). Si agregas un catálogo nuevo, respeta ese criterio:
 * `cv_*` si lo comparten varias cadenas, `<agente>_*` si es de una sola.
 */

/** Claves de catálogo compartidas por varias cadenas. */
export const CAT_GENERAL = {
  JORNADA_LABORAL: 'cv_jornada_laboral',
  REGIMEN: 'cv_regimen',
  PROTECTOR_TIPO: 'cv_protector_tipo',
  PROTECTOR_MARCA_MODELO: 'cv_protector_marca_modelo',
  FILTROS_USADOS: 'cv_filtros_usados',
  BOMBA: 'cv_bomba',
  CALIBRADOR: 'cv_calibrador',
  CICLON: 'cv_ciclon',
  PERIODO_EVALUACION: 'cv_periodo_evaluacion',
  ESTATUS_OPERACION: 'cv_estatus_operacion',
  ESTRATEGIA_MUESTREO: 'cv_estrategia_muestreo',
  ESTADO_EQUIPO: 'cv_estado_equipo',
  DETALLES_ADICIONALES: 'cv_detalles_adicionales',
  CONTROL_IMPLEMENTADO: 'cv_control_implementado',
  CLIMA: 'cv_condiciones_ambientales_clima',
  SUPERVISOR_RESPONSABLE: 'cv_supervisor_responsable',
  RESPONSABLE_REVISION: 'cv_responsable_revision',
  NRR: 'cv_nrr',
  AREA: 'cv_area',
  SUPERINTENDENCIA: 'cv_superintendencia',
  ACTIVIDAD: 'cv_actividad',
} as const;

/** Claves de catálogo propias de una sola cadena. */
export const CAT_AGENTE = {
  DOSIMETRIA_OREJERAS: 'dosimetria_orejeras_marca_modelo',
  DOSIMETRIA_TAPONES: 'dosimetria_tapones_marca_modelo',
  DOSIMETRIA_OBS_EPP: 'dosimetria_obs_epp',
  DOSIMETRIA_MODELO_CALIBRADOR: 'dosimetria_modelo_calibrador',
  DOSIMETRIA_SERIE_CALIBRADOR: 'dosimetria_numero_serie_calibrador',
  DOSIMETRIA_FUENTE_RUIDO: 'dosimetria_fuente_ruido',

  VIBRACION_SISTEMA_AMORTIGUACION: 'vibracion_sistema_amortiguacion',
  VIBRACION_ESTADO_ASIENTO: 'vibracion_estado_asiento',

  PLOMO_METODOLOGIA: 'plomo_metodologia',
  PLOMO_MEDIO_MUESTREO: 'plomo_medio_muestreo',

  NEBLINA_ACIDA_METODOLOGIA: 'neblina_acida_metodologia',

  METALES_PESADOS_METODOLOGIA: 'metales_pesados_metodologia',
  METALES_PESADOS_MEDIO_MUESTREO: 'metales_pesados_medio_muestreo',

  ACIDO_INORGANICO_VOLATIL_METODOLOGIA: 'acido_inorganico_volatil_metodologia',

  GASES_VOC_BLACKLINE_MODELO: 'gases_voc_blackline_modelo',

  ILUMINACION_RANGO_LUX: 'iluminacion_rango_lux',
  ILUMINACION_TIPO_LUMINARIA: 'iluminacion_tipo_luminaria',

  SONOMETRIA_RESPUESTA: 'sonometria_respuesta',
  SONOMETRIA_TASA_CAMBIO: 'sonometria_tasa_cambio',
  SONOMETRIA_PONDERACION: 'sonometria_ponderacion',
} as const;

export interface CampoCatalogo {
  campo: string;
  etiqueta: string;
  /** Pista de dónde aparece el campo dentro de la ficha, para ubicarlo rápido. */
  seccion?: string;
}

export interface GrupoCadena {
  /** Slug del formulario: `/espacios/[codigo]/campo/<id>`. */
  id: string;
  nombre: string;
  /** Campos exclusivos de esta cadena. */
  propios: CampoCatalogo[];
  /** Campos generales que esta cadena usa (se editan una vez para todas). */
  generales: string[];
}

const G = CAT_GENERAL;
const A = CAT_AGENTE;

/** Campos compartidos, con la etiqueta que ve el supervisor. */
export const CAMPOS_GENERALES: CampoCatalogo[] = [
  { campo: G.AREA, etiqueta: 'Áreas', seccion: 'Datos del puesto' },
  { campo: G.SUPERINTENDENCIA, etiqueta: 'Superintendencias', seccion: 'Datos del puesto' },
  { campo: G.ACTIVIDAD, etiqueta: 'Actividades', seccion: 'Resultados' },
  { campo: G.NRR, etiqueta: 'NRR (dB)', seccion: 'EPP auditivo' },
  { campo: G.JORNADA_LABORAL, etiqueta: 'Jornada laboral', seccion: 'Datos del puesto' },
  { campo: G.REGIMEN, etiqueta: 'Régimen', seccion: 'Datos del puesto' },
  { campo: G.CLIMA, etiqueta: 'Clima', seccion: 'Condiciones ambientales' },
  { campo: G.PROTECTOR_TIPO, etiqueta: 'Protector respiratorio: tipo', seccion: 'EPP' },
  { campo: G.PROTECTOR_MARCA_MODELO, etiqueta: 'Protector respiratorio: marca y modelo', seccion: 'EPP' },
  { campo: G.FILTROS_USADOS, etiqueta: 'Filtros usados', seccion: 'EPP' },
  { campo: G.BOMBA, etiqueta: 'Bomba de muestreo', seccion: 'Información técnica' },
  { campo: G.CALIBRADOR, etiqueta: 'Calibrador', seccion: 'Información técnica' },
  { campo: G.CICLON, etiqueta: 'Ciclón', seccion: 'Información técnica' },
  { campo: G.PERIODO_EVALUACION, etiqueta: 'Periodo de evaluación', seccion: 'Información técnica' },
  { campo: G.ESTATUS_OPERACION, etiqueta: 'Estatus de la operación', seccion: 'Información técnica' },
  { campo: G.ESTRATEGIA_MUESTREO, etiqueta: 'Estrategia de muestreo', seccion: 'Información técnica' },
  { campo: G.ESTADO_EQUIPO, etiqueta: 'Estado del equipo (línea amarilla / pesado)', seccion: 'Verificación de controles' },
  { campo: G.CONTROL_IMPLEMENTADO, etiqueta: 'Controles implementados', seccion: 'Verificación de controles' },
  { campo: G.DETALLES_ADICIONALES, etiqueta: 'Detalles adicionales', seccion: 'Verificación de controles' },
  { campo: G.SUPERVISOR_RESPONSABLE, etiqueta: 'Supervisor responsable / Supervisor de Ceneris', seccion: 'Responsables' },
  { campo: G.RESPONSABLE_REVISION, etiqueta: 'Responsable de la revisión', seccion: 'Responsables' },
];

/**
 * Las 14 cadenas y sus campos. `generales` lista los compartidos que cada una
 * usa de verdad — no están todos en todas: p. ej. Iluminación y Sonometría son
 * monitoreo por punto (sin colaborador ni EPP), así que solo comparten los
 * responsables del pie.
 */
export const CADENAS_CATALOGO: GrupoCadena[] = [
  {
    id: 'dosimetria',
    nombre: 'Dosimetría',
    propios: [
      { campo: A.DOSIMETRIA_OREJERAS, etiqueta: 'Orejeras: marca y modelo', seccion: 'EPP auditivo' },
      { campo: A.DOSIMETRIA_TAPONES, etiqueta: 'Tapones: marca y modelo', seccion: 'EPP auditivo' },
      { campo: A.DOSIMETRIA_OBS_EPP, etiqueta: 'Observación de uso de EPP auditivo', seccion: 'EPP auditivo' },
      { campo: A.DOSIMETRIA_MODELO_CALIBRADOR, etiqueta: 'Modelo del calibrador', seccion: 'Información técnica' },
      { campo: A.DOSIMETRIA_SERIE_CALIBRADOR, etiqueta: 'N.º de serie del calibrador', seccion: 'Información técnica' },
      { campo: A.DOSIMETRIA_FUENTE_RUIDO, etiqueta: 'Fuentes de ruido', seccion: 'Resultados' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PERIODO_EVALUACION, G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO,
      G.ESTADO_EQUIPO, G.CONTROL_IMPLEMENTADO,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'vibracion',
    nombre: 'Vibración (cuerpo completo / mano-brazo)',
    propios: [
      { campo: A.VIBRACION_SISTEMA_AMORTIGUACION, etiqueta: 'Sistema de amortiguación', seccion: 'Estado del asiento' },
      { campo: A.VIBRACION_ESTADO_ASIENTO, etiqueta: 'Estado del asiento', seccion: 'Estado del asiento' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'polvo',
    nombre: 'Polvo Respirable y Sílice',
    propios: [],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION, G.ESTATUS_OPERACION,
      G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO, G.CONTROL_IMPLEMENTADO,
      G.DETALLES_ADICIONALES, G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'arsenico',
    nombre: 'Arsénico',
    propios: [],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION, G.ESTATUS_OPERACION,
      G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO, G.CONTROL_IMPLEMENTADO,
      G.DETALLES_ADICIONALES, G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'humos-metalicos',
    nombre: 'Humos Metálicos',
    propios: [],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.CALIBRADOR, G.PERIODO_EVALUACION, G.ESTATUS_OPERACION,
      G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO, G.CONTROL_IMPLEMENTADO,
      G.DETALLES_ADICIONALES, G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'plomo',
    nombre: 'Plomo',
    propios: [
      { campo: A.PLOMO_METODOLOGIA, etiqueta: 'Metodología de evaluación', seccion: 'Información técnica' },
      { campo: A.PLOMO_MEDIO_MUESTREO, etiqueta: 'Medio de muestreo', seccion: 'Información técnica' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.BOMBA, G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION,
      G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'neblina-acida',
    nombre: 'Ácido Sulfúrico (Neblinas Ácidas)',
    propios: [
      { campo: A.NEBLINA_ACIDA_METODOLOGIA, etiqueta: 'Metodología de evaluación', seccion: 'Información técnica' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.BOMBA, G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION,
      G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'metales-pesados',
    nombre: 'Metales Pesados',
    propios: [
      { campo: A.METALES_PESADOS_METODOLOGIA, etiqueta: 'Metodología de evaluación', seccion: 'Información técnica' },
      { campo: A.METALES_PESADOS_MEDIO_MUESTREO, etiqueta: 'Medio de muestreo', seccion: 'Información técnica' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.BOMBA, G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION,
      G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'gases-voc',
    nombre: 'Gases VOC (con bomba)',
    propios: [],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.BOMBA, G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION,
      G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO, G.ESTADO_EQUIPO,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'gases-voc-blackline',
    nombre: 'Gases VOC Blackline',
    propios: [
      { campo: A.GASES_VOC_BLACKLINE_MODELO, etiqueta: 'Modelo del equipo Blackline', seccion: 'Información técnica' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.PERIODO_EVALUACION, G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'gases-so2-h2s',
    nombre: 'Gases SO₂ y H₂S',
    propios: [],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'acido-inorganico-volatil',
    nombre: 'Ácido Inorgánico Volátil',
    propios: [
      { campo: A.ACIDO_INORGANICO_VOLATIL_METODOLOGIA, etiqueta: 'Metodología de evaluación', seccion: 'Información técnica' },
    ],
    generales: [
      G.JORNADA_LABORAL, G.REGIMEN, G.CLIMA,
      G.PROTECTOR_TIPO, G.PROTECTOR_MARCA_MODELO, G.FILTROS_USADOS,
      G.BOMBA, G.CALIBRADOR, G.CICLON, G.PERIODO_EVALUACION,
      G.ESTATUS_OPERACION, G.ESTRATEGIA_MUESTREO,
      G.CONTROL_IMPLEMENTADO, G.DETALLES_ADICIONALES,
      G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION,
    ],
  },
  {
    id: 'iluminacion',
    nombre: 'Iluminación',
    propios: [
      { campo: A.ILUMINACION_RANGO_LUX, etiqueta: 'Rango LUX del luxómetro', seccion: 'Información técnica' },
      { campo: A.ILUMINACION_TIPO_LUMINARIA, etiqueta: 'Tipo de luminaria', seccion: 'Resultados de evaluación' },
    ],
    // Monitoreo por punto/área: no hay colaborador, ni EPP, ni bomba — solo
    // comparte el pie de responsables y el clima del paso previo.
    generales: [G.CLIMA, G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION],
  },
  {
    id: 'sonometria',
    nombre: 'Sonometría',
    propios: [
      { campo: A.SONOMETRIA_RESPUESTA, etiqueta: 'Respuesta del sonómetro', seccion: 'Información técnica' },
      { campo: A.SONOMETRIA_TASA_CAMBIO, etiqueta: 'Tasa de cambio (dB)', seccion: 'Información técnica' },
      { campo: A.SONOMETRIA_PONDERACION, etiqueta: 'Ponderación', seccion: 'Información técnica' },
    ],
    generales: [G.CLIMA, G.SUPERVISOR_RESPONSABLE, G.RESPONSABLE_REVISION],
  },
];

/** Etiqueta de un campo, venga de donde venga (para la UI y los avisos). */
export function etiquetaDeCampo(campo: string): string {
  const general = CAMPOS_GENERALES.find((c) => c.campo === campo);
  if (general) return general.etiqueta;
  for (const cadena of CADENAS_CATALOGO) {
    const propio = cadena.propios.find((c) => c.campo === campo);
    if (propio) return propio.etiqueta;
  }
  return campo;
}

/** Todos los campos declarados, sin repetir — usado para detectar catálogos
 *  huérfanos en BD que ya no aparecen en ninguna pantalla. */
export function todosLosCampos(): string[] {
  const vistos = new Set<string>(CAMPOS_GENERALES.map((c) => c.campo));
  for (const cadena of CADENAS_CATALOGO) {
    for (const c of cadena.propios) vistos.add(c.campo);
  }
  return [...vistos];
}
