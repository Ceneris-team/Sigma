/** Catálogo oficial de agentes de higiene industrial. */
export type TipoReferenciaAgente = 'puesto' | 'area' | 'fuente';

export interface AgenteCatalogoDef {
  nombre: string;
  tipoReferencia: TipoReferenciaAgente;
  metaPuntosPorDia: number;
  descripcion?: string;
}

export const CATALOGO_AGENTES_HIGIENE: AgenteCatalogoDef[] = [
  { nombre: 'Dosimetría', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Exposición personal al ruido' },
  { nombre: 'Sonometría', tipoReferencia: 'fuente', metaPuntosPorDia: 5, descripcion: 'Medición por fuente / máquina' },
  { nombre: 'Vibración Mano Brazo', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Vibración segmento mano-brazo' },
  { nombre: 'Vibración Cuerpo Completo', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Vibración cuerpo entero' },
  { nombre: 'Estrés Térmico por Frío', tipoReferencia: 'area', metaPuntosPorDia: 5, descripcion: 'Estrés térmico por exposición al frío' },
  { nombre: 'Estrés Térmico por Calor', tipoReferencia: 'area', metaPuntosPorDia: 5, descripcion: 'Estrés térmico por exposición al calor' },
  { nombre: 'Radiación UV', tipoReferencia: 'area', metaPuntosPorDia: 4, descripcion: 'Radiación ultravioleta' },
  { nombre: 'Iluminación', tipoReferencia: 'area', metaPuntosPorDia: 6, descripcion: 'Niveles de iluminación' },
  { nombre: 'Partículas Inhalables', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Polvo inhalable' },
  { nombre: 'Partículas Respirables', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Polvo respirable' },
  { nombre: 'Sílice', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Sílice cristalina respirable' },
  { nombre: 'Gases', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Gases químicos' },
  { nombre: 'COV', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Compuestos orgánicos volátiles' },
  { nombre: 'Humos Metálicos', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Humos metálicos' },
  { nombre: 'Biológicos', tipoReferencia: 'fuente', metaPuntosPorDia: 3, descripcion: 'Agentes biológicos' },
  { nombre: 'F. Disergonómicos', tipoReferencia: 'puesto', metaPuntosPorDia: 3, descripcion: 'Factores disergonómicos' },
  { nombre: 'F. Psicosociales', tipoReferencia: 'puesto', metaPuntosPorDia: 3, descripcion: 'Factores psicosociales' },
  { nombre: 'Ergonomía', tipoReferencia: 'puesto', metaPuntosPorDia: 3, descripcion: 'Evaluación ergonómica' },
  {
    nombre: 'Compuestos Mecánicos Volátiles',
    tipoReferencia: 'puesto',
    metaPuntosPorDia: 4,
    descripcion: 'Compuestos mecánicos volátiles',
  },
];

/** @deprecated Usar CATALOGO_AGENTES_HIGIENE */
export const CATALOGO_17_AGENTES = CATALOGO_AGENTES_HIGIENE;

export const NOMBRES_CATALOGO_AGENTES = CATALOGO_AGENTES_HIGIENE.map((a) => a.nombre);

/** @deprecated Usar NOMBRES_CATALOGO_AGENTES */
export const NOMBRES_CATALOGO_17 = NOMBRES_CATALOGO_AGENTES;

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
