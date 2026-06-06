/** Requerimiento #17 — catálogo oficial de 17 agentes de monitoreo. */
export type TipoReferenciaAgente = 'puesto' | 'area' | 'fuente';

export interface AgenteCatalogoDef {
  nombre: string;
  tipoReferencia: TipoReferenciaAgente;
  metaPuntosPorDia: number;
  descripcion?: string;
}

export const CATALOGO_17_AGENTES: AgenteCatalogoDef[] = [
  // puesto (12) — vinculados a trabajador / headcount
  { nombre: 'Dosimetría', tipoReferencia: 'puesto', metaPuntosPorDia: 5 },
  { nombre: 'Partículas Respirables', tipoReferencia: 'puesto', metaPuntosPorDia: 5 },
  { nombre: 'Partículas Inhalables', tipoReferencia: 'puesto', metaPuntosPorDia: 5 },
  { nombre: 'Sílice', tipoReferencia: 'puesto', metaPuntosPorDia: 5 },
  { nombre: 'Humos Metálicos', tipoReferencia: 'puesto', metaPuntosPorDia: 4 },
  { nombre: 'Gases y Vapores', tipoReferencia: 'puesto', metaPuntosPorDia: 4 },
  { nombre: 'COVs', tipoReferencia: 'puesto', metaPuntosPorDia: 4 },
  { nombre: 'Ergonomía', tipoReferencia: 'puesto', metaPuntosPorDia: 3 },
  { nombre: 'Vibración Mano-Brazo', tipoReferencia: 'puesto', metaPuntosPorDia: 4 },
  { nombre: 'Vibración Cuerpo Completo', tipoReferencia: 'puesto', metaPuntosPorDia: 4 },
  { nombre: 'Polvo Inhalable Total', tipoReferencia: 'puesto', metaPuntosPorDia: 5 },
  { nombre: 'Gases VOC Blackline', tipoReferencia: 'puesto', metaPuntosPorDia: 4 },
  // area (3) — ubicación / área de sede, sin headcount
  { nombre: 'Iluminación', tipoReferencia: 'area', metaPuntosPorDia: 6 },
  { nombre: 'Condiciones Termo-higrométricas', tipoReferencia: 'area', metaPuntosPorDia: 5 },
  { nombre: 'Ruido Ambiental', tipoReferencia: 'area', metaPuntosPorDia: 5 },
  // fuente (2) — máquina / fuente emisora, sin headcount
  { nombre: 'Sonometría', tipoReferencia: 'fuente', metaPuntosPorDia: 5 },
  { nombre: 'Agentes Biológicos', tipoReferencia: 'fuente', metaPuntosPorDia: 3 },
];

export const NOMBRES_CATALOGO_17 = CATALOGO_17_AGENTES.map((a) => a.nombre);

export function vinculacionDesdeTipoReferencia(
  tipo: TipoReferenciaAgente,
): 'trabajador' | 'area' | 'punto_fisico' {
  if (tipo === 'puesto') return 'trabajador';
  if (tipo === 'area') return 'area';
  return 'punto_fisico';
}

export function requiereHeadcount(tipo: TipoReferenciaAgente): boolean {
  return tipo === 'puesto';
}
