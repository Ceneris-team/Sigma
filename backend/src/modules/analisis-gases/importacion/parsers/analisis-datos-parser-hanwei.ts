import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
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

/**
 * Export de Hanwei (HU-04): Excel 97-2003 (.xls) en formato largo, una fila
 * por canal y por minuto:
 *
 *   Serial Number | Operator | Location | Channel | Gas | Unit | Alarm | Value | Date
 *
 * Todo llega como texto: el valor con coma decimal ("15,4") y la fecha como
 * "28/10/2025 9:48:52". El mapeo completo y los supuestos por confirmar están
 * en `docs/hu04-hanwei.md`.
 */
const COLUMNAS = ['channel', 'gas', 'unit', 'alarm', 'value', 'date'] as const;
type Columna = (typeof COLUMNAS)[number];
const TITULOS: Record<Columna, string> = {
  channel: 'Channel',
  gas: 'Gas',
  unit: 'Unit',
  alarm: 'Alarm',
  value: 'Value',
  date: 'Date',
};
const ESPERADAS = COLUMNAS.map((c) => TITULOS[c]).join(', ');

/** Firma de un Excel 97-2003. Un .xlsx o un CSV renombrado no la tiene. */
const FIRMA_XLS = Buffer.from('d0cf11e0a1b11ae1', 'hex');
const FILAS_ENCABEZADO = 20;

/**
 * Parte de las lecturas que puede quedar fuera por fecha fuera de secuencia.
 * Por encima, lo raro es el orden del archivo y no se descarta nada.
 */
const MAX_FUERA_DE_SECUENCIA = 0.05;

const FECHA_HANWEI = new RegExp(
  String.raw`^(\d{1,2})/(\d{1,2})/(\d{4})[ ,T]+` + HORA_EXPORT + '$',
);

type Indices = Record<Columna, number>;

