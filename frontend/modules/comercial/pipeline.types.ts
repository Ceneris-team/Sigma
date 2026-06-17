export type EstadoOportunidad = 'en_cotizacion' | 'aprobado' | 'rechazado';

export interface OportunidadComercial {
  id: string;
  codigoCotizacion: string | null;
  nombreCliente: string;
  clienteId: string | null;
  sedeMineraId: string | null;
  tipoServicio: string;
  alcancePreliminar: string | null;
  puntosEstimados: number | null;
  fechaEjecucionEstimada: string;
  estado: EstadoOportunidad;
  proyectoId: string | null;
  convertidoEn: string | null;
  createdAt: string;
  updatedAt: string;
  clienteRazonSocial?: string | null;
  sedeNombre?: string | null;
}

export interface PreconversionData {
  id: string;
  codigoCotizacion: string | null;
  nombreCliente: string;
  clienteId: string | null;
  sedeMineraId: string | null;
  tipoServicio: string;
  alcancePreliminar: string | null;
  puntosEstimados: number | null;
  fechaEjecucionEstimada: string;
  estado: EstadoOportunidad;
  proyectoId: string | null;
  convertidoEn: string | null;
  createdAt: string;
  clienteRazonSocial: string | null;
  sedeNombre: string | null;
  proyectoCodigo: string | null;
}

export interface CapacidadOperativa {
  fecha: string;
  tipoServicio: string | null;
  monitoristas: { total: number; libres: number; ocupados: number };
  dosimetros: { total: number; libres: number; ocupados: number };
  recursoServicio: {
    etiqueta: string;
    total: number;
    libres: number;
    ocupados: number;
  } | null;
  puntosEstimados: number | null;
  observacionPuntos: string | null;
  porcentajeLibre: number;
  mensaje: string;
}

export interface CrearOportunidadPayload {
  nombreCliente: string;
  clienteId?: string;
  tipoServicio: string;
  alcancePreliminar?: string;
  puntosEstimados?: number;
  fechaEjecucionEstimada: string;
  estado?: EstadoOportunidad;
}

export interface ConvertirOportunidadPayload {
  clienteId: string;
  sedeMineraId: string;
  fechaFin: string;
  nombreProyecto?: string;
}

export const TIPOS_SERVICIO_PIPELINE = [
  'Higiene Ocupacional',
  'Ergonomía',
  'Vibración',
  'Dosimetría',
  'Sonometría',
  'Iluminación',
  'Gases',
  'Estrés Térmico',
  'Radiación UV',
] as const;

export const ESTADO_OPORTUNIDAD_LABEL: Record<EstadoOportunidad, string> = {
  en_cotizacion: 'COTIZANDO',
  aprobado: 'APROBADO',
  rechazado: 'RECHAZADO',
};

export const ESTADO_OPORTUNIDAD_COLOR: Record<EstadoOportunidad, string> = {
  en_cotizacion: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  aprobado: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  rechazado: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

export const MENSAJE_SIN_COTIZACION = 'No hay proyectos en proceso de cotización';

export type FiltroEstadoPipeline = 'en_cotizacion' | 'aprobado' | 'rechazado' | 'todos';

export const FILTRO_ESTADO_PIPELINE: { id: FiltroEstadoPipeline; label: string }[] = [
  { id: 'en_cotizacion', label: 'En cotización' },
  { id: 'aprobado', label: 'Aprobado' },
  { id: 'rechazado', label: 'Rechazado' },
  { id: 'todos', label: 'Todos' },
];

export const MENSAJE_SIN_RESULTADOS_FILTRO: Record<Exclude<FiltroEstadoPipeline, 'todos'>, string> = {
  en_cotizacion: MENSAJE_SIN_COTIZACION,
  aprobado: 'No hay oportunidades aprobadas',
  rechazado: 'No hay oportunidades rechazadas',
};
