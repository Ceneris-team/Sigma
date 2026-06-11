/** Catálogo oficial de áreas del personal (RRHH). */
export const AREAS_PERSONAL = [
  'Administración',
  'Almacen',
  'Capital Humano',
  'Equipos',
  'Escuela',
  'Gerencia de Operaciones',
  'Ingenieria',
  'Operaciones',
  'OT',
  'Pervol',
  'Planeamiento',
  'Productividad',
  'SSOMA',
  'T.I',
] as const;

export type AreaPersonal = (typeof AREAS_PERSONAL)[number];

export const AREA_PERSONAL_DEFAULT: AreaPersonal = 'Operaciones';

export function esAreaPersonal(nombre: string): boolean {
  const n = nombre.trim().toLowerCase();
  return AREAS_PERSONAL.some((a) => a.toLowerCase() === n);
}

/** Normaliza al nombre canónico del catálogo; conserva texto libre si no coincide. */
export function normalizarAreaPersonal(nombre: string | null | undefined): string | null {
  const trimmed = String(nombre ?? '').trim();
  if (!trimmed) return null;
  const canon = AREAS_PERSONAL.find((a) => a.toLowerCase() === trimmed.toLowerCase());
  return canon ?? trimmed;
}

/** Área para fichas: usa la del personal o el valor por defecto del catálogo. */
export function resolverAreaPersonal(areaNombre: string | null | undefined): string {
  const normalizada = normalizarAreaPersonal(areaNombre);
  return normalizada ?? AREA_PERSONAL_DEFAULT;
}
