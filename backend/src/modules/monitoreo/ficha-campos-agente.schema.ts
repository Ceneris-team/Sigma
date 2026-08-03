import type { PlantillaFichaCampo } from '../cadenas-custodia/ficha-campo-agentes.constants';

/**
 * Catálogo de campos de `datos_agente` por agente de higiene.
 *
 * Regla de negocio: **todos los campos de la ficha son obligatorios**. Este
 * catálogo existe para que la validación conozca los campos que la ficha debe
 * tener aunque el agente nunca los haya tocado (una clave ausente en
 * `datos_agente` es un campo vacío, no un campo inexistente).
 *
 * La validación además barre dinámicamente las claves que sí llegaron en
 * `datos_agente` y no estén aquí, de modo que un campo nuevo en un formulario
 * queda cubierto sin tener que actualizar esta lista.
 */

export type TipoCampoAgente =
  /** Valor simple (texto, número, hora, selección). */
  | 'texto'
  /** Lista de filas; se exige al menos una fila con todas sus celdas llenas. */
  | 'tabla'
  /** Objeto agrupador; basta con que tenga algún dato ingresado. */
  | 'objeto'
  /** Cuestionario / grupo cerrado: todas sus respuestas deben estar llenas. */
  | 'cuestionario';

export interface DefinicionCampoAgente {
  clave: string;
  etiqueta: string;
  tipo: TipoCampoAgente;
  /** Sub-claves anotativas dentro del campo que pueden quedar vacías
   *  (p. ej. la "observación" opcional de cada ítem de un cuestionario). */
  clavesOpcionales?: string[];
  /** `true` = el campo se muestra en el desglose pero no bloquea la transición
   *  Borrador → Pendiente (excepción a "todo campo de la ficha es obligatorio"). */
  opcional?: boolean;
}

function t(clave: string, etiqueta: string): DefinicionCampoAgente {
  return { clave, etiqueta, tipo: 'texto' };
}
/** Campo de texto opcional (no bloquea el paso a Pendiente). */
function tOpc(clave: string, etiqueta: string): DefinicionCampoAgente {
  return { clave, etiqueta, tipo: 'texto', opcional: true };
}
function tabla(clave: string, etiqueta: string): DefinicionCampoAgente {
  return { clave, etiqueta, tipo: 'tabla' };
}
/** Tabla opcional: no bloquea el paso a Pendiente si queda vacía. */
function tablaOpc(clave: string, etiqueta: string): DefinicionCampoAgente {
  return { clave, etiqueta, tipo: 'tabla', opcional: true };
}
function obj(clave: string, etiqueta: string): DefinicionCampoAgente {
  return { clave, etiqueta, tipo: 'objeto' };
}
function cuest(
  clave: string,
  etiqueta: string,
  clavesOpcionales?: string[],
): DefinicionCampoAgente {
  return { clave, etiqueta, tipo: 'cuestionario', clavesOpcionales };
}

/**
 * Claves de `datos_agente` que no son campos que el agente rellene: banderas de
 * modo, datos derivados de un archivo importado, duplicados por compatibilidad
 * con el PDF o metadatos internos. No se exigen ni se listan como pendientes.
 */
export const CLAVES_DATOS_AGENTE_TECNICAS: ReadonlySet<string> = new Set([
  'incluirGraficaPdf',
  'serieTemporal',
  'serieTemporalUnidad',
  'serieTemporalNombre',
  'estadisticas',
  'percentiles',
  'graficoReferencialImagen',
  'graficoReferencialUrl',
  'variant',
  'agenteEvaluadoCorto',
  'flujoMuestreo',
  'proteccionRespiratoria',
  'codigoCassette',
  'tasaMetabolicaId',
  'iclId',
  'colaboradorNoAplica',
  'tipoDisergonomico',
  'labels',
  // Referencia interna al equipo calibrador (UUID). Llega a `datos_agente` cuando
  // la ficha se sincroniza offline (ver `prepararFichasParaSync`), pero no es un
  // campo que el agente rellene: la presencia del calibrador ya se valida por
  // `serieCalibrador`. No debe exigirse ni listarse como pendiente.
  'calibradorEquipoId',
  // El monitorista y el área/punto se evalúan como campos base de la ficha.
  'monitorista',
  'areaEvaluada',
  'area',
]);

