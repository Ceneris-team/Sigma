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
  /** true cuando el formato (p. ej. datalogger multigás/COV) no incluye Device_Serial por diseño. */
  omitirValidacionSerie?: boolean;
}

function parseNumero(raw: string): number | null {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/**
 * Detecta el export del dosímetro SIGMA 703+: tiene sección "Time History"
 * con cabecera que incluye las columnas "Time" y "Leq" (no depende de un
 * orden fijo ni de ausencia de espacios/comas finales).
 */
function esFormatoSigmaConHistorial(contenido: string): boolean {
  const lineas = contenido.split(/\r?\n/);
  let enTimeHistory = false;
  for (const raw of lineas) {
    const linea = raw.trim();
    if (!linea) continue;

    if (/^time history$/i.test(linea)) {
      enTimeHistory = true;
      continue;
    }

    if (enTimeHistory) {
      const cols = linea.split(',').map((c) => c.trim().toLowerCase());
      const tieneTime = cols.some((c) => c === 'time');
      const tieneLeq = cols.some((c) => c === 'leq' || c.startsWith('leq'));
      if (tieneTime && tieneLeq) return true;
      // Si la línea siguiente no es un encabezado de columnas, salimos de la sección.
      if (!/^[a-z]/i.test(linea)) enTimeHistory = false;
    }
  }
  return false;
}

/**
 * Parsea el export SIGMA 703+ que incluye "Time History" con lecturas por
 * segundo. Extrae resumen de la sección "Results" y agrega la serie temporal
 * a partir de la sección "Time History", ubicando las columnas "Time" y
 * "Leq" por nombre en el encabezado y promediando las lecturas a intervalos
 * de 1 minuto para no generar decenas de miles de puntos.
 */
function parsearContenidoSigma(contenido: string): DatosEquipoExtraidos {
  const lineas = contenido.split(/\r?\n/).map((l) => l.trim());

  let deviceSerial: string | null = null;
  let valorMin: number | null = null;
  let valorMax: number | null = null;
  let valorPico: number | null = null;
  let valorTwa: number | null = null;
  let limitePermisible: number | null = null;

  let seccion = '';
  let horaBase: number | null = null;
  const lecturasPorMinuto = new Map<number, number[]>();

  let idxTime: number | null = null;
  let idxLeq: number | null = null;

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    const cols = linea.split(',').map((c) => c.trim());

    if (cols.length === 1 && cols[0].length > 0 && !/^\d/.test(cols[0])) {
      seccion = cols[0].toLowerCase();
      idxTime = null;
      idxLeq = null;
      continue;
    }

    if (seccion === 'time history') {
      // La primera línea con datos después del título de sección es el encabezado.
      if (idxTime === null && idxLeq === null) {
        if (cols.length < 2) continue;
        const header = cols.map((c) => c.toLowerCase());
        idxTime = header.findIndex((c) => c === 'time');
        idxLeq = header.findIndex((c) => c === 'leq' || c.startsWith('leq'));
        continue;
      }

      if (idxTime === null || idxLeq === null || idxTime < 0 || idxLeq < 0 || cols.length <= Math.max(idxTime, idxLeq)) continue;

      const hora = cols[idxTime];
      const leq = parseNumero(cols[idxLeq]);
      if (!hora || leq === null) continue;

      const segs = horaASegundos(hora);
      if (segs === null) continue;
      if (horaBase === null) horaBase = segs;

      let delta = segs - horaBase;
      if (delta < 0) delta += 24 * 3600;
      const minuto = Math.floor(delta / 60);

      const arr = lecturasPorMinuto.get(minuto);
      if (arr) arr.push(leq);
      else lecturasPorMinuto.set(minuto, [leq]);
      continue;
    }

    if (cols.length < 2) continue;
    const key = cols[0].toLowerCase();

    if (key === 'serial number') {
      deviceSerial = cols[1];
      continue;
    }
    if (key === 'lmin') { valorMin = parseNumero(cols[1]); continue; }
    if (key === 'lmax') { valorMax = parseNumero(cols[1]); continue; }
    if (key === 'lpeak') { valorPico = parseNumero(cols[1]); continue; }
    if (key === 'twa') { valorTwa = parseNumero(cols[1]); continue; }
    if (key === 'criterion' && limitePermisible === null) {
      limitePermisible = parseNumero(cols[1]);
      continue;
    }
  }

  const serieTemporal: PuntoExposicion[] = [];
  for (const [minuto, valores] of [...lecturasPorMinuto.entries()].sort((a, b) => a[0] - b[0])) {
    const promedio = valores.reduce((s, v) => s + v, 0) / valores.length;
    serieTemporal.push({ minuto, nivel: Math.round(promedio * 10) / 10 });
  }

  return {
    deviceSerial,
    unidad: 'dB(A)',
    limitePermisible,
    valorMin,
    valorMax,
    valorPico,
    valorTwa,
    serieTemporal,
  };
}

