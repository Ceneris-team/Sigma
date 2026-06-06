export interface ProyectoListItem {
  id: string;
  codigo: string | null;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
}

export interface AgenteMonitoreo {
  id: string;
  nombre: string;
  descripcion: string | null;
  metaPuntosPorDia: string;
  tipoReferencia: 'puesto' | 'area' | 'fuente';
}

export interface MetaMonitoreo {
  id: string;
  proyectoId: string;
  agenteId: string;
  agenteNombre: string;
  puntosRequeridos: number;
  puntosAsignados: number;
  metaPuntosPorDia: string | null;
  diasCampoEstimados: string | null;
}

export interface ResumenMetasMonitoreo {
  puntosTotalesProyecto: number | null;
  puntosAsignados: number;
  puntosPendientes: number | null;
  agentesConMeta: number;
  excedeTotal: boolean;
}

export interface MetasProyectoResponse {
  data: MetaMonitoreo[];
  resumen: ResumenMetasMonitoreo;
}

export interface MetaAgenteInput {
  agenteId: string;
  puntosRequeridos: number;
  metaPuntosPorDia?: number;
  diasCampoEstimados?: number;
}

export interface RegistrarMetasPayload {
  puntosTotalesProyecto: number;
  metas: MetaAgenteInput[];
}

export interface RegistrarMetasResponse extends MetasProyectoResponse {
  message: string;
}
