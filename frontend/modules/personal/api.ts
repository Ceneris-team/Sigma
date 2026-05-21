import { apiFetch } from '@/lib/api';
import type { DisponibilidadPersonal, PersonalItem, PersonalResumen, SedeMinera, PersonalAsignadoItem, PersonalElegibilidadItem, PersonalDetalle } from './types';

// Auth: la cookie HttpOnly viaja sola gracias a `credentials: 'include'` en apiFetch.

export async function fetchPersonalList(
  filtros: { disponibilidad?: DisponibilidadPersonal; sedeId?: string; soloInactivos?: boolean } = {},
): Promise<PersonalItem[]> {
  const params = new URLSearchParams();

  if (filtros.soloInactivos) {
    params.set('soloInactivos', 'true');
  } else {
    if (filtros.disponibilidad) params.set('disponibilidad', filtros.disponibilidad);
  }
  if (filtros.sedeId) params.set('sedeId', filtros.sedeId);

  const query = params.toString();
  const path = query ? `/trabajadores?${query}` : '/trabajadores';
  return apiFetch<PersonalItem[]>(path);
}

export async function fetchResumen(): Promise<PersonalResumen> {
  return apiFetch<PersonalResumen>('/personal/resumen');
}

export async function fetchSedes(): Promise<SedeMinera[]> {
  return apiFetch<SedeMinera[]>('/sedes-mineras');
}

export async function fetchPersonalElegible(
  proyectoId: string,
): Promise<PersonalElegibilidadItem[]> {
  const res = await apiFetch<{ data: PersonalElegibilidadItem[] }>(
    `/proyectos/${proyectoId}/personal/disponible`,
  );
  return res.data;
}

export async function fetchPersonalAsignado(
  proyectoId: string,
): Promise<PersonalAsignadoItem[]> {
  const res = await apiFetch<{ data: PersonalAsignadoItem[] }>(
    `/proyectos/${proyectoId}/personal`,
  );
  return res.data;
}

export async function fetchPersonalDetalle(
  id: string,
): Promise<PersonalDetalle> {
  return apiFetch<PersonalDetalle>(`/personal/${id}`);
}

export async function asignarPersonalAProyecto(
  proyectoId: string,
  personalIds: string[],
): Promise<{ asignados: number; advertencias: string[] }> {
  return apiFetch<{ asignados: number; advertencias: string[] }>(
    `/proyectos/${proyectoId}/personal`,
    {
      method: 'POST',
      body: { personalIds },
    },
  );
}
