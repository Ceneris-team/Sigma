/** Catálogo oficial San Martín (9 sedes). */
export const SEDES_CATALOGO_ORDEN = [
  'ATOCONGO',
  'PUCARA',
  'TARMA',
  'TEMBLADERA',
  'CRDC',
  'SHOUGANG',
  'SEDE CENTRAL',
  'LA TAPADA',
  'INMACULADA',
] as const;

export const SEDES_HEADCOUNT_BASE: Record<(typeof SEDES_CATALOGO_ORDEN)[number], number> = {
  ATOCONGO: 168,
  PUCARA: 27,
  TARMA: 116,
  TEMBLADERA: 3,
  CRDC: 19,
  SHOUGANG: 1744,
  'SEDE CENTRAL': 131,
  'LA TAPADA': 759,
  INMACULADA: 0, // pendiente de carga inicial por el equipo
};

export function ordenCatalogo(nombre: string): number {
  const idx = SEDES_CATALOGO_ORDEN.indexOf(
    nombre.toUpperCase() as (typeof SEDES_CATALOGO_ORDEN)[number],
  );
  return idx >= 0 ? idx : 999;
}

export function esSedeCatalogo(nombre: string): boolean {
  return SEDES_CATALOGO_ORDEN.includes(
    nombre.toUpperCase() as (typeof SEDES_CATALOGO_ORDEN)[number],
  );
}
