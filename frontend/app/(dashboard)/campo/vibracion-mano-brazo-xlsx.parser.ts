import * as XLSX from 'xlsx';

export interface PuntoSerieTemporalVibracion {
  minuto: number;
  sum: number;
  x: number | null;
  y: number | null;
  z: number | null;
}

export interface PuntoPerfilMagnitud {
  metrica: string;
  unidad: string;
  x: number | null;
  y: number | null;
  z: number | null;
  sum: number | null;
}

export interface PuntoCalibracionVibracion {
  etiqueta: string;
  fecha: string | null;
  hora: string | null;
  referencia: number | null;
  rmsX: number | null;
  rmsY: number | null;
  rmsZ: number | null;
  unidad: string | null;
}

export interface VibracionManoBrazoXlsxDatos {
  horaInicio: string | null;
  horaFin: string | null;
  coefX: number | null;
  coefY: number | null;
  coefZ: number | null;
  aeqX: number | null;
  aeqY: number | null;
  aeqZ: number | null;
  aeqT: number | null;
  numeroSerieEquipo: string | null;
  modeloEquipo: string | null;
  calibracion: PuntoCalibracionVibracion[];
  serieTemporal: PuntoSerieTemporalVibracion[];
  perfilMagnitudes: PuntoPerfilMagnitud[];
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

/**
 * La hoja "Resumen" no siempre trae una serie minuto a minuto (la hoja
 * "Historia del tiempo" puede tener una sola fila si el equipo no exportó
 * el detalle temporal). En ese caso, esta tabla de magnitudes por eje
 * (aRMS, MTVV, aPEAK, aMIN, A(1), A(2), A(4), A(8)...) es la única fuente
 * con varios puntos reales por eje (x/y/z/Sum) que permite trazar una curva
 * en vez de un único punto.
 */
function parsePerfilMagnitudes(filas: unknown[][]): PuntoPerfilMagnitud[] {
  const idxHeader = filas.findIndex(
    (f) => Array.isArray(f) && f[1] === 'x' && f[2] === 'y' && f[3] === 'z' && f[4] === 'Sum',
  );
  if (idxHeader < 0) return [];

  const perfil: PuntoPerfilMagnitud[] = [];
  for (let i = idxHeader + 1; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila) || fila.length === 0 || !fila[0]) break;
    const metrica = extraerTexto(fila[0]);
    if (!metrica) break;
    perfil.push({
      metrica,
      unidad: extraerTexto(fila[5]),
      x: parseNumero(fila[1]),
      y: parseNumero(fila[2]),
      z: parseNumero(fila[3]),
      sum: parseNumero(fila[4]),
    });
  }
  return perfil;
}

/**
 * Bloque "Datos de Chequeo de Calibracion" (verificación del vibrómetro
 * antes/después de la medición): encabezado fijo Fecha/Hora/Referencia/x
 * RMS/y RMS/z RMS/Unidades, con una fila por chequeo ("Antes Medicion",
 * "Despues Medicion"...). Se captura para registro interno, no se muestra
 * en el formulario.
 */
function parseCalibracion(filas: unknown[][]): PuntoCalibracionVibracion[] {
  const idxHeader = filas.findIndex(
    (f) =>
      Array.isArray(f) &&
      normalizarClave(extraerTexto(f[1])) === 'fecha' &&
      normalizarClave(extraerTexto(f[2])) === 'hora',
  );
  if (idxHeader < 0) return [];

  const calibraciones: PuntoCalibracionVibracion[] = [];
  for (let i = idxHeader + 1; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila) || fila.length === 0 || !fila[0]) break;
    const etiqueta = extraerTexto(fila[0]);
    if (!etiqueta) break;
    calibraciones.push({
      etiqueta,
      fecha: extraerTexto(fila[1]) || null,
      hora: extraerTexto(fila[2]) || null,
      referencia: parseNumero(fila[3]),
      rmsX: parseNumero(fila[4]),
      rmsY: parseNumero(fila[5]),
      rmsZ: parseNumero(fila[6]),
      unidad: extraerTexto(fila[7]) || null,
    });
  }
  return calibraciones;
}

