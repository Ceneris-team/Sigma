export type VinculacionFicha = 'trabajador' | 'punto_fisico';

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
  'Polvo Inhalable Total': { ...PARTICULAS, slug: 'polvo-inhalable' },
  'Partículas Respirables': { ...PARTICULAS, slug: 'particulas-respirables' },
  'Partículas Inhalables': { ...PARTICULAS, slug: 'particulas-inhalables' },
  Sílice: { ...PARTICULAS, slug: 'silice', prioridad: 'secundario', placeholder: '0.05' },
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
    vinculacion: 'punto_fisico',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'lux',
    step: 1,
    placeholder: '500',
  },
  'Temperatura (WBGT)': {
    slug: 'wbgt',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '°C',
    step: 0.1,
    placeholder: '28',
  },
  'Estrés Térmico por Calor': {
    slug: 'estres-termico',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '°C',
    step: 0.1,
    placeholder: '28',
  },
  'Humos Metálicos': { ...QUIMICO, slug: 'humos-metalicos' },
  'Gases y Vapores': { ...QUIMICO, slug: 'gases-vapores', unidad: 'ppm', placeholder: '10' },
  Arsenio: { ...QUIMICO, slug: 'arsenio' },
  Plomo: { ...QUIMICO, slug: 'plomo' },
  'Neblina ácida': { ...QUIMICO, slug: 'neblina-acida' },
  'Gases VOC Blackline': { ...QUIMICO, slug: 'gases-voc-blackline', unidad: 'ppm', placeholder: '10' },
  'Compuestos Mecánicos Volátiles': {
    ...QUIMICO,
    slug: 'compuestos-mecanicos-volatiles',
    unidad: 'ppm',
    placeholder: '10',
  },
  'Borradores ocupacionales': { ...QUIMICO, slug: 'borradores-ocupacionales' },
  'Agentes Biológicos': {
    slug: 'agentes-biologicos',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: 'UFC/m³',
    step: 1,
    placeholder: '—',
  },
  'Ergonomía - Carga Física': {
    slug: 'ergonomia',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '—',
    step: 0.1,
    placeholder: '—',
  },
  'Radiación UV Natural': {
    slug: 'uv-natural',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'mW/cm²',
    step: 0.01,
    placeholder: '—',
  },
  'Radiación UV Artificial': {
    slug: 'uv-artificial',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'mW/cm²',
    step: 0.01,
    placeholder: '—',
  },
  'Radiación Infrarroja': {
    slug: 'infrarroja',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'W/m²',
    step: 0.1,
    placeholder: '—',
  },
  'Campos Electromagnéticos': {
    slug: 'emf',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'V/m',
    step: 0.1,
    placeholder: '—',
  },
};

export const SLUG_A_NOMBRE: Record<string, string> = Object.fromEntries(
  Object.entries(POR_NOMBRE).map(([nombre, cfg]) => [cfg.slug, nombre]),
);

export function configFichaPorAgente(nombre: string | undefined): ConfigFichaAgente {
  if (!nombre) return DEFAULT;
  return POR_NOMBRE[nombre] ?? { ...DEFAULT, unidad: '—' };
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
  if (a.includes('sonomet')) return pick(['sonom']);
  if (a.includes('vibr')) return pick(['vibr', 'aceler']);
  if (a.includes('ilumin') || a.includes('lux')) return pick(['lux', 'ilumin']);
  if (
    a.includes('polvo') ||
    a.includes('sílice') ||
    a.includes('silic') ||
    a.includes('inhal') ||
    a.includes('arsen') ||
    a.includes('plomo') ||
    a.includes('neblina') ||
    a.includes('voc') ||
    a.includes('borrador') ||
    a.includes('humo') ||
    a.includes('gas')
  ) {
    return pick(['bomba', 'muestreo', 'partic', 'ciclo', 'quím', 'quim']);
  }
  return '';
}
