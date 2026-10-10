export interface VibracionCuerpoCompletoDatosExtraidos {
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

function minutosDesdeHora(hora: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hora.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function minutosDesdeDuracion(raw: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})/.exec(raw.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + parseInt(m[3], 10) / 60;
}

function sumarMinutos(horaInicio: string, minutos: number): string {
  const total = (minutosDesdeHora(horaInicio) ?? 0) + minutos;
  const totalMod = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(totalMod / 60);
  const min = Math.round(totalMod % 60);
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/**
 * Busca la tabla "Historia del tiempo" (hoja/bloque separado del Resumen,
 * con encabezado Fecha;Hora;x RMS;... y una fila por intervalo registrado)
 * y devuelve la hora del último intervalo, si la tabla está presente.
 */
function horaFinDesdeHistoriaDelTiempo(lineas: string[], separador: string): string | null {
  let horaUltimaFila: string | null = null;
  let dentroHistoria = false;
  for (const linea of lineas) {
    if (!linea.trim()) continue;
    const celdas = linea.split(separador).map((c) => c.trim());
    if (celdas[0]?.toLowerCase() === 'fecha' && celdas[1]?.toLowerCase() === 'hora') {
      dentroHistoria = true;
      continue;
    }
    if (!dentroHistoria) continue;
    const hora = horaDesdeTimestamp(celdas[1] ?? '');
    if (hora) horaUltimaFila = hora;
  }
  return horaUltimaFila;
}

function detectarSeparador(contenido: string): string {
  const muestra = contenido.split(/\r?\n/, 10).join('\n');
  const puntoYComa = (muestra.match(/;/g) ?? []).length;
  const tabulador = (muestra.match(/\t/g) ?? []).length;
  return tabulador > puntoYComa ? '\t' : ';';
}

/**
 * Parsea el "Resumen" exportado por medidores HVM200 (filas clave;valor;...
 * separadas por ";" en CSV, o por tabulador si proviene de otro export),
 * donde algunos valores están en columnas adicionales x, y, z según la
 * magnitud.
 */
export function parsearCsvVibracionCuerpoCompleto(contenido: string): VibracionCuerpoCompletoDatosExtraidos {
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
  const horaInicio = tiempoInicioRaw ? horaDesdeTimestamp(tiempoInicioRaw) : null;

  const claveDuracion = Array.from(filas.keys()).find((k) => k.includes('tiempo') && k.includes('ejecucion'));
  const duracionRaw = claveDuracion ? filas.get(claveDuracion)?.[0] : undefined;
  const duracionMin = duracionRaw ? minutosDesdeDuracion(duracionRaw) : null;

  const horaFinHistoria = horaFinDesdeHistoriaDelTiempo(lineas, separador);
  const horaFin =
    horaFinHistoria ?? (horaInicio && duracionMin !== null ? sumarMinutos(horaInicio, duracionMin) : null);

  const claveSensibilidad = Array.from(filas.keys()).find((k) => k.includes('sensibilidad') && k.includes('mvms'));
  const claveFactores = Array.from(filas.keys()).find((k) => k.includes('factores') && k.includes('k'));

  const resultado: VibracionCuerpoCompletoDatosExtraidos = {
    horaInicio,
    horaFin,
    coefX: claveSensibilidad ? obtenerValor(claveSensibilidad, 0) : null,
    coefY: claveSensibilidad ? obtenerValor(claveSensibilidad, 1) : null,
    coefZ: claveSensibilidad ? obtenerValor(claveSensibilidad, 2) : null,
    factorKX: claveFactores ? obtenerValor(claveFactores, 0) : null,
    factorKY: claveFactores ? obtenerValor(claveFactores, 1) : null,
    factorKZ: claveFactores ? obtenerValor(claveFactores, 2) : null,
    aeqX: obtenerValor('arms', 0),
    aeqY: obtenerValor('arms', 1),
    aeqZ: obtenerValor('arms', 2),
    aeqV: obtenerValor('arms', 3),
    vdv: obtenerValor('vdv', 3),
    mtvv: obtenerValor('mtvv', 3),
  };

  const tieneAlgunDato = Object.values(resultado).some((v) => v !== null);
  if (!tieneAlgunDato) {
    throw new Error('No se reconocieron resultados de vibración en el archivo.');
  }

  return resultado;
}