const CAMPOS_EPP = obj('epp', 'EPP utilizado');

/** Campos comunes a las plantillas de agentes químicos (sílice, partículas, humos). */
const CAMPOS_AGENTES_QUIMICOS_BASE: DefinicionCampoAgente[] = [
  t('empresa', 'Empresa'),
  t('ubicacion', 'Zona donde labora'),
  t('horarioTrabajo', 'Horario de trabajo'),
  t('flujoEvaluacion', 'Flujo de evaluación (L/min)'),
  t('tiempoExposicion', 'Tiempo de exposición'),
  tabla('cassettes', 'Códigos de cassette y horarios'),
  cuest('flujoPre', 'Pre-calibración de flujo (F1–F3)'),
  cuest('flujoPost', 'Post-calibración de flujo (F4–F6)'),
  t('flujoPromedio', 'Flujo promedio'),
  tabla('tareasMonitoreo', 'Tareas del puesto monitoreado'),
  CAMPOS_EPP,
  t('fuenteExposicion', 'Fuente de exposición'),
  t('medidasControl', 'Medidas de control'),
  t('serieBomba', 'Serie de la bomba de muestreo'),
  t('serieCalibrador', 'Serie del calibrador'),
];

const CAMPOS_POR_PLANTILLA: Record<
  PlantillaFichaCampo,
  DefinicionCampoAgente[]
