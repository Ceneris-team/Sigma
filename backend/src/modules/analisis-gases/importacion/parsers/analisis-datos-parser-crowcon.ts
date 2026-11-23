import { normalizarTexto } from '../../../../common/excel/excel-parsing.util';
import type { FilaLectura, ResultadoParseo } from './analisis-datos-parser';
import { declararParser } from './analisis-datos-parser';
import {
  fechaLocalValidada,
  hashLectura,
  HORA_EXPORT,
  parseFechaLocal,
  parseNumero,
} from './analisis-datos-parseo-comun';

const MESES: Record<string, number> = {
  ene: 1,
  jan: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  aug: 8,
  sep: 9,
  set: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dic: 12,
  dec: 12,
};

/**
 * Fecha del CSV de Crowcon: "20/feb./2026 14:45:06" (mes abreviado en español
 * o inglés, con o sin punto) o "20/02/2026 14:45:06". Como respaldo acepta
 * el formato ISO de Blackline.
 */
const FECHA_CROWCON = new RegExp(
  String.raw`^(\d{1,2})[/.-]([A-Za-zÀ-ÿ]+\.?|\d{1,2})[/.-](\d{4})[ ,T]+` +
    HORA_EXPORT +
    '$',
);

function parseFechaCrowcon(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(FECHA_CROWCON);
  if (!m) return parseFechaLocal(t);
  const mesTexto = m[2].replace('.', '');
  const mes = /^\d+$/.test(mesTexto)
    ? Number(mesTexto)
    : (MESES[normalizarTexto(mesTexto).slice(0, 4)] ??
      MESES[normalizarTexto(mesTexto).slice(0, 3)]);
  if (!mes) return null;
  return fechaLocalValidada(
    Number(m[3]),
    mes,
    Number(m[1]),
    m[4],
    m[5],
    m[6],
    m[7],
  );
}

/** Una línea CSV → celdas (comillas dobles con "" escapadas). */
function partirCsv(linea: string): string[] {
  const celdas: string[] = [];
  let actual = '';
  let enComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (enComillas) {
      if (c === '"' && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else if (c === '"') enComillas = false;
      else actual += c;
    } else if (c === '"') enComillas = true;
    else if (c === ',' || c === ';') {
      celdas.push(actual);
      actual = '';
    } else actual += c;
  }
  celdas.push(actual);
  return celdas.map((x) => x.trim());
}

/**
 * CSV de Crowcon: formato ancho. Primera fila "Time,<gas (unidad)>,…"; cada
 * fila siguiente es una lectura por minuto de todos los gases a la vez. No
 * trae identificador de equipo: se resuelve contra el catálogo antes de guardar.
 */
function parsearCsvCrowcon(buffer: Buffer): ResultadoParseo {
  const texto = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lineas.length === 0)
    return { filas: [], total: 0, omitidas: 0, tipo: 'crowcon' };

  // Encabezado: "Time" y columnas "GAS (unidad)".
  let idxEncabezado = -1;
  let cFecha = -1;
  let gases: Array<{ col: number; gas: string; unidad: string }> = [];
  for (let i = 0; i < Math.min(lineas.length, 20); i++) {
    const celdas = partirCsv(lineas[i]);
    const iTime = celdas.findIndex((c) =>
      ['time', 'date/time', 'fecha', 'fecha/hora', 'datetime'].includes(
        normalizarTexto(c),
      ),
    );
    if (iTime < 0) continue;
    const candidatos = celdas
      .map((c, col) => ({
        col,
        m: c.match(/^\s*([A-Za-z0-9]+)\s*\((.+?)\)\s*$/),
      }))
      .filter(
        (x): x is { col: number; m: RegExpMatchArray } =>
          x.m !== null && x.col !== iTime,
      )
      .map((x) => ({
        col: x.col,
        gas: x.m[1].toUpperCase().slice(0, 20),
        unidad: x.m[2].trim().slice(0, 20),
      }));
    if (candidatos.length === 0) continue;
    idxEncabezado = i;
    cFecha = iTime;
    gases = candidatos;
    break;
  }
  if (idxEncabezado < 0)
    return {
      filas: [],
      total: lineas.length,
      omitidas: lineas.length,
      tipo: 'crowcon',
    };

  // Solo sirve durante el parseo. Antes de guardar se exige la serie del catálogo.
  const equipo = 'Detector por identificar';
  const filas: FilaLectura[] = [];
  let omitidas = 0;
  const datos = lineas.slice(idxEncabezado + 1);
  for (const linea of datos) {
    const celdas = partirCsv(linea);
    const fechaLocal = parseFechaCrowcon(celdas[cFecha] ?? '');
    if (!fechaLocal) {
      omitidas += 1;
      continue;
    }
    let alguna = false;
    for (const g of gases) {
      const valor = parseNumero(celdas[g.col]);
      if (valor === null) continue;
      alguna = true;
      const hash = hashLectura(g.gas, equipo, fechaLocal, valor, g.unidad);
      filas.push({
        gas: g.gas,
        equipo,
        origen: 'crowcon',
        usuario: null,
        organizacion: null,
        grupo: null,
        zona: null,
        fechaLocal,
        zonaHoraria: null,
        modo: null,
        bomba: null,
        valor,
        unidad: g.unidad,
        longitud: null,
        latitud: null,
        evento: null,
        eventos: [],
        esPrueba: false,
        stelEquipo: null,
        twaEquipo: null,
        hash,
      });
    }
    if (!alguna) omitidas += 1;
  }
  return { filas, total: datos.length, omitidas, tipo: 'crowcon' };
}

export const parserCrowcon = declararParser({
  origen: 'crowcon',
  marca: 'Crowcon',
  // Un solo CSV, sin eventos ni límites.
  aportes: { crowcon: ['lecturas'] },
  // El CSV no dice qué detector lo grabó: la persona lo elige al importar.
  serieEnArchivo: false,
  acepta: (nombreArchivo) => /\.csv$/i.test(nombreArchivo),
  parsear: parsearCsvCrowcon,
  mensajeSinDatos:
    'El CSV no tiene lecturas reconocibles. Se espera el export de Crowcon: columna "Time" y una columna por gas, p. ej. "O2 (%vol)".',
  comprobarCadencia: () => true,
});
