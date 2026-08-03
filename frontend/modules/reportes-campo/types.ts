export type EstadoAvanceMonitorista = 'en_progreso' | 'retrasado' | 'completado';

export interface ProyectoEnEjecucion {
  id: string;
  codigo: string | null;
  nombre: string;
  estado: string;
  fechaInicio: string;
  fechaFin: string;
  clienteRazonSocial: string;
  sedeNombre: string;
}

export interface MonitoristaAvanceItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string | null;
  rolEnProyecto: string | null;
  actividadesCompletadas: number;
  actividadesPlanificadas: number;
  fichasBorrador: number;
  fichasObservadas: number;
  fichasCompletas: number;
  porcentajeAvance: number;
  estado: EstadoAvanceMonitorista;
  requiereAtencion: boolean;
}

export interface AvanceMonitoristasResponse {
  proyecto: {
    id: string;
    codigo: string | null;
    nombre: string;
    estado: string;
    fechaInicio: string;
    fechaFin: string;
    puntosTotalesProyecto: number | null;
    clienteRazonSocial: string;
    sedeNombre: string;
  };
  avanceEsperadoProyecto: number;
  monitoristas: MonitoristaAvanceItem[];
  mensajeVacio: string | null;
}
