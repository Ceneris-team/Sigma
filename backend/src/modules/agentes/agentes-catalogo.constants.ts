/** Catálogo oficial de agentes de higiene industrial. */
export type TipoReferenciaAgente = 'puesto' | 'area' | 'fuente';

export interface AgenteCatalogoDef {
  /**
   * Identificador estable dentro del programa (`agentes_monitoreo.clave`,
   * migración 0088). Es el segmento de la ruta `/campo/<clave>` de San Martín.
   * El `nombre` es solo la etiqueta y se puede renombrar sin romper nada; la
   * clave no se cambia, porque la Fase 4 versiona los esquemas de ficha contra
   * ella.
   *
   * `cov` es el único sin ruta propia en San Martín. En Cerro Verde el mismo
   * agente se consume desde `/inicioCV/gases-voc` y su copia lleva esa clave:
   * la clave es única por programa, no global.
   */
  clave: string;
  nombre: string;
  tipoReferencia: TipoReferenciaAgente;
  metaPuntosPorDia: number;
  descripcion?: string;
}

export const CATALOGO_AGENTES_HIGIENE: AgenteCatalogoDef[] = [
  { clave: 'dosimetria', nombre: 'Dosimetría', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Exposición personal al ruido' },
  { clave: 'sonometria', nombre: 'Sonometría', tipoReferencia: 'fuente', metaPuntosPorDia: 5, descripcion: 'Medición por fuente / máquina' },
  { clave: 'vibracion-mano-brazo', nombre: 'Vibración Mano Brazo', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Vibración segmento mano-brazo' },
  { clave: 'vibracion-cuerpo-completo', nombre: 'Vibración Cuerpo Completo', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Vibración cuerpo entero' },
  { clave: 'estres-termico-frio', nombre: 'Estrés Térmico por Frío', tipoReferencia: 'area', metaPuntosPorDia: 5, descripcion: 'Estrés térmico por exposición al frío' },
  { clave: 'estres-termico-calor', nombre: 'Estrés Térmico por Calor', tipoReferencia: 'area', metaPuntosPorDia: 5, descripcion: 'Estrés térmico por exposición al calor' },
  { clave: 'radiacion-uv', nombre: 'Radiación UV', tipoReferencia: 'area', metaPuntosPorDia: 4, descripcion: 'Radiación ultravioleta' },
  { clave: 'iluminacion', nombre: 'Iluminación', tipoReferencia: 'area', metaPuntosPorDia: 6, descripcion: 'Niveles de iluminación' },
  { clave: 'particulas-inhalables', nombre: 'Partículas Inhalables', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Polvo inhalable' },
  { clave: 'particulas-respirables', nombre: 'Partículas Respirables', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Polvo respirable' },
  { clave: 'silice', nombre: 'Sílice', tipoReferencia: 'puesto', metaPuntosPorDia: 5, descripcion: 'Sílice cristalina respirable' },
  { clave: 'gases', nombre: 'Gases', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Gases químicos' },
  { clave: 'cov', nombre: 'COV', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Compuestos orgánicos volátiles' },
  { clave: 'humos-metalicos', nombre: 'Humos Metálicos', tipoReferencia: 'puesto', metaPuntosPorDia: 4, descripcion: 'Humos metálicos' },
  { clave: 'biologicos', nombre: 'Biológicos', tipoReferencia: 'fuente', metaPuntosPorDia: 3, descripcion: 'Agentes biológicos' },
  { clave: 'factores-disergonomicos', nombre: 'F. Disergonómicos', tipoReferencia: 'puesto', metaPuntosPorDia: 3, descripcion: 'Factores disergonómicos' },
  { clave: 'factores-psicosociales', nombre: 'F. Psicosociales', tipoReferencia: 'puesto', metaPuntosPorDia: 3, descripcion: 'Factores psicosociales' },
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
