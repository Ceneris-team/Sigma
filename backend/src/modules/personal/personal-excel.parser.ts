import * as ExcelJS from 'exceljs';

export interface FilaPersonalExcel {
  dni: string;
  nombresCompletos: string;
  cargo: string;
  area: string;
  subArea: string;
  codSap: string;
  fechaIngreso: string;
  proyecto: string;
  turno: string;
  grupo: string;
  grupo2: string;
  guardiaSap: string;
  frente: string;
}

function normalizarTexto(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cellText(v: unknown): string {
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

function indiceColumna(headers: string[], patrones: string[], desde = 0): number {
  for (let i = desde; i < headers.length; i++) {
    const h = headers[i];
    if (patrones.some((p) => h.includes(p))) return i;
  }
  return -1;
}

function extraerHeaders(row: ExcelJS.Row): string[] {
  const vals = row.values as unknown[];
  return vals.slice(1).map((c) => normalizarTexto(c));
}

/** Detecta la fila de encabezados (puede no ser la primera fila del libro). */
function encontrarFilaEncabezado(rows: ExcelJS.Row[]): number {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const headers = extraerHeaders(rows[i]);
    const idxDni = indiceColumna(headers, ['dni']);
    const idxNombres = indiceColumna(headers, ['nombres completos', 'nombre completo', 'nombres']);
    if (idxDni >= 0 && idxNombres >= 0) return i;
  }
  return 0;
}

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

function esFilaEncabezadoRepetida(dni: string, nombresCompletos: string): boolean {
  const d = normalizarTexto(dni);
  const n = normalizarTexto(nombresCompletos);
  return d === 'dni' || n === 'nombres completos' || n === 'nombre completo';
}

function parsearHoja(sheet: ExcelJS.Worksheet): FilaPersonalExcel[] {
  const rows: ExcelJS.Row[] = [];
  sheet.eachRow((row) => rows.push(row));
  if (rows.length < 2) return [];

  const headerRowIdx = encontrarFilaEncabezado(rows);
  const headers = extraerHeaders(rows[headerRowIdx]);

  const idxDni = indiceColumna(headers, ['dni']);
  if (idxDni < 0) return [];

  const idxNombres = indiceColumna(headers, ['nombres completos', 'nombre completo', 'nombres']);
  const idxCargo = indiceColumna(headers, ['cargo actualizado', 'cargo']);
  const idxFechaIngreso = indiceColumna(headers, ['fecha ingreso', 'fecha de ingreso']);
  const idxSubArea = indiceColumna(headers, ['sub area', 'subarea']);
  let idxArea = -1;
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (h === 'area' || (h.startsWith('area') && !h.includes('sub'))) {
      idxArea = i;
      break;
    }
  }
  const idxCodSap = indiceColumna(headers, ['cod sap', 'codigo sap']);
  const idxGuardia = indiceColumna(headers, ['guardia sap', 'guardia']);
  const idxFrente = indiceColumna(headers, ['frente']);
  const idxProyecto = indiceColumna(headers, ['proyecto']);
  const idxTurno = indiceColumna(headers, ['turno']);
  const idxGrupo = indiceColumna(headers, ['grupo']);
  const idxGrupo2 = idxGrupo >= 0 ? indiceColumna(headers, ['grupo'], idxGrupo + 1) : -1;

  const filas: FilaPersonalExcel[] = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);
    const dni = parseDniCelda(cells[idxDni]);
    if (!dni || dni.length < 7) continue;

    const nombresCompletos = idxNombres >= 0 ? cellText(cells[idxNombres]) : '';
    if (esFilaEncabezadoRepetida(dni, nombresCompletos)) continue;
    if (!nombresCompletos) continue;

    const grupo = idxGrupo >= 0 ? cellText(cells[idxGrupo]) : '';
    const grupo2 = idxGrupo2 >= 0 ? cellText(cells[idxGrupo2]) : '';

    filas.push({
      dni,
      nombresCompletos,
      cargo: idxCargo >= 0 ? cellText(cells[idxCargo]) : '',
      area: idxArea >= 0 ? cellText(cells[idxArea]) : '',
      subArea: idxSubArea >= 0 ? cellText(cells[idxSubArea]) : '',
      codSap: idxCodSap >= 0 ? cellText(cells[idxCodSap]) : '',
      fechaIngreso: idxFechaIngreso >= 0 ? cellText(cells[idxFechaIngreso]) : '',
      proyecto: idxProyecto >= 0 ? cellText(cells[idxProyecto]) : '',
      turno: idxTurno >= 0 ? cellText(cells[idxTurno]) : '',
      grupo,
      grupo2,
      guardiaSap: idxGuardia >= 0 ? cellText(cells[idxGuardia]) : '',
      frente: idxFrente >= 0 ? cellText(cells[idxFrente]) : '',
    });
  }

  return filas;
}

export async function parsearExcelPersonal(buffer: Buffer | Uint8Array): Promise<FilaPersonalExcel[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);

  if (workbook.worksheets.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  const hojaActivos =
    workbook.getWorksheet('Activos') ??
    workbook.worksheets.find((s) => normalizarTexto(s.name).includes('activo')) ??
    workbook.worksheets[0];

  const filas = parsearHoja(hojaActivos);
  if (filas.length === 0) {
    throw new Error(
      'No se encontraron filas válidas. La hoja debe tener columnas DNI y Nombres Completos (p. ej. hoja «Activos»).',
    );
  }

  return filas;
}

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
