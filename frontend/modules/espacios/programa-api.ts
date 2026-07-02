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
}

/** Códigos de espacio (id de `Espacio`) que ya tienen un programa real en la BD. */
export const ESPACIO_A_PROGRAMA_CODIGO: Record<string, string> = {
  'san-martin': 'SM',
  'cerro-verde': 'CV',
};

export async function fetchPrograma(codigo: string): Promise<Programa | null> {
  try {
    const res = await fetch(`${API}/programas/${encodeURIComponent(codigo)}`);
    if (!res.ok) return null;
    return (await res.json()) as Programa;
  } catch {
    return null;
  }
}

export async function actualizarPrograma(
  codigo: string,
  cambios: Partial<Pick<Programa, 'nombre' | 'codigo'>>,
): Promise<Programa | null> {
  try {
    const res = await fetch(`${API}/programas/${encodeURIComponent(codigo)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) return null;
    return (await res.json()) as Programa;
  } catch {
    return null;
  }
}
