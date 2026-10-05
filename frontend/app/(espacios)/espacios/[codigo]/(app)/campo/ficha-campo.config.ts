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

/** Catálogo agentes de higiene — configuración UI por nombre de agente */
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
  'Vibración Mano Brazo': {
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
  'Estrés Térmico por Frío': {
    slug: 'estres-termico-frio',
    prioridad: 'normal',
    vinculacion: 'area',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: '°C',
    step: 0.1,
    placeholder: '—',
  },
  'Estrés Térmico por Calor': {
    slug: 'estres-termico-calor',
    prioridad: 'normal',
    vinculacion: 'area',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: '°C',
    step: 0.1,
    placeholder: '—',
  },
  'Radiación UV': {
    slug: 'radiacion-uv',
    prioridad: 'normal',
    vinculacion: 'trabajador',
    camposExtra: ['ubicacion'],
    importarDataEquipo: false,
    unidad: 'W/m²',
    step: 0.01,
    placeholder: '—',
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
  'Partículas Inhalables': { ...PARTICULAS, slug: 'particulas-inhalables' },
  'Partículas Respirables': { ...PARTICULAS, slug: 'particulas-respirables' },
  Sílice: { ...PARTICULAS, slug: 'silice', prioridad: 'secundario', placeholder: '0.05' },
  Gases: { ...QUIMICO, slug: 'gases', unidad: 'ppm', placeholder: '10' },
  COV: { ...QUIMICO, slug: 'cov', unidad: 'ppm', placeholder: '10' },
  'Humos Metálicos': { ...QUIMICO, slug: 'humos-metalicos' },
  Biológicos: {
    slug: 'biologicos',
    prioridad: 'secundario',
    vinculacion: 'punto_fisico',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: 'UFC/m³',
    step: 1,
    placeholder: '—',
  },
  'F. Disergonómicos': {
    slug: 'factores-disergonomicos',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '—',
    step: 0.1,
    placeholder: '—',
  },
  'F. Psicosociales': {
    slug: 'factores-psicosociales',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '—',
    step: 0.1,
    placeholder: '—',
  },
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
  'Compuestos Mecánicos Volátiles': {
    ...QUIMICO,
    slug: 'compuestos-mecanicos-volatiles',
    unidad: 'mg/m³',
    placeholder: '0.1',
  },
  'Uso de Pantallas de Visualización': {
    slug: 'uso-pantallas',
    prioridad: 'secundario',
    vinculacion: 'trabajador',
    camposExtra: ['descripcionTarea', 'ubicacion'],
    importarDataEquipo: false,
    unidad: '—',
    step: 0.1,
    placeholder: '—',
  },
};

export const TOTAL_AGENTES_MONITOREO = Object.keys(POR_NOMBRE).length;

export const SLUG_A_NOMBRE: Record<string, string> = Object.fromEntries(
  Object.entries(POR_NOMBRE).map(([nombre, cfg]) => [cfg.slug, nombre]),
);

/**
 * `agentes_monitoreo` es una tabla COMPARTIDA por San Martín y Cerro Verde, y
 * `GET /monitoreo/agentes` la devuelve entera (los formularios de ambos
 * clientes buscan ahí su agente por nombre exacto, así que el endpoint no se
 * puede filtrar en el backend). El selector de /campo, en cambio, es solo de
 * San Martín: un agente sin entrada en `POR_NOMBRE` no tiene ficha ni ruta
 * acá, así que este catálogo es la lista blanca.
 *
 * Antes esto era una lista NEGRA con los agentes de Cerro Verde conocidos, y
 * se quedaba corta con cada agente nuevo del otro cliente (Plomo, Gases VOC
 * Blackline, Gases SO2 y H2S, Ácido Inorgánico Volátil aparecían mezclados).
 */
export function esAgenteSanMartin(nombre: string): boolean {
  return nombre in POR_NOMBRE;
}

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
  if (a.includes('sonomet')) return pick(['sonom']);
  if (a.includes('vibr')) return pick(['vibr', 'aceler']);
  if (a.includes('ilumin') || a.includes('lux')) return pick(['lux', 'ilumin']);
  if (a.includes('térm') || a.includes('termic') || a.includes('calor') || a.includes('frío') || a.includes('frio')) {
    return pick(['term', 'higrom', 'wbgt']);
  }
  if (a.includes('radiación') || a.includes('radiacion') || a.includes('uv')) return pick(['uv', 'radi']);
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
