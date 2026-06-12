// src/modules/cronograma/interfaces/cronograma.interfaces.ts
// ─────────────────────────────────────────────────────────────────────────────
// NOTA: Este archivo extiende el existente agregando los tipos de HU-15.
// Los tipos anteriores (TipoBloque, BloqueProyectado, etc.) no se tocan.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tipos de bloque disponibles, alineados con el ENUM tipo_bloque_cronograma en PostgreSQL.
 */
export type TipoBloque = 'traslado' | 'induccion' | 'campo' | 'gabinete';

/**
 * Tipos de día disponibles, alineados con el ENUM tipo_dia_cronograma en PostgreSQL.
 */
export type TipoDia = 'campo' | 'traslado' | 'induccion' | 'gabinete' | 'descanso';

/**
 * Representa un bloque proyectado (calculado) antes de persistir.
 * Se usa en el preview y también al construir los registros finales.
 */
export interface BloqueProyectado {
  tipo_bloque: TipoBloque;
  fecha_inicio: string; // 'YYYY-MM-DD'
  fecha_fin: string;    // 'YYYY-MM-DD'
  orden: number;
  duracion_dias: number;
}

/**
 * Respuesta del endpoint de preview de bloques.
 * El frontend usa esto para pintar el calendario visual en tiempo real.
 */
export interface PreviewBloquesResponse {
  sede: {
    id: string;
    nombre: string;
    dias_traslado: number;
    dias_induccion: number;
  };
  bloques: BloqueProyectado[];
  fecha_fin_calculada: string;
  alerta_facturacion: boolean;
  alerta_facturacion_mensaje: string | null;
}

/**
 * Respuesta del endpoint de activación del cronograma.
 */
