import * as ExcelJS from 'exceljs';

/** Normaliza texto para comparaciones de encabezados: minúsculas, sin tildes, sin espacios extra. */
export function normalizarTexto(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
    .toLowerCase()
    .trim();
}

/** Extrae el texto de una celda de Excel (texto plano, fechas, fórmulas, rich text, números seriales). */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return v.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  if (typeof v === 'object' && v !== null) {
    if ('richText' in v) {
      return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('').trim();
    }
    if ('result' in v) {
      return cellText((v as { result: unknown }).result);
    }
    if ('text' in v) {
      return String((v as { text: string }).text).trim();
    }
  }
  if (typeof v === 'number' && v > 30000 && v < 60000) {
    const d = new Date((v - 25569) * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
  }
  return String(v).trim();
}

/** DNI desde celda Excel (número, texto, notación científica, ceros a la izquierda). */
export function parseDniCelda(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    return String(Math.trunc(v)).padStart(8, '0').slice(0, 15);
  }
  const raw = cellText(v).replace(/\s/g, '');
  if (/e\+/i.test(raw)) {
    const n = Number(raw);
    if (Number.isFinite(n)) return String(Math.trunc(n)).padStart(8, '0').slice(0, 15);
  }
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length >= 7 && digits.length <= 8) return digits.padStart(8, '0');
  return digits.slice(0, 15);
}

/** Busca el índice de la primera columna cuyo encabezado (normalizado) contenga alguno de los patrones. */
export function indiceColumna(headers: string[], patrones: string[], desde = 0): number {
  for (let i = desde; i < headers.length; i++) {
    const h = headers[i];
    if (patrones.some((p) => h.includes(p))) return i;
  }
  return -1;
}

/** Extrae y normaliza los encabezados de una fila de Excel. */
export function extraerHeaders(row: ExcelJS.Row): string[] {
  const vals = row.values as unknown[];
  return vals.slice(1).map((c) => normalizarTexto(c));
}

/** Divide "APELLIDOS Y NOMBRES" / "NOMBRES COMPLETOS" en nombres y apellidos. */
export function parseNombresCompletos(full: string): { nombres: string; apellidos: string } {
  const trimmed = full.trim();
  if (!trimmed) return { nombres: '', apellidos: '' };
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx >= 0) {
    return {
      apellidos: trimmed.slice(0, commaIdx).trim(),
      nombres: trimmed.slice(commaIdx + 1).trim(),
    };
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 3) {
    return {
      apellidos: parts.slice(0, 2).join(' '),
      nombres: parts.slice(2).join(' '),
    };
  }
  if (parts.length === 2) {
    return { apellidos: parts[0], nombres: parts[1] };
  }
  return { nombres: trimmed, apellidos: '' };
}

/** Convierte una fecha de ingreso en texto (DD/MM/YYYY, YYYY-MM-DD, etc.) al formato de fecha de la BD. */
export function parseFechaIngresoDb(texto: string): string | null {
  const s = texto.trim();
  if (!s) return null;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s.includes('T') ? s : `${s}T12:00:00`);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}
