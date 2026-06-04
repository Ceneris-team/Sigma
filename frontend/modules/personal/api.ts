import { apiFetch } from '@/lib/api';
import type { DisponibilidadPeriodoResponse } from './disponibilidad.types';
import type {
  DisponibilidadPersonal,
  PersonalItem,
  PersonalResumen,
  PersonalAutocomplete,
  PersonalItemConProyecto,
  SedeMinera,
  PersonalAsignadoItem,
  PersonalElegibilidadItem,
  PersonalDetalle,
  JornadaCampo,
  SaldoDescanso,
  AdvertenciaAsignacion,
  CreateJornadaCampoPayload,
  CreateAjusteDescansoPayload,
} from './types';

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
  const lista = await apiFetch<PersonalItem[]>(path);
  const vistos = new Set<string>();
  return lista.filter((p) => {
    if (vistos.has(p.id)) return false;
    vistos.add(p.id);
    return true;
  });
}

export async function fetchResumen(): Promise<PersonalResumen> {
  return apiFetch<PersonalResumen>('/personal/resumen');
}

export async function fetchSedes(): Promise<SedeMinera[]> {
  return apiFetch<SedeMinera[]>('/sedes-mineras');
}

export async function fetchDisponibilidadPeriodo(params: {
  desde: string;
  hasta: string;
  sedeId?: string;
}): Promise<DisponibilidadPeriodoResponse> {
  const qs = new URLSearchParams({
    desde: params.desde,
    hasta: params.hasta,
  });
  if (params.sedeId) qs.set('sedeId', params.sedeId);
  return apiFetch<DisponibilidadPeriodoResponse>(`/personal/disponibilidad?${qs}`);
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

/** Busca trabajadores por query (nombre, apellido o DNI) — para autocompletar fichas */
export async function buscarPersonal(query: string): Promise<PersonalAutocomplete[]> {
  return apiFetch<PersonalAutocomplete[]>(`/personal/buscar?query=${encodeURIComponent(query)}`);
}

/** Busca un trabajador exacto por DNI — para autocompletar ficha al escribir el DNI */
export async function buscarPersonalPorDni(dni: string): Promise<PersonalAutocomplete | null> {
  return apiFetch<PersonalAutocomplete | null>(`/personal/buscar/${encodeURIComponent(dni)}`);
}

export async function asignarPersonalAProyecto(
  proyectoId: string,
  personalIds: string[],
): Promise<{ asignados: number; advertencias: AdvertenciaAsignacion[] }> {
  return apiFetch<{ asignados: number; advertencias: AdvertenciaAsignacion[] }>(
    `/proyectos/${proyectoId}/personal`,
    {
      method: 'POST',
      body: { personalIds },
    },
  );
}

export async function fetchJornadasPersonal(
  personalId: string,
  token: string | null,
): Promise<JornadaCampo[]> {
  const res = await apiFetch<{ data: JornadaCampo[] }>(`/personal/${personalId}/jornadas`, {
    method: 'GET',
    token: token ?? undefined,
  });
  return res.data;
}

export async function fetchSaldoDescanso(
  personalId: string,
  token: string | null,
): Promise<SaldoDescanso> {
  const res = await apiFetch<{ data: SaldoDescanso }>(`/personal/${personalId}/saldo-descanso`, {
    method: 'GET',
    token: token ?? undefined,
  });
  return res.data;
}

export async function registrarJornadaCampo(
  payload: CreateJornadaCampoPayload,
  token: string | null,
): Promise<{ data: JornadaCampo; message: string }> {
  return apiFetch('/jornadas-campo', {
    method: 'POST',
    token: token ?? undefined,
    body: payload,
  });
}

export async function registrarAjusteDescanso(
  payload: CreateAjusteDescansoPayload,
  token: string | null,
): Promise<{ message: string }> {
  return apiFetch('/ajustes-descanso', {
    method: 'POST',
    token: token ?? undefined,
    body: payload,
  });
}
