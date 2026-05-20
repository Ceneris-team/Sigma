import { apiFetch } from '@/lib/api';
import type { DisponibilidadPersonal, PersonalItem, PersonalResumen, SedeMinera, PersonalAsignadoItem, PersonalElegibilidadItem, PersonalDetalle } from './types';

export async function fetchPersonalList(
  token: string | null,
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
  return apiFetch<PersonalItem[]>(path, {
    method: 'GET',
    token: token ?? undefined,
  });
}

export async function fetchResumen(token: string | null): Promise<PersonalResumen> {
  return apiFetch<PersonalResumen>('/personal/resumen', {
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

export async function fetchPersonalElegible(
  proyectoId: string,
  token: string | null,
): Promise<PersonalElegibilidadItem[]> {
  const res = await apiFetch<{ data: PersonalElegibilidadItem[] }>(
    `/proyectos/${proyectoId}/personal/disponible`,
    { method: 'GET', token: token ?? undefined },
  );
  return res.data;
}

export async function fetchPersonalAsignado(
  proyectoId: string,
  token: string | null,
): Promise<PersonalAsignadoItem[]> {
  const res = await apiFetch<{ data: PersonalAsignadoItem[] }>(
    `/proyectos/${proyectoId}/personal`,
    { method: 'GET', token: token ?? undefined },
  );
  return res.data;
}

export async function fetchPersonalDetalle(
  id: string,
  token: string | null,
): Promise<PersonalDetalle> {
  return apiFetch<PersonalDetalle>(`/personal/${id}`, {
    method: 'GET',
    token: token ?? undefined,
  });
}

export async function asignarPersonalAProyecto(
  proyectoId: string,
  personalIds: string[],
  token: string | null,
): Promise<{ asignados: number; advertencias: string[] }> {
  return apiFetch<{ asignados: number; advertencias: string[] }>(
    `/proyectos/${proyectoId}/personal`,
    {
      method: 'POST',
      token: token ?? undefined,
      body: { personalIds },
    },
  );
}