> = {
  dosimetria: [
    t('respuesta', 'Respuesta'),
    t('tasaCambio', 'Tasa de cambio'),
    t('ponderacion', 'Ponderación'),
    t('precalibracionDb', 'Precalibración (dB)'),
    t('postcalibracionDb', 'Postcalibración (dB)'),
    t('periodoEvaluacion', 'Periodo de evaluación'),
    t('estrategiaMuestreo', 'Estrategia de muestreo'),
    t('lmp', 'L.M.P.'),
    t('dosisPorcentaje', 'Dosis (%)'),
    t('twa12DbA', 'TWA 12 h (dBA)'),
    t('lpAeqT', 'LpAeq,T'),
    tabla('tareasMonitoreo', 'Tareas monitoreadas'),
    t('ubicacion', 'Zona donde labora'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    tabla('puestosLaboresConjuntas', 'Puestos que realizan labores conjuntas'),
    t('informacionAdicional', 'Información adicional'),
    CAMPOS_EPP,
    obj('proteccionAuditiva', 'Protección auditiva (detallar)'),
    t('serieDosimetro', 'Serie del dosímetro'),
    t('serieCalibrador', 'Serie del calibrador'),
  ],

  sonometria: [
    t('empresa', 'Empresa'),
    t('tasaCambio', 'Tasa de cambio'),
    t('ponderacion', 'Ponderación'),
    t('respuesta', 'Respuesta'),
    t('tasaPonderacionRespuesta', 'Tasa / ponderación / respuesta'),
    t('ambiente', 'Ambiente'),
    t('precalibracion', 'Precalibración'),
    t('postcalibracion', 'Postcalibración'),
    t('dosis', 'Dosis'),
    t('leq', 'Leq'),
    t('twa12', 'TWA 12 h'),
    tabla('filasEvaluacion', 'Puestos que laboran dentro del área evaluada'),
    tablaOpc('filasFuente', 'Fuentes generadoras de ruido'),
    t('descripcionFuente1', 'Descripción de la fuente 1'),
    // Solo la primera descripción de fuente es obligatoria; las demás son opcionales.
    tOpc('descripcionFuente2', 'Descripción de la fuente 2'),
    tOpc('descripcionFuente3', 'Descripción de la fuente 3'),
    tOpc('descripcionFuente4', 'Descripción de la fuente 4'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    t('observaciones', 'Observaciones'),
    t('serieSonometro', 'Serie del sonómetro'),
    t('serieCalibrador', 'Serie del calibrador'),
  ],

  agentes_quimicos: [
    ...CAMPOS_AGENTES_QUIMICOS_BASE,
    t('lmp', 'L.M.P. (mg/m³)'),
  ],

  humos_metalicos: [
    ...CAMPOS_AGENTES_QUIMICOS_BASE,
    t('materialAporte', 'Material de aporte'),
    t('metalBase', 'Metal base'),
    t('tareaMonitoreo', 'Tarea monitoreada'),
    t('tipoSoldadura', 'Tipo de soldadura'),
  ],

  gases: [
    t('empresa', 'Empresa'),
    t('ubicacion', 'Zona donde labora'),
    t('horaMonitoreoInicio', 'Hora de inicio del monitoreo'),
    t('horaMonitoreoFin', 'Hora de fin del monitoreo'),
    t('tiempoExposicion', 'Tiempo de exposición'),
    tabla('filasAgentes', 'Agentes evaluados'),
    t('materialCompuesto', 'Material / compuesto'),
    t('frecuenciaTiempoUso', 'Frecuencia y tiempo de uso'),
    t('ubicacionMonitoreo', 'Ubicación del monitoreo'),
    t('descripcionTareasMonitoreo', 'Descripción de las tareas monitoreadas'),
    t('duracionFrecuenciaTarea', 'Duración y frecuencia de la tarea'),
    tabla('filasCaracterizacion', 'Caracterización del área'),
    t('descripcionActividadesPuesto', 'Descripción de actividades del puesto'),
    t('descripcionAreaZona', 'Descripción del área / zona'),
    CAMPOS_EPP,
    t('fuenteExposicion', 'Fuente de exposición'),
    t('medidasControl', 'Medidas de control'),
    t('serieEquipo', 'Serie del equipo'),
  ],

  biologicos: [
    t('empresa', 'Empresa'),
    t('tipoBiologico', 'Tipo de agente biológico'),
    t('zonaEvaluada', 'Zona evaluada'),
    t('ventilacion', 'Ventilación'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    t('detallesDesinfeccion', 'Detalles de desinfección'),
    t('observaciones', 'Observaciones'),
  ],

  estres_termico_calor: [
    t('empresa', 'Empresa'),
    t('zonaLabora', 'Zona donde labora'),
    t('horaMonitoreoInicio', 'Hora de inicio del monitoreo'),
    t('horaMonitoreoFin', 'Hora de fin del monitoreo'),
    t('aclimatado', 'Trabajador aclimatado'),
    t('posicionMovimiento', 'Posición y movimiento del cuerpo'),
    t('tipoTrabajo', 'Tipo de trabajo'),
    t('tipoPrenda', 'Tipo de prenda'),
    t('prendasAdicionales', 'Prendas adicionales'),
    t('lugarActividad', 'Lugar de la actividad'),
    t('hidratacion', 'Hidratación'),
    t('actividades', 'Actividades realizadas'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    t('observaciones', 'Observaciones'),
    tabla('medicionesLabor', 'Mediciones en labor'),
    tabla('medicionesDescanso', 'Mediciones en descanso'),
    t('serieEquipo', 'Serie del equipo'),
  ],

  estres_termico_frio: [
    t('horaInicioMonitoreo', 'Hora de inicio del monitoreo'),
    t('horaFinMonitoreo', 'Hora de fin del monitoreo'),
    t('tasaMetabolicaWm2', 'Tasa metabólica (W/m²)'),
    t('icl', 'Aislamiento de la ropa (Icl)'),
    t('condicionesAtmosfericas', 'Condiciones atmosféricas'),
    t('lugarActividad', 'Lugar de la actividad'),
    t('condicionTecho', 'Condición del techo'),
    t('calefaccionTipo', 'Tipo de calefacción'),
    t('calefaccionFrecuencia', 'Frecuencia de calefacción'),
    t('descripcionPrenda', 'Descripción de la prenda'),
    t('partesNoCubiertas', 'Partes del cuerpo no cubiertas'),
    t('prendaExteriorExterior', 'Prenda exterior'),
    t('actividadesRealizadas', 'Actividades realizadas'),
    tabla('mediciones', 'Mediciones registradas'),
    t('observaciones', 'Observaciones'),
  ],

  vibracion_mano_brazo: [
    t('empresa', 'Empresa'),
    t('zonaLabora', 'Zona donde labora'),
    t('jornadaLaboral', 'Jornada laboral'),
    t('horarioTrabajo', 'Horario de trabajo'),
    t('tipoAdaptador', 'Tipo de adaptador'),
    t('coefFrecuencia', 'Coeficiente de frecuencia'),
    t('factorK', 'Factor K'),
    t('tiempoExpCont', 'Tiempo de exposición continua'),
    t('tiempoExpDiaria', 'Tiempo de exposición diaria'),
    tabla('filasTareas', 'Tareas monitoreadas'),
    tabla('filasResultados', 'Resultados de la medición'),
    t('descripcionCiclos', 'Descripción de los ciclos'),
    t('equipoVibracion', 'Equipo / herramienta que genera la vibración'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    t('observaciones', 'Observaciones'),
    // Sin EPP: el catálogo está retirado de la ficha de campo de vibración
    // (ver `GRUPOS_POR_AGENTE` en el frontend), así que no hay nada que llenar.
    t('serieVibrometro', 'Serie del vibrómetro'),
    t('calibracionEquipo', 'Calibración del equipo'),
  ],

  vibracion_cuerpo_completo: [
    t('empresa', 'Empresa'),
    t('zonaLabora', 'Zona donde labora'),
    t('jornadaLaboral', 'Jornada laboral'),
    t('horarioTrabajo', 'Horario de trabajo'),
    t('posicionSensor', 'Posición del sensor'),
    t('coefFrecuencia', 'Coeficiente de frecuencia'),
    t('factorK', 'Factor K'),
    t('tiempoExpCont', 'Tiempo de exposición continua'),
    t('tiempoExpDiaria', 'Tiempo de exposición diaria'),
    tabla('filasTareas', 'Tareas monitoreadas'),
    tabla('resultados', 'Resultados de la medición'),
    t('descripcionCondicionesAsiento', 'Condiciones del asiento'),
    t('equipoTrabajo', 'Equipo de trabajo'),
    t('zonaTransito', 'Zona de tránsito'),
    t('tipoSuperficie', 'Tipo de superficie'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    t('observaciones', 'Observaciones'),
    // Sin EPP: catálogo retirado de la ficha de campo de vibración.
    t('serieVibrometro', 'Serie del vibrómetro'),
  ],

  iluminacion: [
    t('zonaEvaluacion', 'Zona de evaluación'),
    tabla('resultados', 'Resultados de la medición'),
    tabla('puestosArea', 'Puestos que laboran en el área'),
    cuest('tiposLuminaria', 'Tipos de luminaria', ['observaciones', 'cantidad', 'especificar']),
    t('descripcionAmbiente', 'Descripción del ambiente'),
  ],

  radiacion_uv: [
    t('empresa', 'Empresa'),
    t('horarioTrabajo', 'Horario de trabajo'),
    t('zonaLabora', 'Zona donde labora'),
    tabla('medicionesUva', 'Mediciones de radiación UVA'),
    t('antiguedadPuesto', 'Antigüedad en el puesto'),
    t('tiempoExpDiaria', 'Tiempo de exposición diaria'),
    t('horaEvaluacion', 'Hora de evaluación'),
    t('descripcionAmbiente', 'Descripción del ambiente'),
    cuest('exposicion', 'Condiciones de exposición'),
    t('medidasProteccion', 'Medidas de protección'),
  ],

  uso_pantallas: [
    tabla('tareasPuesto', 'Tareas del puesto'),
    t('condicionesMobiliario', 'Condiciones del mobiliario'),
    // Cada ítem lleva `respuesta` (obligatoria) y `observacion` (opcional).
    cuest('evaluacion', 'Evaluación de uso de pantallas', ['observacion']),
    t('observaciones', 'Observaciones'),
  ],

  factores_disergonomicos: [
    t('zonaLabora', 'Zona donde labora'),
    tabla('tareasPuesto', 'Tareas del puesto'),
  ],

  factores_psicosociales: [
    tabla('tareasPuesto', 'Tareas del puesto'),
    cuest('apartado1', 'Apartado 1 del cuestionario'),
    cuest('apartado2', 'Apartado 2 del cuestionario'),
    cuest('apartado3', 'Apartado 3 del cuestionario'),
    cuest('apartado4', 'Apartado 4 del cuestionario'),
    t('apartado5TrabajoDomestico', 'Apartado 5 — trabajo doméstico'),
    cuest('apartado5', 'Apartado 5 del cuestionario'),
    cuest('apartado6', 'Apartado 6 del cuestionario'),
    t('cambiosPuesto', 'Cambios en el puesto'),
    t('observacionesCuestionario', 'Observaciones del cuestionario'),
  ],
};

/** Campos extra según la variante elegida dentro de una misma plantilla. */
const CAMPOS_VARIANTE_DISERGONOMICOS: Record<
  'pantallas' | 'general',
  DefinicionCampoAgente[]
> = {
  pantallas: [
    t('condicionesMobiliario', 'Condiciones del mobiliario'),
    cuest('evaluacion', 'Evaluación de puesto con pantallas', ['observacion']),
    t('observaciones', 'Observaciones'),
  ],
  general: [
    cuest('factoresRiesgo', 'Factores de riesgo disergonómico'),
    t('descripcionAreaTrabajo', 'Descripción del área de trabajo'),
    tabla('posturasForzadas', 'Posturas forzadas'),
    cuest('tareasRepetitivas', 'Tareas repetitivas'),
    cuest('manipulacionCarga', 'Manipulación manual de carga'),
    tabla('mobiliarioHerramientas', 'Mobiliario y herramientas'),
  ],
};

/** Campos de biológicos que solo aplican cuando se muestrea aire. */
const CAMPOS_BIOLOGICOS_AIRE: DefinicionCampoAgente[] = [
  tabla('muestrasAire', 'Muestras de aire'),
];

/** Campos de biológicos que solo aplican cuando se muestrea superficie. */
const CAMPOS_BIOLOGICOS_SUPERFICIE: DefinicionCampoAgente[] = [
  tabla('muestras', 'Muestras tomadas'),
];

/**
 * Campos que debe tener la ficha de esta plantilla, resolviendo las variantes
 * que el propio formulario elige (p. ej. disergonómicos general vs. pantallas).
 */
export function camposEsperadosDatosAgente(
  plantilla: PlantillaFichaCampo | null,
  datos: Record<string, unknown>,
): DefinicionCampoAgente[] {
  if (!plantilla) return [];
  const base = CAMPOS_POR_PLANTILLA[plantilla] ?? [];

  if (plantilla === 'factores_disergonomicos') {
    const variante = datos['tipoDisergonomico'] === 'pantallas' ? 'pantallas' : 'general';
    return [...base, ...CAMPOS_VARIANTE_DISERGONOMICOS[variante]];
  }

  if (plantilla === 'biologicos') {
    const esAire = datos['tipoBiologico'] === 'aire';
    return [...base, ...(esAire ? CAMPOS_BIOLOGICOS_AIRE : CAMPOS_BIOLOGICOS_SUPERFICIE)];
  }

  return base;
}

/** Etiqueta legible para una clave de `datos_agente` sin definición explícita. */
export function etiquetaDesdeClave(clave: string): string {
  const conEspacios = clave
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return conEspacios.charAt(0).toUpperCase() + conEspacios.slice(1);
}
