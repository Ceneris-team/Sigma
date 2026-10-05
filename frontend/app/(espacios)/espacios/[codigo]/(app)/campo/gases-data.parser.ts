export interface LecturaGas {
  nombre: string;
  unidad: string;
  promedio: number;
  maximo: number;
  minimo: number;
}

export interface PuntoSerieTemporal {
  minuto: number;
  nivel: number;
}

/** Serie temporal (promediada por minuto) de un gas del archivo del equipo. */
export interface SerieGas {
  nombre: string;
  unidad: string;
  puntos: PuntoSerieTemporal[];
}

export interface GasesDatosExtraidos {
  gases: LecturaGas[];
  horaInicio: string | null;
  horaFin: string | null;
  tiempoExposicion: string | null;
  /** Serie del gas principal (se guarda en la ficha y alimenta la gráfica del PDF). */
  serieTemporal: PuntoSerieTemporal[];
  serieTemporalNombre: string | null;
  /** Series de todos los gases con lecturas, en el orden de `gases`. */
  series: SerieGas[];
}

/**
 * Límites de referencia por gas para la gráfica: TWA del D.S. 015-2005-SA
 * (agentes químicos en el ambiente de trabajo) y, para O2, el rango 19.5–23.5 %
 * del D.S. 024-2016-EM. El LEL usa el umbral de alarma habitual del 10 %.
 */
export interface LimiteGas {
  /** Nivel por debajo del cual hay deficiencia (solo O2). */
  minimo?: number;
  /** Nivel máximo permisible. */
  maximo?: number;
  norma: string;
}

export const LIMITES_GAS: Record<string, LimiteGas> = {
  O2: { minimo: 19.5, maximo: 23.5, norma: 'D.S. 024-2016-EM' },
  LEL: { maximo: 10, norma: 'Alarma 10 % LEL' },
  CO: { maximo: 25, norma: 'TWA D.S. 015-2005-SA' },
  H2S: { maximo: 10, norma: 'TWA D.S. 015-2005-SA' },
  CO2: { maximo: 5000, norma: 'TWA D.S. 015-2005-SA' },
  NO2: { maximo: 3, norma: 'TWA D.S. 015-2005-SA' },
  NO: { maximo: 25, norma: 'TWA D.S. 015-2005-SA' },
  SO2: { maximo: 2, norma: 'TWA D.S. 015-2005-SA' },
};

export function limiteDeGas(nombre: string): LimiteGas | null {
  return LIMITES_GAS[nombre.trim().toUpperCase()] ?? null;
}

function limpiarCelda(raw: string): string {
  return raw.replace(/^"+|"+$/g, '').trim();
}