export interface CronogramaActivadoResponse {
  proyecto: {
    id: string;
    nombre: string;
    estado: string;
    fecha_inicio: string;
    fecha_fin: string;
    alerta_facturacion: boolean;
    sustento_doc_url: string;
    sustento_doc_nombre: string;
  };
  bloques: BloqueProyectado[];
  alerta_facturacion_mensaje: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// HU-15: Días de campo
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Representa un día de campo ya persistido en cronograma_dias.
 */
export interface DiaCampoRegistrado {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: TipoDia;
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
}

/**
 * Resultado del bulk-insert de días de campo.
 * Devuelve cuántos se insertaron, cuáles ya existían (duplicados omitidos)
 * y la lista completa actualizada para que el frontend refresque el calendario.
 */
export interface RegistrarDiasCampoResponse {
  insertados: number;
  duplicados: string[];          // fechas que ya existían y se omitieron
  dias: DiaCampoRegistrado[];    // lista completa de días de campo del proyecto tras la operación
}

/**
 * Respuesta del GET de días de campo de un proyecto.
 */
export interface ListaDiasCampoResponse {
  proyecto_id: string;
  total: number;
  dias: DiaCampoRegistrado[];
}

/**
 * Respuesta del DELETE de un día de campo.
 */
export interface EliminarDiaCampoResponse {
  message: string;
  dia_eliminado: {
    id: string;
    fecha: string;
  };
  dias_restantes: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// HU-Traslado: Días de traslado (fechas específicas)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Representa un día de traslado ya persistido en cronograma_dias.
 */
export interface DiaTrasladoRegistrado {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'traslado';
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
}

/**
 * Resultado del bulk-insert de días de traslado.
 * Devuelve cuántos se insertaron, cuáles ya existían (duplicados omitidos),
 * la lista completa actualizada y el conteo sincronizado con proyectos.dias_traslado.
 */
export interface RegistrarDiasTrasladoResponse {
  insertados: number;
  duplicados: string[];
  dias: DiaTrasladoRegistrado[];
  proyectos_dias_traslado_count: number;
}

/**
 * Respuesta del GET de días de traslado de un proyecto.
 */
export interface ListaDiasTrasladoResponse {
  proyecto_id: string;
  total: number;
  dias: DiaTrasladoRegistrado[];
  proyectos_dias_traslado_count: number;
}

/**
 * Respuesta del DELETE de un día de traslado.
 */
export interface EliminarDiaTrasladoResponse {
  message: string;
  dia_eliminado: {
    id: string;
    fecha: string;
  };
  dias_restantes: number;
  proyectos_dias_traslado_count: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// HU-17: Días de inducción (fechas específicas)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Representa un día de inducción ya persistido en cronograma_dias.
 */
export interface DiaInduccionRegistrado {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'induccion';
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
}

/**
 * Resultado del bulk-insert de días de inducción.
 * Devuelve cuántos se insertaron, cuáles ya existían (duplicados omitidos),
 * la lista completa actualizada y el conteo sincronizado con proyectos.dias_induccion.
 */
export interface RegistrarDiasInduccionResponse {
  insertados: number;
  duplicados: string[];
  dias: DiaInduccionRegistrado[];
  proyectos_dias_induccion_count: number;
}

/**
 * Respuesta del GET de días de inducción de un proyecto.
 */
export interface ListaDiasInduccionResponse {
  proyecto_id: string;
  total: number;
  dias: DiaInduccionRegistrado[];
  proyectos_dias_induccion_count: number;
}

/**
 * Respuesta del DELETE de un día de inducción.
 */
export interface EliminarDiaInduccionResponse {
  message: string;
  dia_eliminado: {
    id: string;
    fecha: string;
  };
  dias_restantes: number;
  proyectos_dias_induccion_count: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// HU-18: Días de gabinete (fechas específicas)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Representa un día de gabinete ya persistido en cronograma_dias.
 * Corresponde al procesamiento post-campo: análisis de datos y
 * elaboración de informes técnicos.
 */
export interface DiaGabineteRegistrado {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'gabinete';
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
}

/**
 * Resultado del bulk-insert de días de gabinete.
 */
export interface RegistrarDiasGabineteResponse {
  insertados: number;
  duplicados: string[];
  dias: DiaGabineteRegistrado[];
  proyectos_dias_gabinete_count: number;
}

/**
 * Respuesta del GET de días de gabinete de un proyecto.
 */
export interface ListaDiasGabineteResponse {
  proyecto_id: string;
  total: number;
  dias: DiaGabineteRegistrado[];
  proyectos_dias_gabinete_count: number;
}

/**
 * Respuesta del DELETE de un día de gabinete.
 */
export interface EliminarDiaGabineteResponse {
  message: string;
  dia_eliminado: {
    id: string;
    fecha: string;
  };
  dias_restantes: number;
  proyectos_dias_gabinete_count: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// HU-19: Días de descanso por régimen laboral
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Representa un régimen laboral (HU-19).
 * Define el ciclo de trabajo/descanso de los trabajadores
 * (ej. 14x7 = 14 días de trabajo + 7 días de descanso).
 */
export interface RegimenLaboral {
  id: string;
  codigo: string;             // ej. "14x7", "21x7", "manual"
  nombre: string;             // ej. "Régimen 14x7"
  dias_trabajo: number;
  dias_descanso: number;
  descripcion: string | null;
  activo: boolean;
}

/**
 * Representa un día de descanso ya persistido en cronograma_dias.
 * Los descansos se asocian opcionalmente a un régimen laboral.
 */
export interface DiaDescansoRegistrado {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'descanso';
  notas: string | null;
  registrado_por: string | null;
  regimen_id: string | null;
  regimen: {
    id: string;
    codigo: string;
    nombre: string;
    dias_trabajo: number;
    dias_descanso: number;
  } | null;
  created_at: string;
}

/**
 * Resultado del bulk-insert de días de descanso.
 */
export interface RegistrarDiasDescansoResponse {
  insertados: number;
  duplicados: string[];
  dias: DiaDescansoRegistrado[];
  proyectos_dias_descanso_count: number;
}

/**
 * Respuesta del GET de días de descanso de un proyecto.
 */
export interface ListaDiasDescansoResponse {
  proyecto_id: string;
  total: number;
  dias: DiaDescansoRegistrado[];
  proyectos_dias_descanso_count: number;
}

/**
 * Respuesta del DELETE de un día de descanso.
 */
export interface EliminarDiaDescansoResponse {
  message: string;
  dia_eliminado: {
    id: string;
    fecha: string;
  };
  dias_restantes: number;
  proyectos_dias_descanso_count: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// HU-20: Vista general del cronograma (consolidado)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Día individual (genérico) con info de régimen opcional.
 * Se usa tanto para días de descanso, campo, traslado, inducción y gabinete
 * cuando se consolidan para la vista Gantt.
 */
export interface DiaConsolidado {
  id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'traslado' | 'induccion' | 'campo' | 'gabinete' | 'descanso';
  notas: string | null;
  regimen?: {
    id: string;
    codigo: string;
    nombre: string;
  } | null;
}

/**
 * Bloque consolidado (mismo formato que BloqueProyectado).
 */
export interface BloqueConsolidado {
  id: string;
  tipo_bloque: 'traslado' | 'induccion' | 'campo' | 'gabinete';
  fecha_inicio: string;
  fecha_fin: string;
  duracion_dias: number;
}

/**
 * Resumen de tipos de días (HU-20: counts por categoría para tooltips).
 */
export interface ResumenDiasProyecto {
  campo: number;
  traslado: number;
  induccion: number;
  gabinete: number;
  descanso: number;
}

/**
 * Proyecto consolidado para vista general.
 */
export interface ProyectoConsolidado {
  id: string;
  codigo: string | null;
  nombre: string;
  estado: string;
  fecha_inicio: string;
  fecha_fin: string;
  sede: { id: string; nombre: string } | null;
  cliente: { id: string; razon_social: string } | null;
  bloques: BloqueConsolidado[];
  dias: DiaConsolidado[];
  resumen_dias: ResumenDiasProyecto;
}

/**
 * Respuesta de getConsolidadoByProyecto.
 */
export interface ConsolidadoProyectoResponse {
  proyecto: ProyectoConsolidado;
  fecha_consulta: string;
}

/**
 * Item de solapamiento detectado entre dos proyectos.
 */
export interface SolapamientoItem {
  proyecto_a_id: string;
  proyecto_a_nombre: string;
  proyecto_b_id: string;
  proyecto_b_nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
  dias_solapados: number;
  proyectos_involucrados: string[];
}

/**
 * Respuesta de getConsolidadoProyectosActivos (HU-20).
 */
export interface VistaGeneralResponse {
  rango: { fecha_min: string; fecha_max: string };
  total_proyectos: number;
  proyectos: ProyectoConsolidado[];
  solapamientos: SolapamientoItem[];
  generado_en: string;
}