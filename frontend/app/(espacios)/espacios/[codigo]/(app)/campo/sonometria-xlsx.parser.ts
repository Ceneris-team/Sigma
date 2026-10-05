import * as XLSX from 'xlsx';

export interface PuntoSerieTemporal {
  minuto: number;
  nivel: number;
}

export interface PuntoEstadistica {
  nivel: number;
  conteo: number;
}

export interface PercentilLn {
  percentil: number;
  nivel: number;
}

export interface SonometriaXlsxDatos {
  leq: number | null;
  lMax: number | null;
  lMin: number | null;
  lPico: number | null;
  dosis: number | null;
  twa: number | null;
  horaInicio: string | null;
  horaFin: string | null;
  tasaCambio: string | null;
  ponderacion: string | null;
  respuesta: string | null;
  serieTemporal: PuntoSerieTemporal[];
  estadisticas: PuntoEstadistica[];
  percentiles: PercentilLn[];
}

function extraerTextoRichText(celda: unknown): string {
  if (celda == null) return '';
  if (typeof celda === 'string') return celda;
  if (typeof celda === 'number') return String(celda);
  if (typeof celda === 'object' && 'richText' in (celda as Record<string, unknown>)) {
    const rt = (celda as { richText: { text: string }[] }).richText;
    return rt.map((r) => r.text).join('');
  }
  return String(celda);
}

function normalizarEtiqueta(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9()]/g, '')
    .trim();
}

/**
 * Busca una hoja del workbook por nombre, tolerando variaciones de tilde/mayúsculas
 * (p.ej. "Estadisticas" vs "Estadísticas") que los exports del sonómetro pueden traer
 * según el idioma del software del fabricante.
 */
function buscarHoja(wb: XLSX.WorkBook, nombreObjetivo: string): XLSX.WorkSheet | undefined {
  const objetivo = normalizarEtiqueta(nombreObjetivo);
  const nombreReal = wb.SheetNames.find((n) => normalizarEtiqueta(n) === objetivo);
  return nombreReal ? wb.Sheets[nombreReal] : undefined;
}

function horaDesdeDate(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    const h = raw.getUTCHours().toString().padStart(2, '0');
    const m = raw.getUTCMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  }
  if (typeof raw === 'string') {
    const match = /(\d{1,2}):(\d{2})/.exec(raw);
    if (match) return `${match[1].padStart(2, '0')}:${match[2]}`;
    const d = new Date(raw);
    if (!isNaN(d.getTime())) {
      const h = d.getUTCHours().toString().padStart(2, '0');
      const m = d.getUTCMinutes().toString().padStart(2, '0');
      return `${h}:${m}`;
    }
  }
  return null;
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

function mapearRespuesta(raw: string): string | null {
  const n = normalizarEtiqueta(raw);
  if (n.includes('lento')) return 'Slow';
  if (n.includes('rapido')) return 'Fast';
  if (n.includes('impuls')) return 'Impulse';
  if (n.includes('slow')) return 'Slow';
  if (n.includes('fast')) return 'Fast';
  if (n.includes('impulse')) return 'Impulse';
  return null;
}

function mapearPonderacion(raw: string): string | null {
  const match = /^[ACZ]/i.exec(raw.trim());
  return match ? match[0].toUpperCase() : null;
}

function parseResumen(wb: XLSX.WorkBook): Omit<SonometriaXlsxDatos, 'serieTemporal' | 'estadisticas' | 'percentiles'> {
  const ws = buscarHoja(wb, 'Resumen');
  if (!ws) throw new Error('No se encontró la hoja "Resumen" en el Excel.');

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });

  let leq: number | null = null;
  let lMax: number | null = null;
  let lMin: number | null = null;
  let lPico: number | null = null;
  let dosis: number | null = null;
  let twa: number | null = null;
  let horaInicio: string | null = null;
  let horaFin: string | null = null;
  let tasaCambio: string | null = null;
  let ponderacion: string | null = null;
  let respuesta: string | null = null;

  for (const fila of filas) {
    if (!Array.isArray(fila) || fila.length < 2) continue;
    const etiqueta = normalizarEtiqueta(extraerTextoRichText(fila[0]));
    const val1 = fila[1];
    const val2 = fila.length > 2 ? fila[2] : null;
    const primerNum = (): number | null => {
      for (let c = 1; c < fila.length; c++) {
        const n = parseNumero(fila[c]);
        if (n !== null) return n;
      }
      return null;
    };

    if (etiqueta === 'inicio') horaInicio = horaDesdeDate(val1);
    else if (etiqueta === 'detener') horaFin = horaDesdeDate(val1);
    else if (etiqueta === 'laseq' || etiqueta === 'laeq') {
      leq = leq ?? parseNumero(val1);
    } else if (etiqueta === 'leq') {
      leq = leq ?? parseNumero(val1);
    } else if (etiqueta === 'lasmax') {
      lMax = primerNum();
    } else if (etiqueta === 'ls(max)') {
      lMax = lMax ?? parseNumero(val1);
    } else if (etiqueta === 'lasmin') {
      lMin = primerNum();
    } else if (etiqueta === 'ls(min)') {
      lMin = lMin ?? parseNumero(val1);
    } else if (etiqueta === 'lcpk(max)' || etiqueta === 'lcpkmax' || etiqueta === 'lpk(max)') {
      lPico = primerNum();
    } else if (etiqueta === 'dosis') {
      dosis = parseNumero(val1);
    } else if (etiqueta === 'twa(proyectado)' || etiqueta === 'twaproyectado') {
      twa = parseNumero(val1);
    } else if (etiqueta === 'twa(t)' && twa === null) {
      twa = parseNumero(val1);
    } else if (etiqueta === 'tipodecambio') {
      tasaCambio = tasaCambio ?? (parseNumero(val1) !== null ? String(parseNumero(val1)) : null);
    } else if (etiqueta === 'ponderacionrms') {
      ponderacion = ponderacion ?? mapearPonderacion(extraerTextoRichText(val1));
    } else if (etiqueta === 'detector') {
      respuesta = respuesta ?? mapearRespuesta(extraerTextoRichText(val1));
    }
  }

  return {
    leq,
    lMax,
    lMin,
    lPico,
    dosis,
    twa,
    horaInicio,
    horaFin,
    tasaCambio,
    ponderacion,
    respuesta,
  };
}

