export interface PercentilLn {
  percentil: number;
  nivel: number;
}

export interface SonometriaDatosExtraidos {
  leq: number | null;
  lMax: number | null;
  lMin: number | null;
  lPico: number | null;
  dosis: number | null;
  twa: number | null;
  horaInicio: string | null;
  horaFin: string | null;
  percentiles: PercentilLn[];
}

function normalizarClave(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseNumero(raw: string): number | null {
  const limpio = raw.trim().replace(',', '.');
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

function horaDesdeTimestamp(raw: string): string | null {
  const m = /(\d{1,2}):(\d{2}):(\d{2})/.exec(raw);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/**
 * Parsea el "Resumen" exportado por sonómetros tipo SoundTrack LxT (CSV
 * separado por ";", filas clave;valor;valor;...; encoding a veces corrompe
 * tildes, por eso "Duración Criterio" se busca por coincidencia parcial).
 * Extrae los resultados que ya existen en el formulario de Sonometría, sin
 * agregar campos nuevos.
 */
export function parsearCsvSonometria(contenido: string): SonometriaDatosExtraidos {
  const lineas = contenido.split(/\r?\n/);

  const filas = new Map<string, string[]>();
  for (const linea of lineas) {
    const celdas = linea.split(';').map((c) => c.trim());
    const clave = celdas[0];
    if (!clave) continue;
    const valores = celdas.slice(1).filter((c) => c !== '');
    if (valores.length === 0) continue;
    filas.set(normalizarClave(clave), valores);
  }

  const numeros = (clave: string): number[] => {
    const valores = filas.get(clave);
    if (!valores) return [];
    return valores.map(parseNumero).filter((n): n is number => n !== null);
  };

  const primerNumero = (...claves: string[]): number | null => {
    for (const clave of claves) {
      const n = numeros(clave)[0];
      if (n !== undefined) return n;
    }
    return null;
  };

  // El nombre de la clave "Duración Criterio" suele llegar con la tilde
  // corrompida por el exportador del equipo; se busca por coincidencia
  // parcial en lugar de igualdad exacta.
  const claveCriterio = Array.from(filas.keys()).find(
    (k) => k.includes('duraci') && k.includes('criterio'),
  );
  const duraciones = claveCriterio ? numeros(claveCriterio) : [];
  const idxCriterio = duraciones.findIndex((d) => d === 12);

  const valorPorCriterio = (clave: string): number | null => {
    const valores = numeros(clave);
    if (valores.length === 0) return null;
    if (idxCriterio >= 0 && valores[idxCriterio] !== undefined) return valores[idxCriterio];
    return valores[0];
  };

  const inicioRaw = filas.get('inicio')?.[0];
  const detenerRaw = filas.get('detener')?.[0];

  const percentiles: PercentilLn[] = [];
  for (const linea of lineas) {
    const celdas = linea.split(';').map((c) => c.trim());
    const m = /^LAS\s+(\d+(?:\.\d+)?)/i.exec(celdas[0] ?? '');
    if (!m) continue;
    const pct = parseFloat(m[1]);
    const nivel = celdas[1] ? parseNumero(celdas[1]) : null;
    if (Number.isFinite(pct) && nivel !== null) {
      percentiles.push({ percentil: pct, nivel });
    }
  }
  percentiles.sort((a, b) => a.percentil - b.percentil);

  const resultado: SonometriaDatosExtraidos = {
    leq: primerNumero('laseq', 'leq', 'laeq'),
    lMax: primerNumero('lasmax'),
    lMin: primerNumero('lasmin'),
    lPico: primerNumero('lcpkmax'),
    dosis: valorPorCriterio('dosisproyectada') ?? primerNumero('dosis'),
    twa: valorPorCriterio('twaproyectado'),
    horaInicio: inicioRaw ? horaDesdeTimestamp(inicioRaw) : null,
    horaFin: detenerRaw ? horaDesdeTimestamp(detenerRaw) : null,
    percentiles,
  };

  const tieneAlgunDato = Object.values(resultado).some((v) => v !== null);
  if (!tieneAlgunDato) {
    throw new Error('No se reconocieron resultados de sonometría en el archivo.');
  }

  return resultado;
}
