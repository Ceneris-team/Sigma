import * as ExcelJS from 'exceljs';

export interface FilaSedeExcel {
  nombre: string;
  headcount?: number;
  diasTraslado?: number;
  diasInduccion?: number;
  anioMes?: string;
}

export interface HojaSedeExcel {
  anioMes: string;
  filas: FilaSedeExcel[];
}

const MESES_NOMBRE: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10,
  noviembre: 11, diciembre: 12,
};

function normalizarTexto(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseNumeroOpcional(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const s = String(v).trim().toLowerCase();
  if (s === 'x' || s === '-' || s === 'n/a' || s === 'na') return undefined;
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n);
}

export function parseAnioMesDesdeTexto(texto: string): string | null {
  const t = normalizarTexto(texto);
  if (!t) return null;

  const iso = t.match(/^(\d{4})-(\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}`;
  }

  const inv = t.match(/^(\d{1,2})-(\d{4})$/);
  if (inv) {
    return `${inv[2]}-${String(Number(inv[1])).padStart(2, '0')}`;
  }

  for (const [nombre, num] of Object.entries(MESES_NOMBRE)) {
    const re = new RegExp(`${nombre}\\s*(\\d{4})|(\\d{4})\\s*${nombre}`);
    const m = t.match(re);
    if (m) {
      const anio = m[1] ?? m[2];
      return `${anio}-${String(num).padStart(2, '0')}`;
    }
  }

  return null;
}

function indiceColumna(headers: string[], patrones: string[]): number {
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (patrones.some((p) => h.includes(p))) return i;
  }
  return -1;
}

function parsearHoja(sheet: ExcelJS.Worksheet, anioMesFallback: string | null): HojaSedeExcel | null {
  const rows: ExcelJS.Row[] = [];
  sheet.eachRow((row) => rows.push(row));
  if (rows.length < 2) return null;

  const headerCells = rows[0].values as unknown[];
  const headers = headerCells.slice(1).map((c) => normalizarTexto(c));

  const idxNombre = indiceColumna(headers, ['nombre de la sede', 'nombre sede', 'sede', 'nombre']);
  const idxHeadcount = indiceColumna(headers, ['headcount']);
  const idxInduccion = indiceColumna(headers, ['dias de induccion', 'dias induccion', 'induccion']);
  const idxTraslado = indiceColumna(headers, ['dias de traslado', 'dias traslado', 'traslado']);
  const idxMes = indiceColumna(headers, ['anio mes', 'ano mes', 'mes', 'periodo']);

  if (idxNombre < 0) return null;

  const anioMesHoja = parseAnioMesDesdeTexto(sheet.name) ?? anioMesFallback;
  const filas: FilaSedeExcel[] = [];

  for (let r = 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);
    const nombreRaw = cells[idxNombre];
    const nombre = String(nombreRaw ?? '').trim();
    if (!nombre || normalizarTexto(nombre) === 'nombre de la sede') continue;

    const mesFila = idxMes >= 0
      ? parseAnioMesDesdeTexto(String(cells[idxMes] ?? ''))
      : null;

    filas.push({
      nombre: nombre.toUpperCase(),
      headcount: idxHeadcount >= 0 ? parseNumeroOpcional(cells[idxHeadcount]) : undefined,
      diasTraslado: idxTraslado >= 0 ? parseNumeroOpcional(cells[idxTraslado]) : undefined,
      diasInduccion: idxInduccion >= 0 ? parseNumeroOpcional(cells[idxInduccion]) : undefined,
      anioMes: mesFila ?? anioMesHoja ?? undefined,
    });
  }

  if (filas.length === 0) return null;

  const anioMes = filas.find((f) => f.anioMes)?.anioMes ?? anioMesHoja;
  if (!anioMes) return null;

  return { anioMes, filas };
}

export async function parsearExcelSedes(
  buffer: Buffer | Uint8Array,
  anioMesDefault?: string,
): Promise<HojaSedeExcel[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);

  if (workbook.worksheets.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  const fallback = anioMesDefault ? parseAnioMesDesdeTexto(anioMesDefault) : null;
  const hojas: HojaSedeExcel[] = [];

  for (const sheet of workbook.worksheets) {
    const parsed = parsearHoja(sheet, fallback);
    if (parsed) hojas.push(parsed);
  }

  if (hojas.length === 0) {
    throw new Error(
      'No se encontraron datos válidos. Usa columnas: Nombre de la sede, Headcount, Días de inducción, Días de traslado. ' +
      'Cada hoja puede nombrarse como YYYY-MM o incluir columna Mes.',
    );
  }

  return hojas;
}

export interface FilaMesSedeExcel {
  anioMes: string;
  headcount?: number;
  diasTraslado?: number;
  diasInduccion?: number;
}

function parsearHojaSedeIndividual(
  sheet: ExcelJS.Worksheet,
  anioMesFallback: string | null,
): FilaMesSedeExcel[] {
  const rows: ExcelJS.Row[] = [];
  sheet.eachRow((row) => rows.push(row));
  if (rows.length < 1) return [];

  const anioMesHoja = parseAnioMesDesdeTexto(sheet.name) ?? anioMesFallback;
  const result: FilaMesSedeExcel[] = [];

  if (rows.length === 1 && anioMesHoja) {
    const vals = rows[0].values as unknown[];
    const cells = vals.slice(1);
    if (cells.length >= 3) {
      result.push({
        anioMes: anioMesHoja,
        headcount: parseNumeroOpcional(cells[0]),
        diasInduccion: parseNumeroOpcional(cells[1]),
        diasTraslado: parseNumeroOpcional(cells[2]),
      });
      return result.filter((f) => f.headcount !== undefined || f.diasTraslado !== undefined || f.diasInduccion !== undefined);
    }
  }

  if (rows.length < 2) return [];

  const headerCells = rows[0].values as unknown[];
  const headers = headerCells.slice(1).map((c) => normalizarTexto(c));
  const idxMes = indiceColumna(headers, ['anio mes', 'ano mes', 'mes', 'periodo']);
  const idxHeadcount = indiceColumna(headers, ['headcount']);
  const idxInduccion = indiceColumna(headers, ['dias de induccion', 'dias induccion', 'induccion']);
  const idxTraslado = indiceColumna(headers, ['dias de traslado', 'dias traslado', 'traslado']);

  const tieneMes = idxMes >= 0;
  const tieneValores = idxHeadcount >= 0 || idxInduccion >= 0 || idxTraslado >= 0;
  if (!tieneMes && !tieneValores && !anioMesHoja) return [];

  for (let r = 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);
    const mes = (idxMes >= 0 ? parseAnioMesDesdeTexto(String(cells[idxMes] ?? '')) : null) ?? anioMesHoja;
    if (!mes) continue;

    const fila: FilaMesSedeExcel = {
      anioMes: mes,
      headcount: idxHeadcount >= 0 ? parseNumeroOpcional(cells[idxHeadcount]) : undefined,
      diasInduccion: idxInduccion >= 0 ? parseNumeroOpcional(cells[idxInduccion]) : undefined,
      diasTraslado: idxTraslado >= 0 ? parseNumeroOpcional(cells[idxTraslado]) : undefined,
    };

    if (fila.headcount !== undefined || fila.diasTraslado !== undefined || fila.diasInduccion !== undefined) {
      result.push(fila);
    }
  }

  return result;
}

/** Excel de una sola sede: hojas YYYY-MM o tabla Mes | Headcount | Inducción | Traslado */
export async function parsearExcelSedeIndividual(
  buffer: Buffer | Uint8Array,
  anioMesDefault?: string,
): Promise<FilaMesSedeExcel[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);

  if (workbook.worksheets.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  const fallback = anioMesDefault ? parseAnioMesDesdeTexto(anioMesDefault) : null;
  const filas: FilaMesSedeExcel[] = [];

  for (const sheet of workbook.worksheets) {
    filas.push(...parsearHojaSedeIndividual(sheet, fallback));
  }

  if (filas.length === 0) {
    throw new Error(
      'No se encontraron datos. Usa hojas nombradas YYYY-MM o columnas: Mes, Headcount, Días de inducción, Días de traslado.',
    );
  }

  return filas;
}
