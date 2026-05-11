/**
 * Tipos de bloque disponibles, alineados con el ENUM tipo_bloque_cronograma en PostgreSQL.
 */
export type TipoBloque = 'traslado' | 'induccion' | 'campo' | 'gabinete';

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