/**
 * EPP dinámico por Agente de Higiene — FUENTE ÚNICA DE VERDAD.
 *
 * Define, para cada uno de los 17 agentes, qué categoría de Equipo de Protección
 * Personal (EPP) aplica y con qué opciones. La sección EPP solo se muestra cuando:
 *   1) la categoría del agente NO es null, y
 *   2) la ficha está atada a un colaborador (vinculación "trabajador"): el EPP es
 *      protección personal → no aplica en mediciones de punto/área (ej. Biológicos,
 *      Sonometría, Estrés Térmico, Iluminación).
 *
 * El título de la sección es dinámico: "Descripción del equipo de protección: {título}".
 */

export type CategoriaEpp = 'respiratoria' | 'auditiva' | 'antivibratoria' | 'uv';

export interface OpcionEpp {
  /** Clave estable persistida en BD (no cambiar una vez en producción). */
  valor: string;
  /** Etiqueta visible en el formulario y el PDF. */
  label: string;
}

export interface ConfigEppCategoria {
  categoria: CategoriaEpp;
  /** Se muestra como "Descripción del equipo de protección: {titulo}". */
  titulo: string;
  /** Texto de la pregunta Sí/No. */
  pregunta: string;
  /** Opciones (checkboxes) que se despliegan cuando la respuesta es "Sí". */
  opciones: OpcionEpp[];
}

const OTROS: OpcionEpp = { valor: 'otros', label: 'Otros' };

/** Catálogo de categorías EPP y sus opciones base. */
export const CATEGORIAS_EPP: Record<CategoriaEpp, ConfigEppCategoria> = {
  respiratoria: {
    categoria: 'respiratoria',
    titulo: 'Respiratoria',
    pregunta: '¿Cuenta con protección respiratoria?',
    opciones: [
      { valor: 'media_cara', label: 'Respirador de media cara' },
      { valor: 'full_face', label: 'Full face' },
      { valor: 'mascarilla', label: 'Mascarilla' },
      OTROS,
    ],
  },
  auditiva: {
    categoria: 'auditiva',
    titulo: 'Auditiva',
    pregunta: '¿Cuenta con protección auditiva?',
    opciones: [
      { valor: 'tapon', label: 'Tapón auditivo' },
      { valor: 'orejera', label: 'Orejera' },
      OTROS,
    ],
  },
  antivibratoria: {
    categoria: 'antivibratoria',
    titulo: 'Antivibratoria',
    pregunta: '¿Cuenta con protección antivibratoria?',
    opciones: [
      { valor: 'guante_antivibracion', label: 'Guante antivibración' },
      { valor: 'asiento_antivibracion', label: 'Asiento antivibración' },
      OTROS,
    ],
  },
  uv: {
    categoria: 'uv',
    titulo: 'Radiación UV',
    pregunta: '¿Cuenta con protección frente a radiación UV?',
    opciones: [
      { valor: 'bloqueador', label: 'Bloqueador solar' },
      { valor: 'lentes_uv', label: 'Lentes UV' },
      { valor: 'manga_larga', label: 'Ropa manga larga' },
      { valor: 'sombrero', label: 'Sombrero / casco con visera' },
      OTROS,
    ],
  },
};

/**
 * Overrides de opciones específicos por agente (se agregan a las de la categoría).
 * Ej.: Humos Metálicos suma "Careta para soldar" a la protección respiratoria.
 */
const OPCIONES_EXTRA_POR_AGENTE: Record<string, OpcionEpp[]> = {
  'Humos Metálicos': [{ valor: 'careta_soldar', label: 'Careta para soldar' }],
};

/** Mapa Agente de Higiene → categoría EPP. `null` = el agente no lleva EPP. */
const CATEGORIA_POR_AGENTE: Record<string, CategoriaEpp | null> = {
  Dosimetría: 'auditiva',
  Sonometría: null, // mide el punto, no al colaborador
  'Vibración Mano Brazo': 'antivibratoria',
  'Vibración Cuerpo Completo': 'antivibratoria',
  'Estrés Térmico por Frío': null, // medición de área
  'Estrés Térmico por Calor': null, // medición de área
  'Radiación UV': 'uv',
  Iluminación: null, // medición de área
  'Partículas Inhalables': 'respiratoria',
  'Partículas Respirables': 'respiratoria',
  Sílice: 'respiratoria',
  Gases: 'respiratoria',
  COV: 'respiratoria',
  'Humos Metálicos': 'respiratoria',
  Biológicos: null, // se muestrea en punto físico, no hay colaborador
  'F. Disergonómicos': null, // riesgo ergonómico, sin EPP
  'F. Psicosociales': null, // sin EPP
};

/** Estructura persistida en `datosAgente.epp`. */
export interface EppFichaValor {
  categoria: CategoriaEpp;
  /** ¿Cuenta con la protección? null = sin responder. */
  cuenta: boolean | null;
  /** Opciones marcadas (valores de OpcionEpp). */
  tipos: string[];
  /** Detalle libre cuando se marca "Otros". */
  otrosDetalle?: string;
}

/**
 * Resuelve la configuración EPP para un agente y una vinculación efectiva.
 * Devuelve `null` cuando NO debe mostrarse la sección (agente sin EPP, o la ficha
 * no está atada a un colaborador).
 */
export function configEppPorAgente(
  agenteNombre: string | undefined,
  vinculacionEfectiva: string | undefined,
): ConfigEppCategoria | null {
  if (!agenteNombre) return null;
  const categoria = CATEGORIA_POR_AGENTE[agenteNombre];
  if (!categoria) return null;
  // El EPP es protección personal: requiere un colaborador.
  if (vinculacionEfectiva && vinculacionEfectiva !== 'trabajador') return null;

  const base = CATEGORIAS_EPP[categoria];
  const extra = OPCIONES_EXTRA_POR_AGENTE[agenteNombre];
  if (!extra?.length) return base;

  // Inserta las opciones extra antes de "Otros" para mantener "Otros" al final.
  const sinOtros = base.opciones.filter((o) => o.valor !== OTROS.valor);
  const tieneOtros = base.opciones.some((o) => o.valor === OTROS.valor);
  return {
    ...base,
    opciones: [...sinOtros, ...extra, ...(tieneOtros ? [OTROS] : [])],
  };
}

/** ¿Este agente lleva EPP (independiente de la vinculación)? Útil para reportes. */
export function agenteLlevaEpp(agenteNombre: string | undefined): boolean {
  return !!agenteNombre && !!CATEGORIA_POR_AGENTE[agenteNombre];
}
