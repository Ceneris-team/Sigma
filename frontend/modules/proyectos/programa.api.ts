// frontend/modules/proyectos/programa.api.ts
// Módulo "Crear proyectos para comenzar a modelar": alta/edición simplificada
// de proyectos asociados a un programa (p. ej. Cerro Verde).

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface ProyectoPrograma {
  id: string;
  nombre: string;
  sedeMineraId: string;
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
}

export interface GuardarProyectoProgramaInput {
  nombre: string;
  // Nombre de sede escrito libremente; el backend la busca en el catálogo o la
  // crea si no existe.
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
}

async function parseError(res: Response): Promise<string> {
  try {
    const err = (await res.json()) as { message?: string | string[] };
    return Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

export async function listarProyectosPrograma(codigoPrograma: string): Promise<ProyectoPrograma[]> {
  const res = await fetch(`${API}/proyectos/programa/${codigoPrograma}`, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function crearProyectoPrograma(
  codigoPrograma: string,
  data: GuardarProyectoProgramaInput,
): Promise<ProyectoPrograma> {
  const res = await fetch(`${API}/proyectos/programa/${codigoPrograma}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function actualizarProyectoBasico(
  id: string,
  data: Partial<GuardarProyectoProgramaInput>,
): Promise<ProyectoPrograma> {
  const res = await fetch(`${API}/proyectos/${id}/basico`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function eliminarProyectoPrograma(id: string): Promise<{ message: string }> {
  const res = await fetch(`${API}/proyectos/${id}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export interface SedeMineraOption {
  id: string;
  nombre: string;
}

export async function listarSedesActivas(): Promise<SedeMineraOption[]> {
  const res = await fetch(`${API}/sedes-mineras`, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
