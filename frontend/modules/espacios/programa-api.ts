// frontend/modules/espacios/programa-api.ts
// Datos generales reales (BD) para los "programas" (San Martín, Cerro Verde, etc.).
// Independiente del mock de `Espacio`: solo cubre código, nombre, responsable y ubicación.
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface ProgramaResponsable {
  nombres: string;
  apellidos: string;
  email: string;
}

export interface Programa {
  id: string;
  nombre: string;
  codigo: string;
  ubicacion: string | null;
  responsable: ProgramaResponsable | null;
  esDemo: boolean;
  plantillaCodigo: string | null;
}

export interface DemoCreado extends Programa {
  copiado: { agentes: number; tiposEquipo: number; catalogoOpciones: number };
}

/**
 * Id de espacio (`Espacio.id`) → código de programa en la BD. Desde la Fase 3
 * son el mismo valor; el registro queda para no pedir dos veces lo ya visto
 * (`fetchEspacios` lo llena con `registrarProgramaDeEspacio`).
 */
export const ESPACIO_A_PROGRAMA_CODIGO: Record<string, string> = {};

export function registrarProgramaDeEspacio(espacioId: string, codigo: string): void {
  ESPACIO_A_PROGRAMA_CODIGO[espacioId] = codigo;
}

/**
 * Id del espacio: su código de programa, el mismo segmento de
 * /espacios/[codigo] (Fase 3). Los alias de antes (san-martin, cerro-verde,
 * demo-…) solo sobreviven como redirecciones del proxy (lib/rutas-espacio).
 */
export function espacioIdParaPrograma(codigo: string, _esDemo?: boolean): string {
  return codigo;
}

/** Todos los programas activos: SM, CV y los entornos demo. */
export async function fetchProgramas(): Promise<Programa[]> {
  try {
    const res = await fetch(`${API}/programas`, { credentials: 'include' });
    if (!res.ok) return [];
    return (await res.json()) as Programa[];
  } catch {
    return [];
  }
}

async function mensajeError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(' — ');
    if (typeof body.message === 'string') return body.message;
  } catch {
    /* sin cuerpo JSON */
  }
  return fallback;
}

/** Crea un entorno demo aislado que replica la estructura de `plantilla` (SM | CV). */
export async function crearProgramaDemo(input: {
  nombre: string;
  codigo: string;
  plantilla: string;
}): Promise<DemoCreado> {
  const res = await fetch(`${API}/programas/demo`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo crear el entorno demo'));
  return (await res.json()) as DemoCreado;
}

/**
 * Elimina un entorno demo con toda su isla de datos. El backend rechaza con
 * 403 cualquier programa permanente (SM, CV).
 */
export async function eliminarProgramaDemo(codigo: string): Promise<void> {
  const res = await fetch(`${API}/programas/${encodeURIComponent(codigo)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo eliminar el entorno demo'));
}

export async function fetchPrograma(codigo: string): Promise<Programa | null> {
  try {
    // `credentials` explícito: estos endpoints ya exigen sesión, y el default
    // ('same-origin') solo manda la cookie mientras API sea la ruta relativa
    // '/api'. Si algún día se apunta a un origen absoluto, sin esto daría 401.
    const res = await fetch(`${API}/programas/${encodeURIComponent(codigo)}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    return (await res.json()) as Programa;
  } catch {
    return null;
  }
}

export async function actualizarPrograma(
  codigo: string,
  cambios: Partial<Pick<Programa, 'nombre'>>,
): Promise<Programa | null> {
  try {
    const res = await fetch(`${API}/programas/${encodeURIComponent(codigo)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) return null;
    return (await res.json()) as Programa;
  } catch {
    return null;
  }
}
