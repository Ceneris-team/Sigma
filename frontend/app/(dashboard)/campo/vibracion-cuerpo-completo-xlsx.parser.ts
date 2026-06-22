import * as XLSX from 'xlsx';

export interface PuntoSerieTemporalVibracion {
  minuto: number;
  nivel: number;
}

export interface VibracionCuerpoCompletoXlsxDatos {
  horaInicio: string | null;
  horaFin: string | null;
  coefX: number | null;
  coefY: number | null;
  coefZ: number | null;
  factorKX: number | null;
  factorKY: number | null;
  factorKZ: number | null;
  aeqX: number | null;
  aeqY: number | null;
  aeqZ: number | null;
  aeqV: number | null;
  vdv: number | null;
  mtvv: number | null;
  serieTemporal: PuntoSerieTemporalVibracion[];
}

function extraerTexto(celda: unknown): string {
  if (celda == null) return '';
  return String(celda);
}

function normalizarClave(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseNumero(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const limpio = raw.trim().replace(',', '.');
    if (!limpio) return null;
    const n = Number(limpio);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function horaDesdeTiempoInicio(raw: unknown): string | null {
  if (raw instanceof Date) {
    const h = raw.getUTCHours().toString().padStart(2, '0');
    const m = raw.getUTCMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  }
  if (typeof raw === 'string') {
    const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(raw.trim());
    if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  }
  return null;
}

function minutosDesdeDuracion(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2}):(\d{2})/.exec(raw.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + parseInt(m[3], 10) / 60;
}

function sumarMinutos(horaInicio: string, minutos: number): string {
  const mIni = /^(\d{1,2}):(\d{2})$/.exec(horaInicio.trim());
  if (!mIni) return horaInicio;
  const total = parseInt(mIni[1], 10) * 60 + parseInt(mIni[2], 10) + minutos;
  const totalMod = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(totalMod / 60);
  const min = Math.round(totalMod % 60);
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function parseResumen(wb: XLSX.WorkBook): Omit<VibracionCuerpoCompletoXlsxDatos, 'serieTemporal'> {
  const ws = wb.Sheets['Resumen'];
  if (!ws) throw new Error('No se encontró la hoja "Resumen" en el Excel.');

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });

  let horaInicio: string | null = null;
  let duracionMin: number | null = null;
  let coefX: number | null = null;
  let coefY: number | null = null;
  let coefZ: number | null = null;
  let factorKX: number | null = null;
  let factorKY: number | null = null;
  let factorKZ: number | null = null;
  let aeqX: number | null = null;
  let aeqY: number | null = null;
  let aeqZ: number | null = null;
  let aeqV: number | null = null;
  let vdv: number | null = null;
  let mtvv: number | null = null;

  for (const fila of filas) {
    if (!Array.isArray(fila) || fila.length < 2) continue;
    const etiqueta = normalizarClave(extraerTexto(fila[0]));

    if (etiqueta.includes('tiempodeinicio')) {
      horaInicio = horaDesdeTiempoInicio(fila[1]);
    } else if (etiqueta.includes('tiempodeejecucion')) {
      duracionMin = minutosDesdeDuracion(extraerTexto(fila[1]));
    } else if (etiqueta.includes('sensibilidad') && etiqueta.includes('mvms')) {
      coefX = parseNumero(fila[1]);
      coefY = parseNumero(fila[2]);
      coefZ = parseNumero(fila[3]);
    } else if (etiqueta === 'factoresk') {
      factorKX = parseNumero(fila[1]);
      factorKY = parseNumero(fila[2]);
      factorKZ = parseNumero(fila[3]);
    } else if (etiqueta === 'arms') {
      aeqX = parseNumero(fila[1]);
      aeqY = parseNumero(fila[2]);
      aeqZ = parseNumero(fila[3]);
      aeqV = parseNumero(fila[4]);
    } else if (etiqueta === 'vdv') {
      vdv = parseNumero(fila[4]);
    } else if (etiqueta === 'mtvv') {
      mtvv = parseNumero(fila[4]);
    }
  }

  const horaFin = horaInicio && duracionMin !== null ? sumarMinutos(horaInicio, duracionMin) : null;

  return {
    horaInicio,
    horaFin,
    coefX,
    coefY,
    coefZ,
    factorKX,
    factorKY,
    factorKZ,
    aeqX,
    aeqY,
    aeqZ,
    aeqV,
    vdv,
    mtvv,
  };
}

function parseHistoriaDelTiempo(wb: XLSX.WorkBook): PuntoSerieTemporalVibracion[] {
  const ws = wb.Sheets['Historia del tiempo'];
  if (!ws) return [];

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  if (filas.length < 2) return [];

  const encabezado = filas[0];
  if (!Array.isArray(encabezado)) return [];
  const idxSumRms = encabezado.findIndex((h) => normalizarClave(extraerTexto(h)) === 'sumrms');
  if (idxSumRms < 0) return [];

  const serie: PuntoSerieTemporalVibracion[] = [];
  let fechaBase: number | null = null;

  for (let i = 1; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila) || fila.length <= idxSumRms) continue;

    const nivel = parseNumero(fila[idxSumRms]);
    if (nivel === null) continue;

    let fecha: Date | null = null;
    const rawFecha = fila[1] ?? fila[0];
    if (rawFecha instanceof Date) {
      fecha = rawFecha;
    } else if (typeof rawFecha === 'string') {
      const d = new Date(rawFecha);
      if (!isNaN(d.getTime())) fecha = d;
    }
    if (!fecha) continue;

    const ts = fecha.getTime();
    if (fechaBase === null) fechaBase = ts;

    const minuto = Math.round(((ts - fechaBase) / 60000) * 100) / 100;
    serie.push({ minuto, nivel: Math.round(nivel * 1000) / 1000 });
  }

  return serie;
}

export function parsearXlsxVibracionCuerpoCompleto(
  arrayBuffer: ArrayBuffer,
): VibracionCuerpoCompletoXlsxDatos {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });

  const resumen = parseResumen(wb);
  const serieTemporal = parseHistoriaDelTiempo(wb);

  const tieneAlgunDato =
    Object.values(resumen).some((v) => v !== null) || serieTemporal.length > 0;

  if (!tieneAlgunDato) {
    throw new Error('No se reconocieron datos de vibración en el archivo Excel.');
  }

  return { ...resumen, serieTemporal };
}
