import { apiFetch } from '@/lib/api';
import type {
  AgenteMonitoreo,
  MetasProyectoResponse,
  ProyectoListItem,
  RegistrarMetasPayload,
  RegistrarMetasResponse,
} from './types';

/**
 * HU-48 vive en Nest bajo @Controller('api/proyectos').
 * Con proxy Next (/api → :3001), la ruta pública es /api/api/proyectos/...
 */
function pathMetasHu48(suffix: string): string {
  return `/api/proyectos${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
}

export const metasMonitoreoService = {
  /** Misma lista que Cronograma: GET /proyectos */
  listarProyectos: async (): Promise<ProyectoListItem[]> => {
    const data = await apiFetch<ProyectoListItem[]>('/proyectos');
    return Array.isArray(data) ? data : [];
  },

  listarAgentes: async (): Promise<AgenteMonitoreo[]> => {
    const data = await apiFetch<AgenteMonitoreo[]>(
      pathMetasHu48('/agentes/monitoreo'),
    );
    return Array.isArray(data) ? data : [];
  },

  listarMetas: async (proyectoId: string): Promise<MetasProyectoResponse> => {
    return apiFetch<MetasProyectoResponse>(pathMetasHu48(`/${proyectoId}/metas`));
  },

  registrarMetas: async (
    proyectoId: string,
    payload: RegistrarMetasPayload,
  ): Promise<RegistrarMetasResponse> => {
    return apiFetch<RegistrarMetasResponse>(pathMetasHu48(`/${proyectoId}/metas`), {
      method: 'POST',
      body: payload,
    });
  },
};
