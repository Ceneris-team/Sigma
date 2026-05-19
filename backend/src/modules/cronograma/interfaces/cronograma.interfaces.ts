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