function horaASegundos(hora: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(hora.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
}

function parsearContenidoCsv(contenido: string): DatosEquipoExtraidos {
  if (esFormatoSigmaConHistorial(contenido)) {
    return parsearContenidoSigma(contenido);
  }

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

    if (key === 'device_serial' || key === 'serial number') {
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
    else if (param === 'leq_twa_8h' || param === 'lex_8h' || param === 'twa') valorTwa = val;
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

function limpiarCeldaMultigas(raw: string): string {
  return raw.replace(/^"+|"+$/g, '').trim();
}

/**
 * Detecta el export del datalogger multigás/COV: CSV separado por ";" cuya
 * primera línea no vacía empieza con "Date;Time" (p. ej. equipos TVOC/Ozono/
 * CO2 usados en fichas de Gases y COV). Formato distinto al export SIGMA
 * (que usa pares clave,valor con Device_Serial).
 */
function esFormatoMultigas(contenido: string): boolean {
  const primeraLinea = contenido.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  return /^date;time/i.test(primeraLinea.trim());
}

function minutosTranscurridosMultigas(
  hora: string,
  ampm: string,
  horaBase: { hora: string; ampm: string },
): number | null {
  const aSegundos = (h: string, ap: string): number | null => {
    const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(h.trim());
    if (!m) return null;
    let hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    const ss = parseInt(m[3], 10);
    const upper = ap.trim().toUpperCase();
    if (upper === 'PM' && hh !== 12) hh += 12;
    if (upper === 'AM' && hh === 12) hh = 0;
    return hh * 3600 + mm * 60 + ss;
  };
  const base = aSegundos(horaBase.hora, horaBase.ampm);
  const actual = aSegundos(hora, ampm);
  if (base === null || actual === null) return null;
  const delta = actual >= base ? actual - base : actual + 24 * 3600 - base;
  return delta / 60;
}

/**
 * Parsea el export del datalogger multigás/COV (CSV separado por ";",
 * columnas Date;Time;AM/PM;TVOC;...). Usa la columna TVOC (índice 3, ppm)
 * como parámetro principal para la serie temporal y el resumen min/max/TWA.
 * No incluye Device_Serial — se omite la validación de N° de serie.
 */
function parsearContenidoMultigas(contenido: string): DatosEquipoExtraidos {
  const lineas = contenido
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lineas.length < 2) {
    throw new Error('El archivo no contiene lecturas.');
  }

  const filas = lineas.slice(1).map((l) => l.split(';').map(limpiarCeldaMultigas));

  const serieTemporal: PuntoExposicion[] = [];
  const tvocValores: number[] = [];
  let promedioExplicito: number | null = null;
  let horaBase: { hora: string; ampm: string } | null = null;

  for (const cols of filas) {
    const fecha = cols[0];
    const hora = cols[1];
    const ampm = cols[2];
    const tvoc = parseNumero(cols[3] ?? '');

    if (!fecha && tvoc !== null) {
      // Fila de resumen del propio equipo (sin fecha), suele traer el promedio.
      promedioExplicito = tvoc;
      continue;
    }
    if (!fecha || !hora || !ampm || tvoc === null) continue;

    if (!horaBase) horaBase = { hora, ampm };
    const minuto = minutosTranscurridosMultigas(hora, ampm, horaBase);
    if (minuto !== null) serieTemporal.push({ minuto, nivel: tvoc });
    tvocValores.push(tvoc);
  }

  if (tvocValores.length === 0 && promedioExplicito === null) {
    throw new Error('No se reconocieron lecturas de TVOC en el archivo.');
  }

  const valorMin = tvocValores.length > 0 ? Math.min(...tvocValores) : promedioExplicito;
  const valorMax = tvocValores.length > 0 ? Math.max(...tvocValores) : promedioExplicito;
  const valorPico = valorMax;
  const valorTwa =
    promedioExplicito ??
    (tvocValores.length > 0 ? tvocValores.reduce((a, b) => a + b, 0) / tvocValores.length : null);

  return {
    deviceSerial: null,
    unidad: 'ppm',
    limitePermisible: null,
    valorMin,
    valorMax,
    valorPico,
    valorTwa,
    serieTemporal,
    omitirValidacionSerie: true,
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
    return esFormatoMultigas(contenido) ? parsearContenidoMultigas(contenido) : parsearContenidoCsv(contenido);
  }

  if (ext === 'csv' || ext === 'txt') {
    const contenido = readFileSync(filePath, 'utf-8');
    return esFormatoMultigas(contenido) ? parsearContenidoMultigas(contenido) : parsearContenidoCsv(contenido);
  }

  throw new Error(
    `Formato "${formato ?? 'desconocido'}" no soportado. Use CSV, TXT o XLSX.`,
  );
}
