import { apiFetch } from '@/lib/api';
import type { DisponibilidadPersonal, PersonalItem, SedeMinera } from './types';

export async function fetchPersonalList(
  token: string | null,
  filtros: { disponibilidad?: DisponibilidadPersonal; sedeId?: string } = {},
): Promise<PersonalItem[]> {
  const params = new URLSearchParams();

  if (filtros.disponibilidad) {
    params.set('disponibilidad', filtros.disponibilidad);
  }
  if (filtros.sedeId) {
    params.set('sedeId', filtros.sedeId);
  }

  const query = params.toString();
  const path = query ? `/trabajadores?${query}` : '/trabajadores';
  return apiFetch<PersonalItem[]>(path, {
    method: 'GET',
    token: token ?? undefined,
  });
}

export async function fetchSedes(token: string | null): Promise<SedeMinera[]> {
  return apiFetch<SedeMinera[]>('/sedes-mineras', {
    method: 'GET',
    token: token ?? undefined,
  });
}
