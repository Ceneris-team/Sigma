export interface VibracionManoBrazoDatosExtraidos {
  horaInicio: string | null;
  coefX: number | null;
  coefY: number | null;
  coefZ: number | null;
  aeqX: number | null;
  aeqY: number | null;
  aeqZ: number | null;
  aeqT: number | null;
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
  if (!limpio || limpio === '—' || limpio === '-') return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

function horaDesdeTimestamp(raw: string): string | null {
  const m = /(\d{1,2}):(\d{2}):(\d{2})/.exec(raw);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function detectarSeparador(contenido: string): string {
  const muestra = contenido.split(/\r?\n/, 10).join('\n');
  const puntoYComa = (muestra.match(/;/g) ?? []).length;
  const tabulador = (muestra.match(/\t/g) ?? []).length;
  return tabulador > puntoYComa ? '\t' : ';';
}

/**
 * Parsea el "Resumen" exportado por medidores HVM200 en modo HandArm
 * (filas clave;valor;... separadas por ";" en CSV, o por tabulador según
 * el export), donde algunos valores están en columnas x, y, z, Sum.
 */
export function parsearCsvVibracionManoBrazo(contenido: string): VibracionManoBrazoDatosExtraidos {
  const separador = detectarSeparador(contenido);
  const lineas = contenido.split(/\r?\n/);

  const filas = new Map<string, string[]>();
  for (const linea of lineas) {
    if (!linea.trim()) continue;
    const celdas = linea.split(separador);
    if (celdas.length < 2) continue;
    const clave = celdas[0].trim();
    if (!clave) continue;
    const valores = celdas.slice(1).map((c) => c.trim());
    filas.set(normalizarClave(clave), valores);
  }

  const obtenerValor = (clave: string, indice: number = 0): number | null => {
    const valores = filas.get(clave);
    if (!valores || !valores[indice]) return null;
    return parseNumero(valores[indice]);
  };

  const tiempoInicioRaw = filas.get('tiempodeinicio')?.[0];
  const claveSensibilidad = Array.from(filas.keys()).find((k) => k.includes('sensibilidad') && k.includes('mvms'));

  const resultado: VibracionManoBrazoDatosExtraidos = {
    horaInicio: tiempoInicioRaw ? horaDesdeTimestamp(tiempoInicioRaw) : null,
    coefX: claveSensibilidad ? obtenerValor(claveSensibilidad, 0) : null,
    coefY: claveSensibilidad ? obtenerValor(claveSensibilidad, 1) : null,
    coefZ: claveSensibilidad ? obtenerValor(claveSensibilidad, 2) : null,
    aeqX: obtenerValor('arms', 0),
    aeqY: obtenerValor('arms', 1),
    aeqZ: obtenerValor('arms', 2),
    aeqT: obtenerValor('arms', 3),
  };

  const tieneAlgunDato = Object.values(resultado).some((v) => v !== null);
  if (!tieneAlgunDato) {
    throw new Error('No se reconocieron resultados de vibración en el archivo.');
  }

  return resultado;
}
