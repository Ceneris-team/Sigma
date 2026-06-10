import { apiFetch, ApiError } from '@/lib/api';
import type { CrearHorasExtraPayload, HorasExtraSolicitud } from './horas-extra.types';

function toError(err: unknown): Error {
  if (err instanceof ApiError) return new Error(err.message);
  if (err instanceof Error) return err;
  return new Error('Error de conexión con el servidor');
}

function qs(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  const q = sp.toString();
  return q ? `?${q}` : '';
}

export const horasExtraService = {
  listar: async (filtros?: {
    proyectoId?: string;
    personalId?: string;
    estado?: string;
  }): Promise<HorasExtraSolicitud[]> => {
    try {
      return await apiFetch(`/horas-extra${qs(filtros ?? {})}`);
    } catch (e) {
      throw toError(e);
    }
  },

  obtener: async (id: string): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch(`/horas-extra/${id}`);
    } catch (e) {
      throw toError(e);
    }
  },

  crear: async (data: CrearHorasExtraPayload): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch('/horas-extra', { method: 'POST', body: data });
    } catch (e) {
      throw toError(e);
    }
  },

  aprobarJefe: async (id: string, comentario?: string): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch(`/horas-extra/${id}/aprobar-jefe`, {
        method: 'POST',
        body: { comentario },
      });
    } catch (e) {
      throw toError(e);
    }
  },

  aprobarGerencia: async (id: string, comentario?: string): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch(`/horas-extra/${id}/aprobar-gerencia`, {
        method: 'POST',
        body: { comentario },
      });
    } catch (e) {
      throw toError(e);
    }
  },

  rechazar: async (id: string, motivo: string): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch(`/horas-extra/${id}/rechazar`, {
        method: 'POST',
        body: { motivo },
      });
    } catch (e) {
      throw toError(e);
    }
  },

  cancelar: async (id: string): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch(`/horas-extra/${id}/cancelar`, { method: 'POST' });
    } catch (e) {
      throw toError(e);
    }
  },

  marcarEjecutada: async (id: string): Promise<HorasExtraSolicitud> => {
    try {
      return await apiFetch(`/horas-extra/${id}/marcar-ejecutada`, { method: 'POST' });
    } catch (e) {
      throw toError(e);
    }
  },
};

export const UMBRAL_COSTO_GERENCIA = 500;
