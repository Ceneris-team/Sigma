export interface PuntoSerieTemporal {
  minuto: number;
  nivel: number;
}

export interface CovDatosExtraidos {
  promedioTvoc: number | null;
  maxTvoc: number | null;
  horaInicio: string | null;
  horaFin: string | null;
  tiempoExposicion: string | null;
  lecturas: number;
  serieTemporal: PuntoSerieTemporal[];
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

/**
 * Parsea el export del datalogger de COV (CSV separado por ";", columnas
 * Date;Time;AM/PM;TVOC;Ozone;CO2;RH;Temp;DewPoint;AbsHumidity;HumidityRatio).
 * La última fila sin fecha y con valor en la columna TVOC es el promedio del equipo.
 */
export function parsearCsvCov(contenido: string): CovDatosExtraidos {
  const lineas = contenido
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lineas.length < 2) {
    throw new Error('El archivo no contiene lecturas.');
  }

  const filas = lineas.slice(1).map((l) => l.split(';').map(limpiarCelda));

  let promedioTvoc: number | null = null;
  const tvocValores: number[] = [];
  let primeraHora: { hora: string; ampm: string } | null = null;
  let ultimaHora: { hora: string; ampm: string } | null = null;
  let horaBaseMin: number | null = null;
  const serieTemporal: PuntoSerieTemporal[] = [];

  for (const cols of filas) {
    const fecha = cols[0];
    const hora = cols[1];
    const ampm = cols[2];
    const tvoc = parseNumero(cols[3]);

    if (!fecha && tvoc !== null) {
      promedioTvoc = tvoc;
      continue;
    }
    if (!fecha || !hora || !ampm) continue;

    if (tvoc !== null) {
      tvocValores.push(tvoc);
      const mActual = minutosDesdeMedianoche(hora, ampm);
      if (mActual !== null) {
        if (horaBaseMin === null) horaBaseMin = mActual;
        let delta = mActual - horaBaseMin;
        if (delta < 0) delta += 24 * 60;
        serieTemporal.push({ minuto: delta, nivel: tvoc });
      }
    }
    if (!primeraHora) primeraHora = { hora, ampm };
    ultimaHora = { hora, ampm };
  }

  if (promedioTvoc === null && tvocValores.length === 0) {
    throw new Error('No se reconocieron lecturas de TVOC en el archivo.');
  }

  if (promedioTvoc === null) {
    promedioTvoc = tvocValores.reduce((a, b) => a + b, 0) / tvocValores.length;
  }

  const maxTvoc = tvocValores.length > 0 ? Math.max(...tvocValores) : null;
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

  return {
    promedioTvoc,
    maxTvoc,
    horaInicio,
    horaFin,
    tiempoExposicion,
    lecturas: tvocValores.length,
    serieTemporal,
  };
}
