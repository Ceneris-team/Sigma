import { apiFetch, ApiError } from '@/lib/api';
import type {
  AusenciaItem,
  SaldoVacacionesResponse,
} from './ausencias.types';

function toError(err: unknown): Error {
  if (err instanceof ApiError) return new Error(err.message);
  if (err instanceof Error) return err;
  return new Error('Error de conexión con el servidor');
}

export const ausenciasService = {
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
};
