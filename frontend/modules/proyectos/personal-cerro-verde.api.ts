// frontend/modules/proyectos/personal-cerro-verde.api.ts
// Personal simplificado para Cerro Verde: DNI, nombre, puesto, área y su
// proyecto asignado (sin las validaciones de EMO/ausencias de San Martín).

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface PersonalCerroVerde {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  areaNombre: string | null;
  codSap: string | null;
  proyectoId: string | null;
  proyectoNombre: string | null;
}

export interface CrearPersonalCerroVerdeInput {
  dni: string;
  nombres: string;
  apellidos: string;
  cargo?: string;
  areaNombre?: string;
  codSap?: string;
  proyectoId?: string;
}

async function parseError(res: Response): Promise<string> {
  try {
    const err = (await res.json()) as { message?: string | string[] };
    return Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

export async function listarPersonalCerroVerde(): Promise<PersonalCerroVerde[]> {
  const res = await fetch(`${API}/personal/cerro-verde`, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function crearPersonalCerroVerde(
  data: CrearPersonalCerroVerdeInput,
): Promise<PersonalCerroVerde> {
  const res = await fetch(`${API}/personal/cerro-verde`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function asignarPersonalCerroVerde(
  personalId: string,
  proyectoId: string,
): Promise<PersonalCerroVerde> {
  const res = await fetch(`${API}/personal/cerro-verde/${personalId}/asignar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ proyectoId }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function desasignarPersonalCerroVerde(
  personalId: string,
  proyectoId: string,
): Promise<void> {
  const res = await fetch(`${API}/personal/cerro-verde/${personalId}/asignar/${proyectoId}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function eliminarPersonalCerroVerde(personalId: string): Promise<void> {
  const res = await fetch(`${API}/personal/cerro-verde/${personalId}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
}