function parseHistoriaTiempo(wb: XLSX.WorkBook): PuntoSerieTemporal[] {
  const ws = buscarHoja(wb, 'Historia del tiempo');
  if (!ws) return [];

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  if (filas.length < 2) return [];

  const serie: PuntoSerieTemporal[] = [];
  let fechaBase: number | null = null;

  for (let i = 1; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila) || fila.length < 5) continue;

    const tipoRegistro = String(fila[1] ?? '').trim();
    if (tipoRegistro !== '') continue;

    const laseq = parseNumero(fila[4]);
    if (laseq === null) continue;

    let fecha: Date | null = null;
    const rawFecha = fila[2];
    if (rawFecha instanceof Date) {
      fecha = rawFecha;
    } else if (typeof rawFecha === 'string') {
      fecha = new Date(rawFecha);
      if (isNaN(fecha.getTime())) fecha = null;
    }

    if (!fecha) continue;

    const ts = fecha.getTime();
    if (fechaBase === null) fechaBase = ts;

    const minuto = Math.round(((ts - fechaBase) / 60000) * 100) / 100;
    serie.push({ minuto, nivel: Math.round(laseq * 10) / 10 });
  }

  return serie;
}

function parseEstadisticas(wb: XLSX.WorkBook): PuntoEstadistica[] {
  const ws = buscarHoja(wb, 'Estadisticas');
  if (!ws) return [];

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  const stats: PuntoEstadistica[] = [];

  for (let i = 2; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila) || fila.length < 2) continue;

    const nivel = parseNumero(fila[0]);
    const conteo = parseNumero(fila[1]);
    if (nivel === null || conteo === null || conteo === 0) continue;

    stats.push({ nivel, conteo: Math.round(conteo) });
  }

  return stats;
}

function computarPercentilesDesdEstadisticas(stats: PuntoEstadistica[]): PercentilLn[] {
  if (stats.length === 0) return [];
  const sorted = [...stats].sort((a, b) => b.nivel - a.nivel);
  const total = sorted.reduce((sum, p) => sum + p.conteo, 0);
  if (total === 0) return [];

  let acum = 0;
  const lnMap: { pctExcedido: number; nivel: number }[] = [];
  for (const p of sorted) {
    acum += p.conteo;
    lnMap.push({ pctExcedido: (acum / total) * 100, nivel: p.nivel });
  }

  const result: PercentilLn[] = [];
  for (let pct = 1; pct <= 99; pct++) {
    const entry = lnMap.find((e) => e.pctExcedido >= pct);
    if (entry) result.push({ percentil: pct, nivel: entry.nivel });
  }
  return result;
}

export function parsearXlsxSonometria(arrayBuffer: ArrayBuffer): SonometriaXlsxDatos {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });

  const resumen = parseResumen(wb);
  const serieTemporal = parseHistoriaTiempo(wb);
  const estadisticas = parseEstadisticas(wb);
  const percentiles = computarPercentilesDesdEstadisticas(estadisticas);

  const tieneAlgunDato =
    Object.values(resumen).some((v) => v !== null) ||
    serieTemporal.length > 0;

  if (!tieneAlgunDato) {
    throw new Error('No se reconocieron datos de sonometría en el archivo Excel.');
  }

  return { ...resumen, serieTemporal, estadisticas, percentiles };
}
