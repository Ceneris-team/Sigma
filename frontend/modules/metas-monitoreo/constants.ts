/** Tipos de higiene — catálogo agentes_monitoreo */
export const TIPOS_HIGIENE_MATRIZ = [
  {
    key: 'ruido-ocupacional',
    label: 'Ruido / Sonometría',
    nombresAgente: ['Dosimetría', 'Sonometría'],
  },
  {
    key: 'polvo-respirable',
    label: 'Polvo / Sílice',
    nombresAgente: ['Sílice', 'Partículas Respirables', 'Partículas Inhalables'],
  },
  {
    key: 'iluminacion',
    label: 'Iluminación',
    nombresAgente: ['Iluminación'],
  },
  {
    key: 'estres-termico',
    label: 'Estrés térmico',
    nombresAgente: ['Estrés Térmico por Frío', 'Estrés Térmico por Calor'],
  },
  {
    key: 'radiacion-uv',
    label: 'Radiación UV',
    nombresAgente: ['Radiación UV'],
  },
  {
    key: 'vibracion-cuerpo',
    label: 'Vibración',
    nombresAgente: ['Vibración Cuerpo Completo', 'Vibración Mano Brazo'],
  },
  {
    key: 'agentes-quimicos',
    label: 'Agentes Químicos',
    nombresAgente: ['Gases', 'Humos Metálicos', 'COV', 'Compuestos Mecánicos Volátiles'],
  },
  {
    key: 'agentes-biologicos',
    label: 'Biológicos',
    nombresAgente: ['Biológicos'],
  },
  {
    key: 'ergonomia',
    label: 'Ergonomía y factores',
    nombresAgente: ['Ergonomía', 'F. Disergonómicos', 'F. Psicosociales'],
  },
] as const;

export const METAS_RENDIMIENTO_OPCIONES = [3, 4, 5, 6, 8] as const;
