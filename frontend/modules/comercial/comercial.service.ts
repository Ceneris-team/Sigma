import { apiFetch } from '@/lib/api';
import type {
  AgenteMonitoreo,
  AlcanceServicio,
  GuardarAlcancePayload,
  ProyectoComercialItem,
} from './types';
import type {
  CapacidadOperativa,
  ConvertirOportunidadPayload,
  CrearOportunidadPayload,
  EstadoOportunidad,
  OportunidadComercial,
  PreconversionData,
} from './pipeline.types';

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

  listarPipeline(): Promise<OportunidadComercial[]> {
    return apiFetch<OportunidadComercial[]>('/comercial/pipeline');
  },

  crearOportunidad(payload: CrearOportunidadPayload): Promise<OportunidadComercial> {
    return apiFetch<OportunidadComercial>('/comercial/pipeline', {
      method: 'POST',
      body: payload,
    });
  },

  actualizarEstadoOportunidad(id: string, estado: EstadoOportunidad): Promise<OportunidadComercial> {
    return apiFetch<OportunidadComercial>(`/comercial/pipeline/${id}/estado`, {
      method: 'PATCH',
      body: { estado },
    });
  },

  convertirOportunidad(
    id: string,
    payload: ConvertirOportunidadPayload,
  ): Promise<{ oportunidad: OportunidadComercial; proyecto: { id: string; codigo: string | null; nombre: string } }> {
    return apiFetch(`/comercial/pipeline/${id}/convertir`, {
      method: 'POST',
      body: payload,
    });
  },

  consultarCapacidadOperativa(
    fecha: string,
    opts?: { tipoServicio?: string; puntosEstimados?: number },
  ): Promise<CapacidadOperativa> {
    const params = new URLSearchParams({ fecha });
    if (opts?.tipoServicio) params.set('tipoServicio', opts.tipoServicio);
    if (opts?.puntosEstimados) params.set('puntosEstimados', String(opts.puntosEstimados));
    return apiFetch<CapacidadOperativa>(`/comercial/capacidad-operativa?${params.toString()}`);
  },

  obtenerOportunidad(id: string): Promise<{ oportunidad: OportunidadComercial; capacidad: CapacidadOperativa }> {
    return apiFetch(`/comercial/pipeline/${id}`);
  },

  obtenerPreconversion(id: string): Promise<PreconversionData> {
    return apiFetch(`/comercial/pipeline/${id}/preconversion`);
  },
};
