import { apiFetch } from '@/lib/api';
import type { HabilitacionesPorPersonal } from './habilitaciones.types';
import type { PersonalItem } from './types';
import { fetchPersonalList } from './api';

export async function fetchTrabajadoresActivos(): Promise<PersonalItem[]> {
  return fetchPersonalList();
}

export async function fetchHabilitacionesPorPersonal(
  personalId: string,
  sedeMineraId?: string,
): Promise<HabilitacionesPorPersonal> {
  const params = new URLSearchParams();
  if (sedeMineraId) params.set('sedeMineraId', sedeMineraId);
  const q = params.toString();
  const path = q
    ? `/personal/${personalId}/habilitaciones?${q}`
    : `/personal/${personalId}/habilitaciones`;
  return apiFetch<HabilitacionesPorPersonal>(path);
}

export async function cargarHabilitacion(
  personalId: string,
  form: FormData,
): Promise<unknown> {
  return apiFetch(`/personal/${personalId}/habilitaciones`, {
    method: 'POST',
    body: form,
    isFormData: true,
  });
}

export async function renovarHabilitacion(
  personalId: string,
  habilitacionId: string,
  form: FormData,
): Promise<unknown> {
  return apiFetch(`/personal/${personalId}/habilitaciones/${habilitacionId}`, {
    method: 'PUT',
    body: form,
    isFormData: true,
  });
}