function parseNumero(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function minutosDesdeMedianoche(hora: string, ampm: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(hora.trim());
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const upper = ampm.trim().toUpperCase();
  if (upper === 'PM' && h !== 12) h += 12;
  if (upper === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

function hora24Desde12(hora: string, ampm: string): string | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(hora.trim());
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const upper = ampm.trim().toUpperCase();
  if (upper === 'PM' && h !== 12) h += 12;
  if (upper === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${min}`;
}

/** Columnas reconocidas en el export del detector multigas (CSV separado por ";"). */
const COLUMNAS_GAS: { indice: number; nombre: string; unidad: string }[] = [
  { indice: 3, nombre: 'TVOC', unidad: 'ppm' },
  { indice: 4, nombre: 'CO', unidad: 'ppm' },
  { indice: 5, nombre: 'CO2', unidad: 'ppm' },
  { indice: 6, nombre: 'NO2', unidad: 'ppm' },
  { indice: 7, nombre: 'NO', unidad: 'ppm' },
  { indice: 8, nombre: 'SO2', unidad: 'ppm' },
];

/**
 * Parsea el export del datalogger multigas (CSV separado por ";", columnas
 * Date;Time;AM/PM;TVOC;CO;CO2;NO2;NO;SO2;RH;Temp;DewPoint;AbsHumidity;HumidityRatio).
 * Calcula promedio y máximo por cada gas con lecturas en el archivo.
 */
export function parsearCsvGases(contenido: string): GasesDatosExtraidos {
  const lineas = contenido
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lineas.length < 2) {
    throw new Error('El archivo no contiene lecturas.');
  }

  const filas = lineas.slice(1).map((l) => l.split(';').map(limpiarCelda));

  const valoresPorGas = new Map<number, number[]>();
  // Lecturas agrupadas por minuto entero (Map<gas, Map<minuto, niveles[]>>):
  // los dataloggers suelen registrar 1 lectura por segundo, así que un
  // archivo de varias horas puede traer decenas de miles de filas. Promediar
  // por minuto evita pasarle a Recharts miles de puntos (lo que congelaba la
  // pestaña varios segundos al cargar el archivo) sin perder la forma de la
  // curva.
  const lecturasPorMinutoPorGas = new Map<number, Map<number, number[]>>();
  let primeraHora: { hora: string; ampm: string } | null = null;
  let ultimaHora: { hora: string; ampm: string } | null = null;
  let horaBaseMin: number | null = null;

  for (const cols of filas) {
    const fecha = cols[0];
    const hora = cols[1];
    const ampm = cols[2];
    if (!fecha || !hora || !ampm) continue;

    if (!primeraHora) primeraHora = { hora, ampm };
    ultimaHora = { hora, ampm };

    const mActual = minutosDesdeMedianoche(hora, ampm);
    if (mActual !== null && horaBaseMin === null) horaBaseMin = mActual;

    for (const { indice } of COLUMNAS_GAS) {
      const valor = parseNumero(cols[indice]);
      if (valor === null) continue;
      const lista = valoresPorGas.get(indice) ?? [];
      lista.push(valor);
      valoresPorGas.set(indice, lista);

      if (mActual !== null && horaBaseMin !== null) {
        let delta = mActual - horaBaseMin;
        if (delta < 0) delta += 24 * 60;
        const lecturasPorMinuto = lecturasPorMinutoPorGas.get(indice) ?? new Map<number, number[]>();
        const lecturas = lecturasPorMinuto.get(delta) ?? [];
        lecturas.push(valor);
        lecturasPorMinuto.set(delta, lecturas);
        lecturasPorMinutoPorGas.set(indice, lecturasPorMinuto);
      }
    }
  }

  const serieTemporalPorGas = new Map<number, PuntoSerieTemporal[]>();
  for (const [indice, lecturasPorMinuto] of lecturasPorMinutoPorGas) {
    const serie = Array.from(lecturasPorMinuto.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([minuto, niveles]) => ({
        minuto,
        nivel: niveles.reduce((a, b) => a + b, 0) / niveles.length,
      }));
    serieTemporalPorGas.set(indice, serie);
  }

  const gases: LecturaGas[] = COLUMNAS_GAS.filter(
    ({ indice }) => (valoresPorGas.get(indice)?.length ?? 0) > 0,
  ).map(({ indice, nombre, unidad }) => {
    const valores = valoresPorGas.get(indice)!;
    const promedio = valores.reduce((a, b) => a + b, 0) / valores.length;
    const maximo = Math.max(...valores);
    const minimo = Math.min(...valores);
    return { nombre, unidad, promedio, maximo, minimo };
  });

  if (gases.length === 0) {
    throw new Error('No se reconocieron lecturas de gases en el archivo.');
  }

  const principal = COLUMNAS_GAS.find(({ indice }) => (valoresPorGas.get(indice)?.length ?? 0) > 0);
  const serieTemporal = principal ? serieTemporalPorGas.get(principal.indice) ?? [] : [];
  const serieTemporalNombre = principal?.nombre ?? null;
  const series: SerieGas[] = gases.map(({ nombre, unidad }) => {
    const indice = COLUMNAS_GAS.find((c) => c.nombre === nombre)!.indice;
    return { nombre, unidad, puntos: serieTemporalPorGas.get(indice) ?? [] };
  });

  const horaInicio = primeraHora ? hora24Desde12(primeraHora.hora, primeraHora.ampm) : null;
  const horaFin = ultimaHora ? hora24Desde12(ultimaHora.hora, ultimaHora.ampm) : null;

  let tiempoExposicion: string | null = null;
  if (primeraHora && ultimaHora) {
    const mIni = minutosDesdeMedianoche(primeraHora.hora, primeraHora.ampm);
    const mFin = minutosDesdeMedianoche(ultimaHora.hora, ultimaHora.ampm);
    if (mIni !== null && mFin !== null) {
      const totalMin = mFin >= mIni ? mFin - mIni : mFin + 24 * 60 - mIni;
      const h = Math.floor(totalMin / 60);
      const min = totalMin % 60;
      tiempoExposicion = h > 0 ? `${h}h ${min}min` : `${min} min`;
    }
  }

  return { gases, horaInicio, horaFin, tiempoExposicion, serieTemporal, serieTemporalNombre, series };
}
