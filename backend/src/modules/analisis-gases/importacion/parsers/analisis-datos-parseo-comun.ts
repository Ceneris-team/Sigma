import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { cellText } from '../../../../common/excel/excel-parsing.util';

/**
 * Identidad de una lectura: qué gas midió qué equipo, cuándo y cuánto. El
 * usuario y las coordenadas quedan fuera a propósito, porque los cinco exports
 * de la misma jornada los escriben distinto — el mismo 20.8 %vol de las
 * 05:39:25 llega con User "3571044063", "Unassigned" y vacío, y con la
 * latitud a 5 o a 7 decimales. Metiéndolos en el hash, importar los cinco
 * archivos triplicaba cada lectura en vez de fusionarla.
 */
export function hashLectura(
  gas: string,
  equipo: string,
  fechaLocal: string,
  valor: number,
  unidad: string,
): string {
  return createHash('sha1')
    .update([gas, equipo, fechaLocal, valor, unidad].join('|'))
    .digest('hex');
}

/**
 * Número de serie del detector tal como se guarda. Lo usan los parsers que lo
 * leen del archivo y el catálogo de detectores al registrarlo.
 */
export function serieDetector(s: string): string {
  const serie = s.trim();
  if (
    !serie ||
    serie.length > 60 ||
    [...serie].some((c) => {
      const codigo = c.charCodeAt(0);
      return codigo <= 0x1f || codigo === 0x7f;
    })
  )
    throw new BadRequestException(
      'La serie del detector debe tener entre 1 y 60 caracteres, sin caracteres de control.',
    );
  return serie;
}

/**
 * La hora de cualquier export: "5:35", "05:35:12", "6:26 AM", "6:26PM".
 * Grupos: hora, minuto, segundo (opcional) y AM/PM (opcional). Cada parser le
 * antepone la fecha en el formato de su consola; la hora y el AM/PM se leen
 * siempre igual (`hora24`).
 */
export const HORA_EXPORT = String.raw`(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?`;

/** "12 AM" es medianoche y "12 PM" mediodía; sin AM/PM la hora ya es de 24 h. */
export function hora24(hora: string, periodo?: string): number {
  const h = Number(hora);
  const ampm = periodo?.toUpperCase();
  if (ampm === 'PM' && h < 12) return h + 12;
  if (ampm === 'AM' && h === 12) return 0;
  return h;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Arma `YYYY-MM-DDTHH:mm:ss` con los grupos de una fecha + `HORA_EXPORT`, o
 * `null` si el mes, el día o la hora no existen (13/45, 25:00). No comprueba
 * días por mes: un 31 de junio pasa aquí y lo rechaza PostgreSQL.
 */
export function fechaLocalValidada(
  anio: number,
  mes: number,
  dia: number,
  hora: string,
  minuto: string,
  segundo: string | undefined,
  periodo: string | undefined,
): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const h = hora24(hora, periodo);
  if (h > 23) return null;
  return `${anio}-${pad2(mes)}-${pad2(dia)}T${pad2(h)}:${minuto}:${segundo ?? '00'}`;
}

const FECHA_ISO = new RegExp(
  String.raw`^(\d{4})-(\d{2})-(\d{2})[ T]` + HORA_EXPORT + '$',
);

/**
 * Fecha/hora del export a `YYYY-MM-DDTHH:mm:ss` (wall-clock, sin zona).
 * exceljs entrega las celdas de fecha como Date construido en UTC a partir del
 * serial de Excel, así que los componentes UTC son la hora local del detector.
 * También acepta el texto "2026-09-09 06:26 AM" y un serial numérico.
 *
 * A diferencia de `fechaLocalValidada` no rechaza componentes imposibles: es
 * también el normalizador de los filtros de la pantalla, y ahí quien valida y
 * responde 400 es cada endpoint.
 */
export function parseFechaLocal(v: unknown): string | null {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())}T${pad2(v.getUTCHours())}:${pad2(v.getUTCMinutes())}:${pad2(v.getUTCSeconds())}`;
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    return parseFechaLocal(new Date(Math.round((v - 25569) * 86400 * 1000)));
  }
  const texto = cellText(v);
  const m = texto.match(FECHA_ISO);
  if (!m) return null;
  const h = hora24(m[4], m[7]);
  return `${m[1]}-${m[2]}-${m[3]}T${pad2(h)}:${m[5]}:${m[6] ?? '00'}`;
}

export function parseNumero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = cellText(v).replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
