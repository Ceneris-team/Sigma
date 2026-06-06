export type TipoReferenciaAgente = 'puesto' | 'area' | 'fuente';
export type VinculacionFicha = 'trabajador' | 'punto_fisico' | 'area';

export type CampoFichaExtra =
  | 'lmp'
  | 'descripcionTarea'
  | 'ubicacion'
  | 'fuenteRuido'
  | 'fuenteMaquina'
  | 'precalibracion';

export interface ConfigFichaAgente {
  slug: string;
  prioridad: 'top' | 'normal' | 'secundario';
  vinculacion: VinculacionFicha;
  camposExtra: CampoFichaExtra[];
  importarDataEquipo: boolean;
  unidad: string;
  step: number;
  placeholder: string;
}

export function vinculacionDesdeTipoReferencia(tipo: TipoReferenciaAgente): VinculacionFicha {
  if (tipo === 'puesto') return 'trabajador';
  if (tipo === 'area') return 'area';
  return 'punto_fisico';
}

const DEFAULT: ConfigFichaAgente = {
  slug: 'generico',
  prioridad: 'normal',
  vinculacion: 'trabajador',
  camposExtra: ['descripcionTarea', 'ubicacion'],
  importarDataEquipo: false,
  unidad: '—',
  step: 0.1,
  placeholder: '—',
};

const PARTICULAS: ConfigFichaAgente = {
  slug: 'polvo-inhalable',
  prioridad: 'top',
  vinculacion: 'trabajador',
  camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
  importarDataEquipo: false,
  unidad: 'mg/m³',
  step: 0.01,
  placeholder: '0.1',
};

const QUIMICO: ConfigFichaAgente = {
  slug: 'quimico',
  prioridad: 'normal',
  vinculacion: 'trabajador',
  camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
  importarDataEquipo: false,
  unidad: 'mg/m³',
  step: 0.01,
  placeholder: '0.1',
};

/** Catálogo #17 — configuración UI por nombre de agente */
const POR_NOMBRE: Record<string, ConfigFichaAgente> = {
  Dosimetría: {
    slug: 'dosimetria',
    prioridad: 'top',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion', 'fuenteRuido', 'precalibracion'],
    importarDataEquipo: true,
    unidad: 'dB(A)',
    step: 0.1,
    placeholder: '85',
  },
  'Partículas Respirables': { ...PARTICULAS, slug: 'particulas-respirables' },
  'Partículas Inhalables': { ...PARTICULAS, slug: 'particulas-inhalables' },
  'Polvo Inhalable Total': { ...PARTICULAS, slug: 'polvo-inhalable-total' },
  Sílice: { ...PARTICULAS, slug: 'silice', prioridad: 'secundario', placeholder: '0.05' },
  'Humos Metálicos': { ...QUIMICO, slug: 'humos-metalicos' },
  'Gases y Vapores': { ...QUIMICO, slug: 'gases-vapores', unidad: 'ppm', placeholder: '10' },
  COVs: { ...QUIMICO, slug: 'covs', unidad: 'ppm', placeholder: '10' },
  'Gases VOC Blackline': { ...QUIMICO, slug: 'gases-voc-blackline', unidad: 'ppm', placeholder: '10' },
  Ergonomía: {
    slug: 'ergonomia',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '—',
    step: 0.1,
    placeholder: '—',
  },
  'Vibración Mano-Brazo': {
    slug: 'vibracion-mano-brazo',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
    importarDataEquipo: true,
    unidad: 'm/s²',
    step: 0.01,
    placeholder: '2.5',
  },
  'Vibración Cuerpo Completo': {
    slug: 'vibracion-cuerpo-completo',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
    importarDataEquipo: true,
    unidad: 'm/s²',
    step: 0.01,
    placeholder: '0.5',
  },
  Iluminación: {
    slug: 'iluminacion',
    prioridad: 'normal',
    vinculacion: 'area',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'lux',
    step: 1,
    placeholder: '500',
  },
  'Condiciones Termo-higrométricas': {
    slug: 'termo-higrometricas',
    prioridad: 'normal',
    vinculacion: 'area',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: '°C',
    step: 0.1,
    placeholder: '28',
  },
  'Ruido Ambiental': {
    slug: 'ruido-ambiental',
    prioridad: 'normal',
    vinculacion: 'area',
    camposExtra: ['lmp', 'ubicacion'],
    importarDataEquipo: true,
    unidad: 'dB(A)',
    step: 0.1,
    placeholder: '65',
  },
  Sonometría: {
    slug: 'sonometria',
    prioridad: 'normal',
    vinculacion: 'punto_fisico',
    camposExtra: ['lmp', 'fuenteMaquina', 'ubicacion'],
    importarDataEquipo: true,
    unidad: 'dB(A)',
    step: 0.1,
    placeholder: '72',
  },
  'Agentes Biológicos': {
    slug: 'agentes-biologicos',
    prioridad: 'secundario',
    vinculacion: 'punto_fisico',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: 'UFC/m³',
    step: 1,
    placeholder: '—',
  },
};

export const SLUG_A_NOMBRE: Record<string, string> = Object.fromEntries(
  Object.entries(POR_NOMBRE).map(([nombre, cfg]) => [cfg.slug, nombre]),
);

export function configFichaPorAgente(
  nombre: string | undefined,
  tipoReferencia?: TipoReferenciaAgente,
): ConfigFichaAgente {
  if (!nombre) return DEFAULT;
  const base = POR_NOMBRE[nombre] ?? { ...DEFAULT, unidad: '—' };
  if (tipoReferencia) {
    return { ...base, vinculacion: vinculacionDesdeTipoReferencia(tipoReferencia) };
  }
  return base;
}

export function configFichaPorSlug(slug: string | null): ConfigFichaAgente | null {
  if (!slug) return null;
  const nombre = SLUG_A_NOMBRE[slug];
  return nombre ? configFichaPorAgente(nombre) : null;
}

/** Sugiere tipo de equipo según el agente de higiene seleccionado. */
export function sugerirTipoEquipoIdPorAgente(
  agenteNombre: string | undefined,
  tipos: { id: string; nombre: string }[],
): string {
  if (!agenteNombre || !tipos.length) return '';
  const a = agenteNombre.toLowerCase();
  const pick = (keywords: string[]) =>
    tipos.find((t) => keywords.some((k) => t.nombre.toLowerCase().includes(k)))?.id ?? '';

  if (a.includes('dosimet')) return pick(['dosim', 'ruido']);
  if (a.includes('sonomet') || a.includes('ruido ambiental')) return pick(['sonom']);
  if (a.includes('vibr')) return pick(['vibr', 'aceler']);
  if (a.includes('ilumin') || a.includes('lux')) return pick(['lux', 'ilumin']);
  if (a.includes('termo') || a.includes('higrom')) return pick(['term', 'higrom', 'wbgt']);
  if (
    a.includes('polvo') ||
    a.includes('sílice') ||
    a.includes('silic') ||
    a.includes('inhal') ||
    a.includes('humo') ||
    a.includes('gas') ||
    a.includes('cov') ||
    a.includes('voc')
  ) {
    return pick(['bomba', 'muestreo', 'partic', 'ciclo', 'quím', 'quim']);
  }
  return '';
}
