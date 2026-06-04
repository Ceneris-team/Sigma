/** Tipos de higiene según Figma — se resuelven contra agentes_monitoreo por nombre */
export const TIPOS_HIGIENE_MATRIZ = [
  {
    key: 'ruido-ocupacional',
    label: 'Ruido / Sonometría',
    nombresAgente: ['Sonometría', 'Dosimetría', 'Ruido Ocupacional'],
  },
  {
    key: 'polvo-respirable',
    label: 'Polvo / Sílice',
    nombresAgente: [
      'Sílice',
      'Polvo Inhalable Total',
      'Partículas Respirables',
      'Partículas Inhalables',
      'Borradores ocupacionales',
    ],
  },
  {
    key: 'iluminacion',
    label: 'Iluminación',
    nombresAgente: ['Iluminación'],
  },
  {
    key: 'estres-termico',
    label: 'Estrés Térmico',
    nombresAgente: ['Estrés Térmico por Calor', 'Temperatura (WBGT)'],
  },
  {
    key: 'vibracion-cuerpo',
    label: 'Vibración Cuerpo Entero',
    nombresAgente: ['Vibración Cuerpo Completo', 'Vibración Cuerpo Entero'],
  },
  {
    key: 'agentes-quimicos',
    label: 'Agentes Químicos',
    nombresAgente: [
      'Gases y Vapores',
      'Humos Metálicos',
      'Arsenio',
      'Plomo',
      'Neblina ácida',
      'Gases VOC Blackline',
      'Compuestos Mecánicos Volátiles',
    ],
  },
  {
    key: 'agentes-biologicos',
    label: 'Agentes Biológicos',
    nombresAgente: ['Agentes Biológicos'],
  },
  {
    key: 'radiacion-no-ionizante',
    label: 'Radiación No Ionizante',
    nombresAgente: [
      'Radiación UV Natural',
      'Radiación UV Artificial',
      'Radiación Infrarroja',
      'Campos Electromagnéticos',
    ],
  },
] as const;

export const METAS_RENDIMIENTO_OPCIONES = [3, 4, 5, 6, 8] as const;