function parseResumen(wb: XLSX.WorkBook): Omit<VibracionManoBrazoXlsxDatos, 'serieTemporal'> {
  const ws = wb.Sheets['Resumen'];
  if (!ws) throw new Error('No se encontró la hoja "Resumen" en el Excel.');

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  const perfilMagnitudes = parsePerfilMagnitudes(filas);
  const calibracion = parseCalibracion(filas);

  let horaInicio: string | null = null;
  let duracionMin: number | null = null;
  let coefX: number | null = null;
  let coefY: number | null = null;
  let coefZ: number | null = null;
  let aeqX: number | null = null;
  let aeqY: number | null = null;
  let aeqZ: number | null = null;
  let aeqT: number | null = null;
  let numeroSerieEquipo: string | null = null;
  let modeloEquipo: string | null = null;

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
    } else if (etiqueta === 'arms') {
      aeqX = parseNumero(fila[1]);
      aeqY = parseNumero(fila[2]);
      aeqZ = parseNumero(fila[3]);
      aeqT = parseNumero(fila[4]);
    } else if (etiqueta === 'numerodeserie') {
      numeroSerieEquipo = extraerTexto(fila[1]).trim() || null;
    } else if (etiqueta === 'modelo') {
      modeloEquipo = extraerTexto(fila[1]).trim() || null;
    }
  }

  const horaFin = horaInicio && duracionMin !== null ? sumarMinutos(horaInicio, duracionMin) : null;

  return {
    horaInicio,
    horaFin,
    coefX,
    coefY,
    coefZ,
    aeqX,
    aeqY,
    aeqZ,
    aeqT,
    numeroSerieEquipo,
    modeloEquipo,
    calibracion,
    perfilMagnitudes,
  };
}

function buscarIndiceColumna(encabezado: unknown[], clave: string): number {
  return encabezado.findIndex((h) => normalizarClave(extraerTexto(h)) === clave);
}

function parseHistoriaDelTiempo(wb: XLSX.WorkBook): PuntoSerieTemporalVibracion[] {
  const ws = wb.Sheets['Historia del tiempo'];
  if (!ws) return [];

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  if (filas.length < 2) return [];

  const encabezado = filas[0];
  if (!Array.isArray(encabezado)) return [];
  const idxSumRms = buscarIndiceColumna(encabezado, 'sumrms');
  if (idxSumRms < 0) return [];
  const idxXRms = buscarIndiceColumna(encabezado, 'xrms');
  const idxYRms = buscarIndiceColumna(encabezado, 'yrms');
  const idxZRms = buscarIndiceColumna(encabezado, 'zrms');
  const idxFecha = buscarIndiceColumna(encabezado, 'fecha');
  const idxHora = buscarIndiceColumna(encabezado, 'hora');

  const serie: PuntoSerieTemporalVibracion[] = [];
  let fechaBase: number | null = null;

  for (let i = 1; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila) || fila.length <= idxSumRms) continue;

    const sum = parseNumero(fila[idxSumRms]);
    if (sum === null) continue;

    let fecha: Date | null = null;
    const rawFecha = (idxHora >= 0 ? fila[idxHora] : undefined) ?? (idxFecha >= 0 ? fila[idxFecha] : undefined);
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
    serie.push({
      minuto,
      sum: Math.round(sum * 1000) / 1000,
      x: idxXRms >= 0 ? parseNumero(fila[idxXRms]) : null,
      y: idxYRms >= 0 ? parseNumero(fila[idxYRms]) : null,
      z: idxZRms >= 0 ? parseNumero(fila[idxZRms]) : null,
    });
  }

  return serie;
}

export function parsearXlsxVibracionManoBrazo(
  arrayBuffer: ArrayBuffer,
): VibracionManoBrazoXlsxDatos {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });

  const resumen = parseResumen(wb);
  const serieTemporal = parseHistoriaDelTiempo(wb);

  const { perfilMagnitudes, calibracion, ...resumenEscalar } = resumen;
  const tieneAlgunDato =
    Object.values(resumenEscalar).some((v) => v !== null) ||
    serieTemporal.length > 0 ||
    perfilMagnitudes.length > 0 ||
    calibracion.length > 0;

  if (!tieneAlgunDato) {
    throw new Error('No se reconocieron datos de vibración en el archivo Excel.');
  }

  return { ...resumen, serieTemporal };
}
