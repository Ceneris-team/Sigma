const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface SedeMineraAdmin {
  id: string;
  nombre: string;
  ubicacion: string | null;
  headcount: number;
  diasTraslado: number;
  diasInduccion: number;
  activa: boolean;
}

export interface HistorialMesItem {
  anio_mes: string;
  headcount: number;
  dias_traslado: number;
  dias_induccion: number;
  updated_at: string;
}

async function parseError(res: Response): Promise<string> {
  try {
    const err = await res.json() as { message?: string | string[] };
    return Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

export async function fetchSedesCatalogo(): Promise<SedeMineraAdmin[]> {
  const res = await fetch(`${API}/sedes-mineras?todas=1`, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchSedePorId(id: string): Promise<SedeMineraAdmin> {
  const res = await fetch(`${API}/sedes-mineras/${id}`, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchHistorialMensualSede(sedeId: string): Promise<{
  sede_id: string;
  items: HistorialMesItem[];
}> {
  const res = await fetch(`${API}/sedes-mineras/${sedeId}/historial-mensual`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function sembrarCatalogoSedes() {
  const res = await fetch(`${API}/sedes-mineras/sembrar-catalogo`, {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function guardarConfigSedeMes(
  sedeId: string,
  payload: {
    anio_mes: string;
    headcount: number;
    dias_traslado: number;
    dias_induccion: number;
  },
) {
  const res = await fetch(`${API}/sedes-mineras/${sedeId}/config-mensual`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function importarExcelSede(sedeId: string, archivo: File, anioMes?: string) {
  const fd = new FormData();
  fd.append('archivo', archivo);
  const qs = anioMes ? `?anio_mes=${encodeURIComponent(anioMes)}` : '';
  const res = await fetch(`${API}/sedes-mineras/${sedeId}/importar-excel${qs}`, {
    method: 'POST',
    credentials: 'include',
    body: fd,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function urlPlantillaExcelSede(sedeId: string): string {
  return `${API}/sedes-mineras/${sedeId}/plantilla-excel`;
}

export interface ConfigSedeMes {
  anio_mes: string;
  headcount: number;
  dias_traslado: number;
  dias_induccion: number;
  fuente: 'mensual' | 'base';
  sede_nombre: string;
}

export async function fetchConfigSedeMes(sedeId: string, anioMes: string): Promise<ConfigSedeMes> {
  const qs = new URLSearchParams({ anio_mes: anioMes });
  const res = await fetch(`${API}/sedes-mineras/${sedeId}/config-mes?${qs}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export interface CrearSedeInput {
  nombre: string;
  ubicacion?: string;
  headcount?: number;
  dias_traslado?: number;
  dias_induccion?: number;
}

export interface ActualizarSedeInput {
  nombre?: string;
  ubicacion?: string;
  headcount?: number;
  dias_traslado?: number;
  dias_induccion?: number;
  activa?: boolean;
}

export async function crearSede(data: CrearSedeInput): Promise<SedeMineraAdmin> {
  const res = await fetch(`${API}/sedes-mineras`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function actualizarSede(id: string, data: ActualizarSedeInput): Promise<SedeMineraAdmin> {
  const res = await fetch(`${API}/sedes-mineras/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function eliminarSede(id: string): Promise<{ id: string; eliminado: boolean }> {
  const res = await fetch(`${API}/sedes-mineras/${id}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
