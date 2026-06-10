import { apiFetch } from '@/lib/api';
import type {
  AgenteMonitoreo,
  AlcanceServicio,
  GuardarAlcancePayload,
  ProyectoComercialItem,
} from './types';

export interface ProyectoDetalle {
  id: string;
  codigo: string | null;
  nombre: string;
  tipoServicio: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  cliente: { id: string; razonSocial: string };
  sede: { id: string; nombre: string };
}

export const comercialService = {
  listarProyectos(): Promise<ProyectoComercialItem[]> {
    return apiFetch<ProyectoComercialItem[]>('/proyectos');
  },

  obtenerProyecto(id: string): Promise<ProyectoDetalle> {
    return apiFetch<ProyectoDetalle>(`/proyectos/${id}`);
  },

  listarAgentes(): Promise<AgenteMonitoreo[]> {
    return apiFetch<AgenteMonitoreo[]>('/api/proyectos/agentes/monitoreo');
  },

  obtenerAlcance(proyectoId: string): Promise<AlcanceServicio> {
    return apiFetch<AlcanceServicio>(`/proyectos/${proyectoId}/alcance`);
  },

  guardarAlcance(proyectoId: string, payload: GuardarAlcancePayload): Promise<AlcanceServicio> {
    return apiFetch<AlcanceServicio>(`/proyectos/${proyectoId}/alcance`, {
      method: 'PATCH',
      body: payload,
    });
  },
};
