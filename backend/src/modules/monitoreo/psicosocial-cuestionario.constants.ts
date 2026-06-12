/** GLO-PY-PR-01-F-16 — Psicosocial (versión corta). */

export type EscalaFrecuencia =
  | 'siempre'
  | 'muchas_veces'
  | 'algunas_veces'
  | 'solo_alguna_vez'
  | 'nunca'
  | null;

export type EscalaPreocupacion =
  | 'muy_preocupado'
  | 'bastante_preocup'
  | 'mas_o_menos_preocup'
  | 'poco_preocup'
  | 'nada_preocup'
  | null;

export type OpcionTrabajoDomestico =
  | 'casi_todo'
  | 'mas_mitad'
  | 'aprox_mitad'
  | 'menos_mitad'
  | 'tareas_puntuales'
  | 'nada'
  | null;

export interface PreguntaPsicosocial {
  id: string;
  texto: string;
}

export const ESCALA_FRECUENCIA_LABELS: Array<{ key: EscalaFrecuencia extends null ? never : Exclude<EscalaFrecuencia, null>; label: string; short: string }> = [
  { key: 'siempre', label: 'Siempre', short: 'Siempre' },
  { key: 'muchas_veces', label: 'Muchas veces', short: 'Muchas veces' },
  { key: 'algunas_veces', label: 'Algunas veces', short: 'Algunas veces' },
  { key: 'solo_alguna_vez', label: 'Solo alguna vez', short: 'Solo alguna vez' },
  { key: 'nunca', label: 'Nunca', short: 'Nunca' },
];

export const ESCALA_PREOCUPACION_LABELS: Array<{
  key: Exclude<EscalaPreocupacion, null>;
  label: string;
  short: string;
}> = [
  { key: 'muy_preocupado', label: 'Muy preocupado', short: 'Muy preocup.' },
  { key: 'bastante_preocup', label: 'Bastante preocupado', short: 'Bastante preocup.' },
  { key: 'mas_o_menos_preocup', label: 'Más o menos preocupado', short: 'Más o menos preocup.' },
  { key: 'poco_preocup', label: 'Poco preocupado', short: 'Poco preocup.' },
  { key: 'nada_preocup', label: 'Nada preocupado', short: 'Nada preocup.' },
];

export const OPCIONES_TRABAJO_DOMESTICO: Array<{ key: Exclude<OpcionTrabajoDomestico, null>; label: string }> = [
  { key: 'casi_todo', label: 'Casi todo el trabajo' },
  { key: 'mas_mitad', label: 'Más de la mitad' },
  { key: 'aprox_mitad', label: 'Aproximadamente la mitad' },
  { key: 'menos_mitad', label: 'Menos de la mitad' },
  { key: 'tareas_puntuales', label: 'Sólo hago tareas muy puntuales' },
  { key: 'nada', label: 'Nada' },
];

export const APARTADO_1: PreguntaPsicosocial[] = [
  { id: 'a1_1', texto: '¿Tienes que trabajar muy rápido?' },
  {
    id: 'a1_2',
    texto: '¿La distribución de tareas es irregular y provoca que se te acumule el trabajo?',
  },
  { id: 'a1_3', texto: '¿Tiene tiempo de llevar al día tu trabajo?' },
  { id: 'a1_4', texto: '¿Te cuesta olvidar los problemas del trabajo?' },
  { id: 'a1_5', texto: '¿Tu trabajo, en general, es desgastador emocionalmente?' },
  { id: 'a1_6', texto: '¿Tu trabajo requiere que escondas tus emociones?' },
];

export const APARTADO_2: PreguntaPsicosocial[] = [
  { id: 'a2_1', texto: '¿Tienes influencia sobre la cantidad de trabajo que se te asigna?' },
  { id: 'a2_2', texto: '¿Se tiene en cuenta tu opinión cuando se te asignan tareas?' },
  { id: 'a2_3', texto: '¿Tienes influencia sobre el orden en el que realizas las tareas?' },
  { id: 'a2_4', texto: '¿Puedes decidir cuándo haces un descanso?' },
  {
    id: 'a2_5',
    texto:
      'Si tienes algún asunto personal o familiar, ¿puedes dejar tu puesto de trabajo al menos una hora sin tener que pedir un permiso especial?',
  },
  { id: 'a2_6', texto: '¿Tu trabajo requiere que tengas iniciativa?' },
  { id: 'a2_7', texto: '¿Tu trabajo permite que aprendas cosas nuevas?' },
  { id: 'a2_8', texto: '¿Te sientes comprometido con tu profesión?' },
  { id: 'a2_9', texto: '¿Tienen sentido tus tareas?' },
  { id: 'a2_10', texto: '¿Hablas con entusiasmo de tu empresa a otras personas?' },
];

