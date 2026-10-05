import * as XLSX from 'xlsx';
import type { GasesDatosExtraidos, LecturaGas, PuntoSerieTemporal, SerieGas } from './gases-data.parser';

/** Una lectura individual del export Excel de la plataforma del detector multigas. */
export interface LecturaGasXlsx {
  dispositivo: string;
  usuario: string | null;
  /** Fecha local del equipo en formato YYYY-MM-DD. */
  fecha: string;
  /** Minuto del día (fraccional) en hora local del equipo. */
  minutoDelDia: number;
  sensor: string;
  unidad: string;
  valor: number;
}

export interface DispositivoXlsx {
  id: string;
  usuario: string | null;
  total: number;
}

export interface FechaXlsx {
  fecha: string;
  total: number;
}

export interface GasesXlsxLecturas {
  lecturas: LecturaGasXlsx[];
  /** Equipos detectados en el archivo, ordenados de mayor a menor cantidad de lecturas. */
  dispositivos: DispositivoXlsx[];
}

/** Orden en que se listan los gases en la tabla de agentes evaluados. */
const ORDEN_GASES = ['O2', 'LEL', 'CO', 'H2S', 'CO2', 'NO2', 'NO', 'SO2', 'TVOC'];

function normalizarEtiqueta(raw: unknown): string {
  return String(raw ?? '')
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Convierte la celda Date/Time a fecha local + minuto del día. El export guarda la
 * hora ya convertida a la zona del equipo (columna "Time Zone"), así que se lee el
 * serial de Excel tal cual, sin desplazar por la zona horaria del navegador.
 */
function fechaHoraDesdeCelda(raw: unknown): { fecha: string; minutoDelDia: number } | null {
  if (raw == null || raw === '') return null;

  if (typeof raw === 'number') {
    const d = XLSX.SSF.parse_date_code(raw);
    if (!d) return null;
    return {
      fecha: `${d.y}-${pad2(d.m)}-${pad2(d.d)}`,
      minutoDelDia: d.H * 60 + d.M + d.S / 60,
    };
  }

  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return null;
    return {
      fecha: `${raw.getUTCFullYear()}-${pad2(raw.getUTCMonth() + 1)}-${pad2(raw.getUTCDate())}`,
      minutoDelDia: raw.getUTCHours() * 60 + raw.getUTCMinutes() + raw.getUTCSeconds() / 60,
    };
  }

  if (typeof raw === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(raw.trim());
    if (m) {
      let h = parseInt(m[4], 10);
      const ampm = (m[7] ?? '').toUpperCase();
      if (ampm === 'PM' && h !== 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      return {
        fecha: `${m[1]}-${m[2]}-${m[3]}`,
        minutoDelDia: h * 60 + parseInt(m[5], 10) + (m[6] ? parseInt(m[6], 10) / 60 : 0),
      };
    }
    const d = new Date(raw);
    if (!isNaN(d.getTime())) {
      return {
        fecha: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
        minutoDelDia: d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60,
      };
    }
  }

  return null;
}

function horaDesdeMinuto(minuto: number): string {
  const total = Math.floor(minuto) % (24 * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/**
 * Parsea el export Excel de la plataforma del detector multigas (una fila por
 * lectura con columnas Sensor Type, Date/Time, Device ID, Sensor Reading, Units…).
 * Solo lee y normaliza las filas; el resumen por equipo/fecha lo hace
 * `resumirLecturasGases`, porque un mismo archivo suele traer varios equipos y días.
 */
export function parsearXlsxGases(arrayBuffer: ArrayBuffer): GasesXlsxLecturas {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  const nombreHoja = wb.SheetNames[0];
  const ws = nombreHoja ? wb.Sheets[nombreHoja] : undefined;
  if (!ws) throw new Error('El archivo Excel no contiene hojas.');

  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });

  // El export puede traer filas vacías o un título antes de la cabecera.
  let idxCabecera = -1;
  const columnas: Record<string, number> = {};
  for (let i = 0; i < Math.min(filas.length, 20); i++) {
    const fila = filas[i];
    if (!Array.isArray(fila)) continue;
    const etiquetas = fila.map(normalizarEtiqueta);
    if (etiquetas.includes('sensortype') && etiquetas.includes('sensorreading')) {
      idxCabecera = i;
      etiquetas.forEach((et, c) => {
        if (et && columnas[et] === undefined) columnas[et] = c;
      });
      break;
    }
  }
  if (idxCabecera === -1) {
    throw new Error(
      'No se reconoció el formato del Excel: se esperaban las columnas "Sensor Type", "Date/Time", "Device ID" y "Sensor Reading".',
    );
  }

  const colSensor = columnas.sensortype;
  const colFecha = columnas.datetime;
  const colDispositivo = columnas.deviceid;
  const colValor = columnas.sensorreading;
  const colUnidad = columnas.units;
  const colUsuario = columnas.user;
  if (colFecha === undefined || colDispositivo === undefined) {
    throw new Error('El Excel no tiene las columnas "Date/Time" y "Device ID".');
  }

  const lecturas: LecturaGasXlsx[] = [];
  for (let i = idxCabecera + 1; i < filas.length; i++) {
    const fila = filas[i];
    if (!Array.isArray(fila)) continue;
    const sensor = String(fila[colSensor] ?? '').trim().toUpperCase();
    const valor = parseNumero(fila[colValor]);
    const fechaHora = fechaHoraDesdeCelda(fila[colFecha]);
    const dispositivo = String(fila[colDispositivo] ?? '').trim();
    if (!sensor || valor === null || !fechaHora || !dispositivo) continue;
    const usuarioRaw = colUsuario !== undefined ? String(fila[colUsuario] ?? '').trim() : '';
    lecturas.push({
      dispositivo,
      usuario: usuarioRaw && usuarioRaw !== dispositivo ? usuarioRaw : null,
      fecha: fechaHora.fecha,
      minutoDelDia: fechaHora.minutoDelDia,
      sensor,
      unidad: colUnidad !== undefined ? String(fila[colUnidad] ?? '').trim() : '',
      valor,
    });
  }

  if (lecturas.length === 0) {
    throw new Error('No se reconocieron lecturas de gases en el archivo Excel.');
  }

  const porDispositivo = new Map<string, DispositivoXlsx>();
  for (const l of lecturas) {
    const actual = porDispositivo.get(l.dispositivo);
    if (actual) {
      actual.total += 1;
      if (!actual.usuario && l.usuario) actual.usuario = l.usuario;
    } else {
      porDispositivo.set(l.dispositivo, { id: l.dispositivo, usuario: l.usuario, total: 1 });
    }
  }
  const dispositivos = Array.from(porDispositivo.values()).sort((a, b) => b.total - a.total);

  return { lecturas, dispositivos };
}

/** Valor de `dispositivo` que significa "todos los equipos del archivo". */
export const TODOS_LOS_DISPOSITIVOS = '';

/** Fechas con lecturas para un equipo (o de todos, con `TODOS_LOS_DISPOSITIVOS`), ordenadas cronológicamente. */
export function fechasDeDispositivo(lecturas: LecturaGasXlsx[], dispositivo: string): FechaXlsx[] {
  const conteo = new Map<string, number>();
  for (const l of lecturas) {
    if (dispositivo !== TODOS_LOS_DISPOSITIVOS && l.dispositivo !== dispositivo) continue;
    conteo.set(l.fecha, (conteo.get(l.fecha) ?? 0) + 1);
  }
  return Array.from(conteo.entries())
    .map(([fecha, total]) => ({ fecha, total }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Resume las lecturas de un equipo (o de todos, con `TODOS_LOS_DISPOSITIVOS`) en
 * una fecha al mismo formato que produce el parser CSV: promedio y máximo por gas,
 * horario de monitoreo, tiempo de exposición y serie temporal (promediada por
 * minuto) del gas con más lecturas.
 */
export function resumirLecturasGases(
  lecturas: LecturaGasXlsx[],
  dispositivo: string,
  fecha: string,
): GasesDatosExtraidos {
  const seleccion = lecturas
    .filter((l) => (dispositivo === TODOS_LOS_DISPOSITIVOS || l.dispositivo === dispositivo) && l.fecha === fecha)
    .sort((a, b) => a.minutoDelDia - b.minutoDelDia);

  if (seleccion.length === 0) {
    throw new Error('No hay lecturas para el equipo y la fecha seleccionados.');
  }

  interface AcumuladoGas {
    unidad: string;
    valores: number[];
    porMinuto: Map<number, number[]>;
  }
  const porGas = new Map<string, AcumuladoGas>();
  const minutoBase = seleccion[0].minutoDelDia;
  for (const l of seleccion) {
    const entrada: AcumuladoGas = porGas.get(l.sensor) ?? { unidad: l.unidad, valores: [], porMinuto: new Map() };
    entrada.valores.push(l.valor);
    if (!entrada.unidad && l.unidad) entrada.unidad = l.unidad;
    const delta = Math.floor(l.minutoDelDia - minutoBase);
    const lista = entrada.porMinuto.get(delta) ?? [];
    lista.push(l.valor);
    entrada.porMinuto.set(delta, lista);
    porGas.set(l.sensor, entrada);
  }

  const ordenGas = (nombre: string) => {
    const idx = ORDEN_GASES.indexOf(nombre);
    return idx === -1 ? ORDEN_GASES.length : idx;
  };
  const gases: LecturaGas[] = Array.from(porGas.entries())
    .sort((a, b) => ordenGas(a[0]) - ordenGas(b[0]) || a[0].localeCompare(b[0]))
    .map(([nombre, { unidad, valores }]) => ({
      nombre,
      unidad,
      promedio: valores.reduce((a, b) => a + b, 0) / valores.length,
      maximo: Math.max(...valores),
      minimo: Math.min(...valores),
    }));

  // La gráfica se arma con el gas que más lecturas tiene en el día (a igual
  // cantidad, el primero según ORDEN_GASES).
  let principal: string | null = null;
  for (const { nombre } of gases) {
    if (principal === null || porGas.get(nombre)!.valores.length > porGas.get(principal)!.valores.length) {
      principal = nombre;
    }
  }
  const serieDe = (nombre: string): PuntoSerieTemporal[] =>
    Array.from(porGas.get(nombre)!.porMinuto.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([minuto, niveles]) => ({
        minuto,
        nivel: niveles.reduce((a, b) => a + b, 0) / niveles.length,
      }));
  const serieTemporal: PuntoSerieTemporal[] = principal ? serieDe(principal) : [];
  const series: SerieGas[] = gases.map(({ nombre, unidad }) => ({ nombre, unidad, puntos: serieDe(nombre) }));

  const minutoInicio = seleccion[0].minutoDelDia;
  const minutoFin = seleccion[seleccion.length - 1].minutoDelDia;
  const totalMin = Math.round(minutoFin - minutoInicio);
  const h = Math.floor(totalMin / 60);
  const min = totalMin % 60;

  return {
    gases,
    horaInicio: horaDesdeMinuto(minutoInicio),
    horaFin: horaDesdeMinuto(minutoFin),
    tiempoExposicion: h > 0 ? `${h}h ${min}min` : `${min} min`,
    serieTemporal,
    serieTemporalNombre: principal,
    series,
  };
}
