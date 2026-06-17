/** Catálogo GLO-PY-PR-01-F-14 — Factores disergonómicos. */
export type RespuestaFactorDisergonomico = 'si' | 'no' | null;

export interface ItemFactorDisergonomico {
  id: string;
  texto: string;
}

export interface GrupoFactorDisergonomico {
  factor: string;
  items: ItemFactorDisergonomico[];
}

export const FACTORES_DISERGONOMICOS: GrupoFactorDisergonomico[] = [
  {
    factor: 'Posturas incomodas o forzadas',
    items: [
      {
        id: 'posturas_1',
        texto:
          'Realiza actividades donde posiciona las manos por encima de la cabeza por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_2',
        texto:
          'Realiza actividades donde posiciona los codos por encima del hombro por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_3',
        texto:
          'Mantiene la espalda flexionada hacia adelante más de 30 grados por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_4',
        texto:
          'Mantiene la espalda extendida más de 30 grados por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_5',
        texto:
          'Realiza movimiento de cuello doblado o girado más de 30 grados por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_6',
        texto:
          'Estando sentado, mantiene la espalda extendida más de 30 grados por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_7',
        texto:
          'Estando sentado, realiza movimiento de espalda girada o lateralizada más de 30 grados por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_8',
        texto: 'Realiza actividades de cuclillas por más de 2 horas en total por día.',
      },
      {
        id: 'posturas_9',
        texto: 'Realiza actividades de rodillas por más de 2 horas en total por día.',
      },
    ],
  },
  {
    factor: 'Levantamiento de carga frecuente',
    items: [
      { id: 'carga_1', texto: 'Levanta una carga de 40 Kg una vez por día.' },
      {
        id: 'carga_2',
        texto:
          'Levanta cargas de 25 Kg más de doce veces por día durante más de 2 horas en total por día.',
      },
      {
        id: 'carga_3',
        texto:
          'Levanta cargas de 5 Kg más de dos veces por minuto durante más de 2 horas en total por día.',
      },
      {
        id: 'carga_4',
        texto:
          'Levanta cargas de menos de 3 Kg más de cuatro veces por minuto durante más de 2 horas en total por día.',
      },
    ],
  },
  {
    factor: 'Esfuerzo de manos y muñecas',
    items: [
      {
        id: 'manos_1',
        texto:
          'Manipula y sujeta en pinza un objeto de más de 1 Kg más de 2 horas en total por día.',
      },
      {
        id: 'manos_2',
        texto:
          'Las muñecas están flexionadas, en extensión, giradas o lateralizadas al realizar un agarre de fuerza más de 2 horas en total por día.',
      },
      {
        id: 'manos_3',
        texto:
          'Se ejecuta la acción de atornillar de forma intensa más de 2 horas en total por día.',
      },
    ],
  },
  {
    factor: 'Movimientos repetitivos con alta frecuencia',
    items: [
      {
        id: 'repetitivos_1',
        texto:
          'Repite el mismo movimiento muscular más de 4 veces por minuto durante más de 2 horas en total por día en cuello, hombros, codos, muñecas o manos.',
      },
    ],
  },
  {
    factor: 'Impacto repetitivo',
    items: [
      {
        id: 'impacto_1',
        texto:
          'Usa manos o rodillas como un martillo más de 10 veces por hora por más de 2 horas en total por día.',
      },
    ],
  },
];

export const TAREAS_REPETITIVAS_ETIQUETAS = {
  cuello: [
    { key: 'extension', label: 'EXTENSIÓN' },
    { key: 'flexion', label: 'FLEXIÓN' },
    { key: 'torsion', label: 'TORSIÓN' },
    { key: 'inclinacionLateral', label: 'INCLINACIÓN LATERAL' },
  ],
  brazo: [
    { key: 'extension', label: 'EXTENSIÓN' },
    { key: 'flexion', label: 'FLEXIÓN' },
  ],
  muneca: [
    { key: 'extension', label: 'EXTENSIÓN' },
    { key: 'flexion', label: 'FLEXIÓN' },
    { key: 'supinacionPronacion', label: 'SUPINACION / PRONACION' },
  ],
  esfuerzoMano: [
    { key: 'tareaLigera', label: 'TAREA LIGERA' },
    { key: 'tareaDura', label: 'TAREA DURA' },
    { key: 'casiMaximo', label: 'CASI AL MÁXIMO' },
  ],
} as const;

export const CAMPOS_MANIPULACION_CARGA = [
  { key: 'pesoCarga', label: 'Peso de carga' },
  { key: 'fuerzaInicial', label: 'Fuerza inicial (empuje, arrastre)' },
  { key: 'fuerzaSostenida', label: 'Fuerza sostenida (empuje, arrastre)' },
  { key: 'distanciaRecorrido', label: 'Distancia de recorrido' },
  { key: 'distanciaInicialHorizontalHi', label: 'Distancia inicial horizontal Hi' },
  { key: 'distanciaInicialVerticalVi', label: 'Distancia inicial vertical Vi' },
  { key: 'distanciaFinalHorizontalHf', label: 'Distancia final horizontal Hf' },
  { key: 'distanciaFinalVerticalVf', label: 'Distancia final vertical Vf' },
  { key: 'desplazamientoVertical', label: 'Desplazamiento vertical |Vi-Vf|' },
  { key: 'tipoAgarre', label: 'Tipo de agarre (bueno, regular, malo)' },
  { key: 'frecuencia', label: 'Frecuencia (traslado, empuje, arrastre / min)' },
  { key: 'alturaAgarre', label: 'Altura de agarre (cadera, hombros)' },
  { key: 'anguloAsimetria', label: 'Ángulo de asimetría' },
  { key: 'estaturaPersona', label: 'Estatura de la Persona' },
] as const;

export function respuestasFactoresVacias(): Record<string, RespuestaFactorDisergonomico> {
  const out: Record<string, RespuestaFactorDisergonomico> = {};
  for (const g of FACTORES_DISERGONOMICOS) {
    for (const it of g.items) out[it.id] = null;
  }
  return out;
}
