import { apiFetch, ApiError } from '@/lib/api';
import type { AvanceMonitoristasResponse, ProyectoEnEjecucion } from './types';

function toError(err: unknown): Error {
  if (err instanceof ApiError) return new Error(err.message);
  if (err instanceof Error) return err;
  return new Error('Error de conexión con el servidor');
}

export const reportesCampoService = {
  listarProyectosEnEjecucion: async (): Promise<ProyectoEnEjecucion[]> => {
    try {
      return await apiFetch('/reportes-campo/proyectos');
    } catch (e) {
      throw toError(e);
    }
  },

  obtenerAvanceMonitoristas: async (proyectoId: string): Promise<AvanceMonitoristasResponse> => {
    try {
      return await apiFetch(`/reportes-campo/proyectos/${proyectoId}/avance-monitoristas`);
    } catch (e) {
      throw toError(e);
    }
  },
};
