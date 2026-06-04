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
  'Partículas Respirables': {
    slug: 'particulas-respirables',
    prioridad: 'top',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: 'mg/m³',
    step: 0.01,
    placeholder: '0.1',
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
  'Vibración mano-brazo': {
    slug: 'vibracion-mano-brazo',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
    importarDataEquipo: true,
    unidad: 'm/s²',
    step: 0.01,
    placeholder: '2.5',
  },
  'Vibración cuerpo completo': {
    slug: 'vibracion-cuerpo-completo',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
    importarDataEquipo: true,
    unidad: 'm/s²',
    step: 0.01,
    placeholder: '0.5',
  },
  Sílice: {
    slug: 'silice',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['lmp', 'descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: 'mg/m³',
    step: 0.01,
    placeholder: '0.05',
  },
};

export const SLUG_A_NOMBRE: Record<string, string> = {
  dosimetria: 'Dosimetría',
  'particulas-respirables': 'Partículas Respirables',
  sonometria: 'Sonometría',
  'vibracion-mano-brazo': 'Vibración mano-brazo',
  'vibracion-cuerpo-completo': 'Vibración cuerpo completo',
  silice: 'Sílice',
};

export function configFichaPorAgente(nombre: string | undefined): ConfigFichaAgente {
  if (!nombre) return DEFAULT;
  return POR_NOMBRE[nombre] ?? { ...DEFAULT, unidad: '—' };
}

export function configFichaPorSlug(slug: string | null): ConfigFichaAgente | null {
  if (!slug) return null;
  const nombre = SLUG_A_NOMBRE[slug];
  return nombre ? configFichaPorAgente(nombre) : null;
}

export const AGENTES_FICHA_TOP = ['Dosimetría', 'Partículas Respirables'];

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
  if (a.includes('partícul') || a.includes('particul') || a.includes('silic') || a.includes('inhal')) {
    return pick(['bomba', 'muestreo', 'partic', 'ciclo']);
  }
  return '';
}
