/** GLO-PY-PR-01-F-07 — Radiación UV. */

export const CODIGO_DOCUMENTO_UV = 'GLO-PY-PR-01-F-07';

export interface MedicionesUva {
  n1: string;
  n2: string;
  n3: string;
  n4: string;
  n5: string;
  n6: string;
  promedio: string;
}

export interface DescripcionAmbienteUv {
  ubicacion: string;
  superficie: string;
  nubosidad: string;
}

export interface ExposicionUv {
  tareas: string;
  partesExpuestas: string;
  zonaDescanso: string;
  zonaIngesta: string;
}

export interface MedidasProteccionUv {
  filtroSolar: string;
  prendas: string;
}

export function medicionesUvaVacias(): MedicionesUva {
  return { n1: '', n2: '', n3: '', n4: '', n5: '', n6: '', promedio: '' };
}

export function descripcionAmbienteUvVacia(): DescripcionAmbienteUv {
  return { ubicacion: '', superficie: '', nubosidad: '' };
}

export function exposicionUvVacia(): ExposicionUv {
  return { tareas: '', partesExpuestas: '', zonaDescanso: '', zonaIngesta: '' };
}

export function medidasProteccionUvVacias(): MedidasProteccionUv {
  return { filtroSolar: '', prendas: '' };
}

export function catalogoRadiacionUv() {
  return {};
}

/** Tipos de equipo válidos para medición de radiación UV. */
export function esMedidorUvTipoNombre(tipoNombre: string): boolean {
  const n = tipoNombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    n.includes('uv') ||
    n.includes('radiacion') ||
    n.includes('radiomet') ||
    n.includes('ultraviolet') ||
    n.includes('solar')
  );
}

export function calcularPromedioUva(m: MedicionesUva): number | undefined {
  const vals = [m.n1, m.n2, m.n3, m.n4, m.n5, m.n6]
    .map((v) => parseFloat(String(v ?? '').replace(',', '.')))
    .filter((n) => !Number.isNaN(n));
  if (!vals.length) return undefined;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  // Dos decimales: es la precisión con la que se anota el promedio en el papel.
  return Math.round(avg * 100) / 100;
}
