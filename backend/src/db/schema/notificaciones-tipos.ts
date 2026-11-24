export const EVENTOS_NOTIFICACION = [
  'calibracion',
  'emo',
  'ficha_observada',
  'ficha_aprobada',
  'ficha_excedencia',
] as const;
export const CANALES_NOTIFICACION = ['correo', 'push'] as const;

export type EventoNotificacion = (typeof EVENTOS_NOTIFICACION)[number];
export type CanalNotificacion = (typeof CANALES_NOTIFICACION)[number];
export type PlantillaNotificacion = { titulo: string; mensaje: string };
export type ReglaNotificacion = {
  canales: CanalNotificacion[];
  destinatarios: string[];
  autorFicha: boolean;
  plantillas: Record<CanalNotificacion, PlantillaNotificacion>;
};
export type ContextoNotificacion = {
  referencia: string;
  fecha?: string;
  autorId?: string | null;
  fichaId?: string;
};
export type EstadoEnvio =
  | 'pendiente'
  | 'en_proceso'
  | 'aceptado'
  | 'rebotado'
  | 'error'
  | 'omitido'
  | 'sin_confirmar';

const titulos: Record<EventoNotificacion, string> = {
  calibracion: 'Vencimiento de calibración',
  emo: 'Vencimiento de EMO',
  ficha_observada: 'Ficha observada',
  ficha_aprobada: 'Ficha aprobada',
  ficha_excedencia: 'Excedencia de LMP al aprobar',
};
const mensajes: Record<EventoNotificacion, string> = {
  calibracion: 'La calibración del equipo {{referencia}} vence el {{fecha}}.',
  emo: 'Hay un vencimiento de EMO el {{fecha}}. Consulta la plataforma de origen.',
  ficha_observada:
    'La ficha {{referencia}} fue observada. Consulta el detalle en SIGMA.',
  ficha_aprobada: 'La ficha {{referencia}} fue aprobada.',
  ficha_excedencia:
    'La ficha {{referencia}} fue aprobada con un resultado que incumple el límite configurado. Consulta el reporte de excedencias.',
};

export function reglaInicial(evento: EventoNotificacion): ReglaNotificacion {
  const plantilla = { titulo: titulos[evento], mensaje: mensajes[evento] };
  return {
    canales: ['ficha_observada', 'ficha_excedencia'].includes(evento)
      ? ['push']
      : [],
    destinatarios: [],
    autorFicha: evento.startsWith('ficha_'),
    plantillas: { correo: { ...plantilla }, push: { ...plantilla } },
  };
}

export function renderizarPlantilla(
  plantilla: PlantillaNotificacion,
  datos: Record<'organizacion' | 'referencia' | 'fecha', string>,
): PlantillaNotificacion {
  const render = (texto: string) =>
    texto.replace(
      /\{\{(organizacion|referencia|fecha)\}\}/g,
      (_, campo: keyof typeof datos) => datos[campo],
    );
  return {
    titulo: render(plantilla.titulo)
      .replace(/[\r\n]+/g, ' ')
      .slice(0, 180),
    mensaje: render(plantilla.mensaje),
  };
}
