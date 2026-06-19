/** Sigla por agente de higiene para el código de evaluación de fichas de campo. */
export const SIGLAS_AGENTE_HIGIENE: Record<string, string> = {
  Dosimetría: 'DOS',
  Sonometría: 'RUI',
  'Vibración Mano Brazo': 'VMB',
  'Vibración Cuerpo Completo': 'VCC',
  'Estrés Térmico por Frío': 'ETF',
  'Estrés Térmico por Calor': 'ETC',
  'Radiación UV': 'RUV',
  Iluminación: 'ILU',
  'Partículas Inhalables': 'PI',
  'Partículas Respirables': 'PR',
  Sílice: 'SIL',
  Gases: 'GV',
  COV: 'COV',
  'Humos Metálicos': 'HM',
  Biológicos: 'BIO',
  'F. Disergonómicos': 'FD',
  'F. Psicosociales': 'FPS',
  Ergonomía: 'ERG',
  'Compuestos Mecánicos Volátiles': 'CMV',
  'Uso de Pantallas de Visualización': 'PV',
};

/** Sigla de respaldo para un agente sin entrada en el mapa: iniciales del nombre. */
export function siglaFallback(agenteNombre: string): string {
  const letras = agenteNombre
    .replace(/^[A-Za-zÁÉÍÓÚáéíóúÑñ.]\.\s*/, '') // descarta abreviaturas como "F."
    .split(/\s+/)
    .map((palabra) => palabra.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ]/g, '').charAt(0))
    .filter(Boolean)
    .join('')
    .toUpperCase();
  return letras.slice(0, 4) || 'AG';
}