// eslint-disable-next-line no-control-regex -- el export trae caracteres de control
const CONTROL = /[\u0000-\u001f\u007f]/g;
function limpio(v: unknown, largo: number): string {
  return (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
    .replace(CONTROL, '')
    .trim()
    .slice(0, largo);
}

function indicesDe(fila: unknown[]): Partial<Indices> {
  const nombres = Array.from(fila, (c) => normalizarTexto(c));
  const encontradas: Partial<Indices> = {};
  for (const c of COLUMNAS) {
    const i = nombres.indexOf(c);
    if (i >= 0) encontradas[c] = i;
  }
  return encontradas;
}

function faltantesDe(indices: Partial<Indices>): Columna[] {
  return COLUMNAS.filter((c) => indices[c] === undefined);
}

/** La fecha con el día y el mes en el orden del archivo; `null` si no existe. */
function parseFechaHanwei(v: unknown, mesPrimero: boolean): string | null {
  if (typeof v === 'number') return parseFechaLocal(v);
  const m = limpio(v, 40).match(FECHA_HANWEI);
  if (!m) return null;
  const anio = Number(m[3]);
  const [dia, mes] = mesPrimero
    ? [Number(m[2]), Number(m[1])]
    : [Number(m[1]), Number(m[2])];
  const fecha = fechaLocalValidada(anio, mes, dia, m[4], m[5], m[6], m[7]);
  if (!fecha || Number(m[5]) > 59 || Number(m[6] ?? 0) > 59) return null;
  // `fechaLocalValidada` deja pasar un 31 de junio, y PostgreSQL rechazaría la
  // importación entera por esa fila.
  return new Date(Date.UTC(anio, mes - 1, dia)).getUTCMonth() === mes - 1
    ? fecha
    : null;
}

/**
 * ¿El archivo escribe el mes antes que el día? Solo si algún segundo número
 * pasa de 12 y ningún primero lo hace. Si ninguno pasa de 12 no hay forma de
 * saberlo y se lee día/mes, como en los exports conocidos.
 */
function usaMesPrimero(fechas: unknown[]): boolean {
  let segundo = false;
  for (const v of fechas) {
    const m =
      typeof v === 'string' ? v.match(/^\s*(\d{1,2})\/(\d{1,2})\//) : null;
    if (!m) continue;
    if (Number(m[1]) > 12) return false;
    if (Number(m[2]) > 12) segundo = true;
  }
  return segundo;
}

/** Posiciones de la subsecuencia no decreciente más larga. */
function secuenciaMasLarga(v: number[]): number[] {
  const finales: number[] = [];
  const previo = new Array<number>(v.length).fill(-1);
  for (let i = 0; i < v.length; i++) {
    let a = 0;
    let b = finales.length;
    while (a < b) {
      const medio = (a + b) >> 1;
      if (v[finales[medio]] <= v[i]) a = medio + 1;
      else b = medio;
    }
    if (a > 0) previo[i] = finales[a - 1];
    finales[a] = i;
  }
  const r: number[] = [];
  for (let i = finales.at(-1) ?? -1; i >= 0; i = previo[i]) r.push(i);
  return r.reverse();
}

/**
 * Lecturas cuya fecha rompe el orden del archivo. El reloj del equipo salta:
 * en el export de ejemplo, entre las 8:40 y las 8:42 del 10/07/2025 hay un
 * minuto fechado en 2026 y otro en 2027. No basta con descartar las fechas
 * futuras (2026 ya pasó) y una sola corre hasta 2027 el rango de la pantalla.
 *
 * Se mira por días, así un ajuste de minutos del reloj no descarta nada, y una
 * lectura solo queda fuera si se aparta más de un día de sus dos vecinas.
 */
export function fueraDeSecuencia(fechas: string[]): Set<number> {
  const dias = fechas.map(
    (f) => Date.parse(`${f.slice(0, 10)}T00:00:00Z`) / 864e5,
  );
  const asc = secuenciaMasLarga(dias);
  const desc = secuenciaMasLarga(dias.map((d) => -d));
  const enOrden = asc.length >= desc.length ? asc : desc;
  const fuera = new Set<number>();
  let k = 0;
  for (let i = 0; i < dias.length; i++) {
    if (enOrden[k] === i) {
      k++;
      continue;
    }
    const vecinas = [enOrden[k - 1], enOrden[k]].filter((x) => x !== undefined);
    if (vecinas.every((x) => Math.abs(dias[x] - dias[i]) > 1)) fuera.add(i);
  }
  return fuera.size <= dias.length * MAX_FUERA_DE_SECUENCIA ? fuera : new Set();
}

function hojasDe(buffer: Buffer): unknown[][][] {
  if (!buffer.subarray(0, FIRMA_XLS.length).equals(FIRMA_XLS))
    throw new BadRequestException(
      `El archivo no es un Excel 97-2003 (.xls). Se espera el export de Hanwei tal como se descarga, con las columnas: ${ESPERADAS}.`,
    );
  try {
    const libro = XLSX.read(buffer, {
      type: 'buffer',
      raw: true,
      cellFormula: false,
      cellHTML: false,
    });
    return libro.SheetNames.map((n) =>
      XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[n], {
        header: 1,
        raw: true,
        blankrows: false,
      }),
    );
  } catch {
    throw new BadRequestException(
      'No se pudo leer el archivo .xls: está dañado o protegido con contraseña.',
    );
  }
}

/** Solo las filas de datos, con las columnas ya ubicadas. */
function filasDeDatos(
  hojas: unknown[][][],
): Array<{ f: unknown[]; i: Indices }> {
  const datos: Array<{ f: unknown[]; i: Indices }> = [];
  let mejor: Partial<Indices> = {};
  let vigentes: Indices | null = null;
  for (const hoja of hojas) {
    let desde = 0;
    for (let n = 0; n < Math.min(hoja.length, FILAS_ENCABEZADO); n++) {
      const indices = indicesDe(hoja[n]);
      if (Object.keys(indices).length > Object.keys(mejor).length)
        mejor = indices;
      if (faltantesDe(indices).length > 0) continue;
      vigentes = indices as Indices;
      desde = n + 1;
      break;
    }
    // Una hoja .xls llega a 65 536 filas: un export largo sigue en la siguiente,
    // con o sin repetir el encabezado.
    if (!vigentes) continue;
    for (const f of hoja.slice(desde)) datos.push({ f, i: vigentes });
  }
  if (!vigentes) {
    const faltan = faltantesDe(mejor).map((c) => TITULOS[c]);
    throw new BadRequestException(
      `No se reconoce el export de Hanwei. Se esperan las columnas: ${ESPERADAS}.` +
        (faltan.length < COLUMNAS.length
          ? ` Faltan: ${faltan.join(', ')}.`
          : ''),
    );
  }
  return datos;
}

const plural = (n: number, uno: string, varios: string) =>
  `${n} ${n === 1 ? uno : varios}`;

/** Sin la serie del detector: el export no la trae y se elige al importar. */
const EQUIPO = 'Detector por identificar';

function parsearXlsHanwei(buffer: Buffer): ResultadoParseo {
  const datos = filasDeDatos(hojasDe(buffer));
  const mesPrimero = usaMesPrimero(datos.map(({ f, i }) => f[i.date]));

  let total = 0;
  let omitidas = 0;
  let sobreRango = 0;
  const porGas = new Map<string, FilaLectura[]>();
  for (const { f, i } of datos) {
    const gas = limpio(f[i.gas], 20).toUpperCase();
    const valor = parseNumero(limpio(f[i.value], 40));
    // Un canal sin sensor se exporta igual, sin gas ni unidad y en cero. No es
    // una lectura que se pierda, así que ni se cuenta.
    if (!gas && !valor) continue;
    total++;
    const unidad = limpio(f[i.unit], 20);
    const fechaLocal = parseFechaHanwei(f[i.date], mesPrimero);
    if (!gas || !unidad || valor === null || !fechaLocal) {
      omitidas++;
      continue;
    }
    const alarma = limpio(f[i.alarm], 40);
    const enAlarma = alarma !== '' && normalizarTexto(alarma) !== 'normal';
    // El texto es el del equipo (Low, High, STEL, TWA, OL). La palabra "Alarma"
    // es la que reconocen la pantalla y el asistente.
    const evento = enAlarma ? `Alarma ${alarma}` : null;
    if (normalizarTexto(alarma) === 'ol' && valor === 0) sobreRango++;
    const fila: FilaLectura = {
      gas,
      equipo: EQUIPO,
      origen: 'hanwei',
      usuario: null,
      organizacion: null,
      grupo: null,
      zona: null,
      fechaLocal,
      zonaHoraria: null,
      modo: null,
      bomba: null,
      valor,
      unidad,
      longitud: null,
      latitud: null,
      evento,
      eventos: evento ? [evento] : [],
      esPrueba: false,
      stelEquipo: null,
      twaEquipo: null,
      hash: hashLectura(gas, EQUIPO, fechaLocal, valor, unidad),
    };
    const lista = porGas.get(gas);
    if (lista) lista.push(fila);
    else porGas.set(gas, [fila]);
  }

  const unicas = new Map<string, FilaLectura>();
  const aniosFuera = new Set<string>();
  let fuera = 0;
  for (const lista of porGas.values()) {
    const descartar = fueraDeSecuencia(lista.map((l) => l.fechaLocal));
    lista.forEach((l, n) => {
      if (descartar.has(n)) {
        fuera++;
        aniosFuera.add(
          l.fechaLocal.slice(0, 10).split('-').reverse().join('/'),
        );
        return;
      }
      // El equipo repite filas idénticas en el mismo segundo: es una lectura.
      const previa = unicas.get(l.hash);
      if (!previa) unicas.set(l.hash, l);
      else if (l.evento && !previa.eventos.includes(l.evento)) {
        previa.eventos.push(l.evento);
        previa.evento ??= l.evento;
      }
    });
  }

  const notas: string[] = [];
  if (fuera > 0)
    notas.push(
      `Se ${fuera === 1 ? 'omitió' : 'omitieron'} ${plural(fuera, 'lectura', 'lecturas')} con fecha fuera de secuencia (${[...aniosFuera].sort().join(', ')}): el reloj del equipo saltó.`,
    );
  if (sobreRango > 0)
    notas.push(
      `${plural(sobreRango, 'lectura marcada', 'lecturas marcadas')} OL por el equipo con valor 0: verifica si fue la autoprueba o una medición fuera de rango.`,
    );

  return {
    filas: [...unicas.values()].sort((a, b) =>
      a.fechaLocal < b.fechaLocal ? -1 : a.fechaLocal > b.fechaLocal ? 1 : 0,
    ),
    total,
    omitidas: omitidas + fuera,
    tipo: 'hanwei',
    ...(notas.length > 0 ? { nota: notas.join(' ') } : {}),
  };
}

export const parserHanwei = declararParser({
  origen: 'hanwei',
  marca: 'Hanwei',
  // Un solo archivo con las lecturas y el estado de alarma de cada una. No trae
  // los límites configurados en el equipo (HU-04 CA-2, por confirmar).
  aportes: { hanwei: ['lecturas', 'eventos'] },
  // "Serial Number" sale con el mismo texto ilegible en todas las filas: la
  // persona elige el detector al importar.
  serieEnArchivo: false,
  acepta: (nombreArchivo) => /\.xls$/i.test(nombreArchivo),
  parsear: parsearXlsHanwei,
  mensajeSinDatos: `El archivo de Hanwei no tiene lecturas reconocibles. Se esperan las columnas: ${ESPERADAS}, con la fecha como día/mes/año hora:minuto:segundo.`,
  comprobarCadencia: () => true,
});
