import { apiFetch } from '@/lib/api';
import type { DisponibilidadPeriodoResponse } from './disponibilidad.types';
import type {
  DisponibilidadPersonal,
  PersonalItem,
  PersonalResumen,
  SedeMinera,
  PersonalAsignadoItem,
  PersonalElegibilidadItem,
  PersonalDetalle,
  JornadaCampo,
  SaldoDescanso,
  AdvertenciaAsignacion,
  CreateJornadaCampoPayload,
  CreateAjusteDescansoPayload,
  CrearPersonalPayload,
  UsuarioPanelItem,
  ProyectoAsignable,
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

/**
 * Cuentas con rol monitorista creadas en el panel del espacio, para el apartado
 * "Monitoristas". Se pide aparte del listado de planilla porque la fuente es
 * `usuarios`: una cuenta sin ficha enlazada no existe en `personal` y aun así
 * debe aparecer. El filtro por rol lo aplica el backend.
 *
 * `programa` (SM, CV…) acota al espacio, igual que el panel de Usuarios
 * permitidos: sin él se colaban aquí cuentas de otros programas.
 */
export async function fetchUsuariosPanel(programa?: string): Promise<UsuarioPanelItem[]> {
  const query = programa ? `?programa=${encodeURIComponent(programa)}` : '';
  return apiFetch<UsuarioPanelItem[]>(`/personal/usuarios-panel${query}`);
}

/** Proyectos abiertos para el selector de "Proyecto asignado" en Monitoristas. */
export async function fetchProyectosAsignables(): Promise<ProyectoAsignable[]> {
  return apiFetch<ProyectoAsignable[]>('/personal/proyectos-asignables');
}

/** `proyectoId` en null deja al monitorista sin proyecto. */
export async function asignarProyectoMonitorista(
  usuarioId: string,
  proyectoId: string | null,
): Promise<void> {
  await apiFetch(`/personal/usuarios-panel/${usuarioId}/proyecto`, {
    method: 'PUT',
    body: { proyectoId },
  });
}

/**
 * Alta individual de un trabajador, alternativa a la importación por Excel.
 * `reactivado` indica que el DNI ya existía dado de baja y se reactivó, en vez
 * de haberse creado uno nuevo.
 */
export async function crearPersonal(payload: CrearPersonalPayload): Promise<{
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  reactivado: boolean;
}> {
  return apiFetch('/personal', { method: 'POST', body: payload });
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

export async function fetchPersonalByDni(dni: string): Promise<PersonalItem> {
  const encoded = encodeURIComponent(dni.trim());
  return apiFetch<PersonalItem>(`/personal/dni/${encoded}`);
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

/** Descarga Excel de personal activo (hoja «Activos»). */
export async function descargarPersonalActivosExcel(): Promise<Blob> {
  const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  const res = await fetch(`${API_URL}/personal/export`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || 'Error al exportar personal');
  }
  return res.blob();
}

export interface ImportarPersonalResult {
  total: number;
  creados: number;
  actualizados: number;
  omitidos: number;
}

/** Sube Excel de personal (hoja «Activos») y sincroniza trabajadores por DNI. */
export async function importarPersonalDesdeExcel(archivo: File): Promise<ImportarPersonalResult> {
  const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  const form = new FormData();
  form.append('archivo', archivo);
  const res = await fetch(`${API_URL}/personal/import`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = (data as { message?: string | string[] }).message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : (msg ?? 'Error al importar personal'));
  }
  return res.json();
}
