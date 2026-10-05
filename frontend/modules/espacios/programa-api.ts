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
 * Códigos de espacio (id de `Espacio`) → código de programa real en la BD.
 * SM y CV van cableados; los demos se añaden al vuelo cuando `fetchEspacios`
 * los trae de `GET /programas` (ver `registrarProgramaDeEspacio`).
 */
export const ESPACIO_A_PROGRAMA_CODIGO: Record<string, string> = {
  'san-martin': 'SM',
  'cerro-verde': 'CV',
};

export function registrarProgramaDeEspacio(espacioId: string, codigo: string): void {
  ESPACIO_A_PROGRAMA_CODIGO[espacioId] = codigo;
}

/**
 * Id del espacio (segmento /espacios/[id]). SM y CV conservan sus alias
 * históricos; los demos, el slug que ya tenían ('demo-…'); un programa real
 * nuevo, su código en minúsculas. La URL por código llega en la Fase 3.
 */
export function espacioIdParaPrograma(codigo: string, esDemo: boolean): string {
  const cableado = Object.entries(ESPACIO_A_PROGRAMA_CODIGO).find(([, c]) => c === codigo);
  if (cableado) return cableado[0];
  const slug = codigo.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (!esDemo) return slug;
  return slug.startsWith('demo-') ? slug : `demo-${slug}`;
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
