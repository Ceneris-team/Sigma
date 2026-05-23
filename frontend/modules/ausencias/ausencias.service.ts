import { apiFetch, ApiError } from '@/lib/api';
import type {
  AusenciaItem,
  ControlAusenciasHu10,
  CrearAusenciaUrgenteResponse,
  PreviewAusenciaUrgenteResponse,
  HistorialFaltasHu10Response,
  RegistroAusenciaHu10Item,
  SaldoVacacionesResponse,
  TipoAusenciaPlanificada,
  TipoAusenciaRegistro,
} from './ausencias.types';

function toError(err: unknown): Error {
  if (err instanceof ApiError) return new Error(err.message);
  if (err instanceof Error) return err;
  return new Error('Error de conexión con el servidor');
}

export const ausenciasService = {
  crear: async (data: {
    personalId: string;
    tipo: TipoAusenciaPlanificada;
    fechaInicio: string;
    fechaFin: string;
    motivo?: string;
  }): Promise<{ id: string; mensaje: string }> => {
    try {
      return await apiFetch('/ausencias', { method: 'POST', body: data });
    } catch (e) {
      throw toError(e);
    }
  },

  previewUrgente: async (data: {
    personalId: string;
    fechaInicio: string;
    fechaFin: string;
  }): Promise<PreviewAusenciaUrgenteResponse> => {
    try {
      return await apiFetch('/ausencias/urgente/preview', { method: 'POST', body: data });
    } catch (e) {
      throw toError(e);
    }
  },

  crearUrgente: async (data: {
    personalId: string;
    tipo: TipoAusenciaRegistro;
    fechaInicio: string;
    fechaFin: string;
    motivo?: string;
  }): Promise<CrearAusenciaUrgenteResponse> => {
    try {
      return await apiFetch('/ausencias/urgente', { method: 'POST', body: data });
    } catch (e) {
      throw toError(e);
    }
  },

  adjuntarRespaldo: async (
    ausenciaId: string,
    archivo: File,
  ): Promise<{ url: string; nombre: string }> => {
    try {
      const form = new FormData();
      form.append('archivo', archivo);
      return await apiFetch(`/ausencias/${ausenciaId}/respaldo`, {
        method: 'PATCH',
        body: form,
        isFormData: true,
      });
    } catch (e) {
      throw toError(e);
    }
  },

  getSaldoVacaciones: async (personalId: string): Promise<SaldoVacacionesResponse> => {
    try {
      return await apiFetch(`/ausencias/personal/${personalId}/saldo-vacaciones`);
    } catch (e) {
      throw toError(e);
    }
  },

  getAusenciasPorPersonal: async (personalId: string): Promise<AusenciaItem[]> => {
    try {
      return await apiFetch(`/ausencias/personal/${personalId}`);
    } catch (e) {
      throw toError(e);
    }
  },

  // HU-10 — panel de control (contadores)
  getControlPanelHu10: async (): Promise<ControlAusenciasHu10> => {
    try {
      return await apiFetch('/ausencias/control-panel');
    } catch (e) {
      throw toError(e);
    }
  },

  // HU-10 — tabla registro reciente
  getRegistroRecienteHu10: async (): Promise<RegistroAusenciaHu10Item[]> => {
    try {
      return await apiFetch('/ausencias/registro-reciente');
    } catch (e) {
      throw toError(e);
    }
  },

  getHistorialFaltasHu10: async (
    personalId: string,
  ): Promise<HistorialFaltasHu10Response> => {
    try {
      return await apiFetch(`/ausencias/personal/${personalId}/historial-faltas`);
    } catch (e) {
      throw toError(e);
    }
  },
};
