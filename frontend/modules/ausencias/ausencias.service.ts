import { apiFetch, ApiError } from '@/lib/api';
import type {
  AusenciaItem,
  AprobarRrhhPayload,
  BandejaAusenciaItem,
  ControlAusenciasHu10,
  CrearAusenciaUrgenteResponse,
  HistorialFaltasHu10Response,
  PreviewAusenciaUrgenteResponse,
  RegistroAusenciaHu10Item,
  SaldoVacacionesResponse,
  TipoAusenciaPlanificada,
  TipoAusenciaRegistro,
  ValidarLiderPayload,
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

  getAsignacionesPorPersonal: async (
    personalId: string,
  ): Promise<
    Array<{
      id: string;
      proyectoId: string;
      proyectoNombre: string;
      proyectoCodigo?: string | null;
      fechaInicio: string;
      fechaFin: string;
      estado: string;
    }>
  > => {
    try {
      return await apiFetch(`/ausencias/personal/${personalId}/asignaciones`);
    } catch (e) {
      throw toError(e);
    }
  },

  getBloquesCronogramaPorPersonal: async (
    personalId: string,
  ): Promise<
    Array<{
      tipo: 'traslado' | 'induccion';
      fechaInicio: string;
      fechaFin: string;
      proyectoId: string;
      proyectoNombre: string;
      proyectoCodigo?: string | null;
    }>
  > => {
    try {
      return await apiFetch(`/ausencias/personal/${personalId}/bloques-cronograma`);
    } catch (e) {
      throw toError(e);
    }
  },

  // HU-10
  getControlPanelHu10: async (): Promise<ControlAusenciasHu10> => {
    try {
      return await apiFetch('/ausencias/control-panel');
    } catch (e) {
      throw toError(e);
    }
  },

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

  // HU-46
  listarBandeja: async (): Promise<BandejaAusenciaItem[]> => {
    try {
      return await apiFetch('/ausencias/bandeja');
    } catch (e) {
      throw toError(e);
    }
  },

  contarPendientes: async (): Promise<number> => {
    try {
      const res = await apiFetch<{ count: number }>('/ausencias/bandeja/contador');
      return res.count ?? 0;
    } catch (e) {
      throw toError(e);
    }
  },

  validarLider: async (
    ausenciaId: string,
    payload: ValidarLiderPayload,
  ): Promise<{ id: string; mensaje: string }> => {
    try {
      return await apiFetch(`/ausencias/${ausenciaId}/validar-lider`, {
        method: 'PATCH',
        body: payload,
      });
    } catch (e) {
      throw toError(e);
    }
  },

  aprobarRrhh: async (
    ausenciaId: string,
    payload: AprobarRrhhPayload,
  ): Promise<{ id: string; mensaje: string }> => {
    try {
      return await apiFetch(`/ausencias/${ausenciaId}/aprobar-rrhh`, {
        method: 'PATCH',
        body: payload,
      });
    } catch (e) {
      throw toError(e);
    }
  },

  descargarReporteMensual: async (anio: number, mes: number): Promise<Blob> => {
    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
      const res = await fetch(`${API_URL}/ausencias/reporte-mensual?anio=${anio}&mes=${mes}`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Error al descargar reporte');
      return await res.blob();
    } catch (e) {
      throw toError(e);
    }
  },
};