export const APARTADO_3: PreguntaPsicosocial[] = [
  {
    id: 'a3_1',
    texto:
      '...por lo difícil que sería encontrar otro trabajo en el caso de que te quedaras en paro?',
  },
  { id: 'a3_2', texto: '...por si te cambian de tareas contra tu voluntad?' },
  {
    id: 'a3_3',
    texto:
      '...por si te cambian el horario (turno, días de la semana, horas de entrada y salida) contra tu voluntad?',
  },
  {
    id: 'a3_4',
    texto:
      '...por si te varían el salario (que no te actualicen, que te lo bajen, que introduzcan el salario variable, que te paguen en especie, etc.)?',
  },
];

export const APARTADO_4: PreguntaPsicosocial[] = [
  {
    id: 'a4_1',
    texto:
      '¿Sabes exactamente qué margen de autonomía (hacer las cosas según nuestro propio criterio) tienes en tu trabajo?',
  },
  { id: 'a4_2', texto: '¿Sabes exactamente qué tareas son de tu responsabilidad?' },
  {
    id: 'a4_3',
    texto: '¿En tu empresa se te informa con suficiente antelación los cambios que pueden afectar tu futuro?',
  },
  { id: 'a4_4', texto: '¿Recibes toda la información que necesitas para realizar bien tu trabajo?' },
  { id: 'a4_5', texto: '¿Recibes ayuda y apoyo de tus compañeras o compañeros?' },
  { id: 'a4_6', texto: '¿Recibes ayuda y apoyo de tu (jefe) inmediato o inmediato superior?' },
  { id: 'a4_7', texto: '¿Tu puesto de trabajo se encuentra aislado del de tus compañeros/as?' },
  { id: 'a4_8', texto: 'En el trabajo, ¿sientes que formas parte de un grupo?' },
  { id: 'a4_9', texto: '¿Tus actuales jefes inmediatos planifican bien el trabajo?' },
  {
    id: 'a4_10',
    texto: '¿Tus actuales jefes inmediatos se comunican bien con los trabajadores y trabajadoras?',
  },
];

export const APARTADO_5_DOMESTICO: PreguntaPsicosocial[] = [
  {
    id: 'a5_2',
    texto: 'Si faltas algún día de casa, ¿las tareas domésticas que realizas se quedan sin hacer?',
  },
  {
    id: 'a5_3',
    texto: 'Cuando estás en la empresa, ¿piensas en las tareas domésticas y familiares?',
  },
  {
    id: 'a5_4',
    texto: '¿Hay momentos en los que necesitarías estar en la empresa y en casa a la vez?',
  },
];

export const APARTADO_6: PreguntaPsicosocial[] = [
  { id: 'a6_1', texto: 'Mis superiores me dan el reconocimiento que merezco' },
  { id: 'a6_2', texto: 'En las situaciones difíciles en el trabajo recibo el apoyo necesario' },
  { id: 'a6_3', texto: 'En mi trabajo me tratan injustamente' },
  {
    id: 'a6_4',
    texto:
      'Si pienso en todo el trabajo y esfuerzo que he realizado, el reconocimiento que recibo en mi trabajo me parece adecuado',
  },
];

export function respuestasFrecuenciaVacias(ids: PreguntaPsicosocial[]): Record<string, EscalaFrecuencia> {
  const out: Record<string, EscalaFrecuencia> = {};
  for (const p of ids) out[p.id] = null;
  return out;
}

export function respuestasPreocupacionVacias(): Record<string, EscalaPreocupacion> {
  const out: Record<string, EscalaPreocupacion> = {};
  for (const p of APARTADO_3) out[p.id] = null;
  return out;
}

export function todasPreguntasFrecuencia(): PreguntaPsicosocial[] {
  return [...APARTADO_1, ...APARTADO_2, ...APARTADO_4, ...APARTADO_5_DOMESTICO, ...APARTADO_6];
}

export function catalogoPsicosocial() {
  return {
    escalaFrecuencia: ESCALA_FRECUENCIA_LABELS,
    escalaPreocupacion: ESCALA_PREOCUPACION_LABELS,
    opcionesTrabajoDomestico: OPCIONES_TRABAJO_DOMESTICO,
    apartado1: APARTADO_1,
    apartado2: APARTADO_2,
    apartado3: APARTADO_3,
    apartado4: APARTADO_4,
    apartado5Domestico: APARTADO_5_DOMESTICO,
    apartado6: APARTADO_6,
  };
}
