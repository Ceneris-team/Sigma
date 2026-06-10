import { readFileSync } from 'fs';
import ExcelJS from 'exceljs';

export interface PuntoExposicion {
  minuto: number;
  nivel: number;
}

export interface DatosEquipoExtraidos {
  deviceSerial: string | null;
  unidad: string;
  limitePermisible: number | null;
  valorMin: number | null;
  valorMax: number | null;
  valorPico: number | null;
  valorTwa: number | null;
  serieTemporal: PuntoExposicion[];
}

function parseNumero(raw: string): number | null {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function parsearContenidoCsv(contenido: string): DatosEquipoExtraidos {
  const lineas = contenido
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  let deviceSerial: string | null = null;
  let unidad = 'dB(A)';
  let limitePermisible: number | null = null;
  let valorMin: number | null = null;
  let valorMax: number | null = null;
  let valorPico: number | null = null;
  let valorTwa: number | null = null;
  const serieTemporal: PuntoExposicion[] = [];

  let enSerieTemporal = false;

  for (const linea of lineas) {
    const cols = linea.split(',').map((c) => c.trim());
    if (cols.length < 2) continue;

    const [k, v] = cols;
    const key = k.toLowerCase();

    if (key === 'device_serial') {
      deviceSerial = v;
      enSerieTemporal = false;
      continue;
    }
    if (key === 'unit' && cols[1]) {
      unidad = cols[1];
      continue;
    }
    if (key === 'limit_permisible') {
      limitePermisible = parseNumero(v);
      continue;
    }

    if (key === 'parameter' && cols[1]?.toLowerCase() === 'value') {
      enSerieTemporal = false;
      continue;
    }

    if (key === 'time_minutes' && cols[1]?.toLowerCase() === 'level_dba') {
      enSerieTemporal = true;
      continue;
    }

    if (enSerieTemporal) {
      const minuto = parseNumero(k);
      const nivel = parseNumero(v);
      if (minuto !== null && nivel !== null) {
        serieTemporal.push({ minuto, nivel });
      }
      continue;
    }

    const param = k.toLowerCase();
    const val = parseNumero(cols[1]);
    if (val === null) continue;

    if (param === 'lmin') valorMin = val;
    else if (param === 'lmax') valorMax = val;
    else if (param === 'lpeak') valorPico = val;
    else if (param === 'leq_twa_8h' || param === 'lex_8h') valorTwa = val;
  }

  if (valorMin === null && valorMax === null && valorTwa === null && serieTemporal.length === 0) {
    throw new Error('No se encontraron parámetros reconocibles (Lmin, Lmax, Lpeak, TWA o serie temporal).');
  }

  if (valorMin === null && serieTemporal.length > 0) {
    valorMin = Math.min(...serieTemporal.map((p) => p.nivel));
  }
  if (valorMax === null && serieTemporal.length > 0) {
    valorMax = Math.max(...serieTemporal.map((p) => p.nivel));
  }
  if (valorPico === null && serieTemporal.length > 0) {
    valorPico = Math.max(...serieTemporal.map((p) => p.nivel));
  }

  return {
    deviceSerial,
    unidad,
    limitePermisible,
    valorMin,
    valorMax,
    valorPico,
    valorTwa,
    serieTemporal,
  };
}

async function leerXlsxComoCsv(filePath: string): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  const lineas: string[] = [];
  sheet.eachRow((row) => {
    const raw = row.values as (string | number | Date | undefined)[];
    const cells = raw.slice(1).map((c) => {
      if (c === null || c === undefined) return '';
      if (c instanceof Date) return c.toISOString();
      return String(c).trim();
    });
    if (cells.some((c) => c !== '')) {
      lineas.push(cells.join(','));
    }
  });

  if (!lineas.length) {
    throw new Error('El archivo Excel está vacío o no tiene datos legibles.');
  }

  return lineas.join('\n');
}

/** Parsea CSV, TXT o XLSX estilo export SIGMA */
export async function parsearArchivoEquipo(
  filePath: string,
  formato: string | null,
): Promise<DatosEquipoExtraidos> {
  const ext = (formato ?? '').toLowerCase();

  if (ext === 'xlsx' || ext === 'xls') {
    const contenido = await leerXlsxComoCsv(filePath);
    return parsearContenidoCsv(contenido);
  }

  if (ext === 'csv' || ext === 'txt') {
    const contenido = readFileSync(filePath, 'utf-8');
    return parsearContenidoCsv(contenido);
  }

  throw new Error(
    `Formato "${formato ?? 'desconocido'}" no soportado. Use CSV, TXT o XLSX.`,
  );
}
