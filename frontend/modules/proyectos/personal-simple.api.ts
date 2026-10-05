// frontend/modules/proyectos/personal-simple.api.ts
// Personal simplificado del programa del espacio: DNI, nombre, puesto, área y
// su proyecto asignado (sin las validaciones de EMO/ausencias de HU-14).

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface PersonalSimple {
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

export interface CrearPersonalSimpleInput {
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

export async function listarPersonalSimple(): Promise<PersonalSimple[]> {
  const res = await fetch(`${API}/personal/simple`, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function crearPersonalSimple(
  data: CrearPersonalSimpleInput,
): Promise<PersonalSimple> {
  const res = await fetch(`${API}/personal/simple`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function asignarPersonalSimple(
  personalId: string,
  proyectoId: string,
): Promise<PersonalSimple> {
  const res = await fetch(`${API}/personal/simple/${personalId}/asignar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ proyectoId }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function desasignarPersonalSimple(
  personalId: string,
  proyectoId: string,
): Promise<void> {
  const res = await fetch(`${API}/personal/simple/${personalId}/asignar/${proyectoId}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function eliminarPersonalSimple(personalId: string): Promise<void> {
  const res = await fetch(`${API}/personal/simple/${personalId}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
}
