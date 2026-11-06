import { createHash } from 'node:crypto';
import { cellText } from '../../common/excel/excel-parsing.util';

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
 * Fecha/hora del export a `YYYY-MM-DDTHH:mm:ss` (wall-clock, sin zona).
 * exceljs entrega las celdas de fecha como Date construido en UTC a partir del
 * serial de Excel, así que los componentes UTC son la hora local del detector.
 * También acepta el texto "2026-09-09 06:26 AM" y un serial numérico.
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
  const m = texto.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/,
  );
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
