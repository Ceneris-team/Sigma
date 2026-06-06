/** Tipos de higiene — catálogo #17 (agentes_monitoreo) */
export const TIPOS_HIGIENE_MATRIZ = [
  {
    key: 'ruido-ocupacional',
    label: 'Ruido / Sonometría',
    nombresAgente: ['Sonometría', 'Dosimetría', 'Ruido Ambiental'],
  },
  {
    key: 'polvo-respirable',
    label: 'Polvo / Sílice',
    nombresAgente: [
      'Sílice',
      'Polvo Inhalable Total',
      'Partículas Respirables',
      'Partículas Inhalables',
    ],
  },
  {
    key: 'iluminacion',
    label: 'Iluminación',
    nombresAgente: ['Iluminación'],
  },
  {
    key: 'estres-termico',
    label: 'Condiciones ambientales',
    nombresAgente: ['Condiciones Termo-higrométricas'],
  },
  {
    key: 'vibracion-cuerpo',
    label: 'Vibración',
    nombresAgente: ['Vibración Cuerpo Completo', 'Vibración Mano-Brazo'],
  },
  {
    key: 'agentes-quimicos',
    label: 'Agentes Químicos',
    nombresAgente: [
      'Gases y Vapores',
      'Humos Metálicos',
      'COVs',
      'Gases VOC Blackline',
    ],
  },
  {
    key: 'agentes-biologicos',
    label: 'Agentes Biológicos',
    nombresAgente: ['Agentes Biológicos'],
  },
  {
    key: 'ergonomia',
    label: 'Ergonomía',
    nombresAgente: ['Ergonomía'],
  },
] as const;

export const METAS_RENDIMIENTO_OPCIONES = [3, 4, 5, 6, 8] as const;
