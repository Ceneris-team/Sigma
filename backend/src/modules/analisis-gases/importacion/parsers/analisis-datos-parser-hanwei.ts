import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import {
  declararParser,
  type FilaLectura,
  type ResultadoParseo,
} from './analisis-datos-parser';
import {
  hashLectura,
  pad2,
  serieDetector,
} from './analisis-datos-parseo-comun';

const ENCABEZADOS = [
  'serial number',
  'operator',
  'location',
  'channel',
  'gas',
  'unit',
  'alarm',
  'value',
  'date',
] as const;
const MAX_FILAS = 200_000;
const SIN_DETECTOR = 'Detector por identificar';
const texto = (v: unknown) =>
  typeof v === 'string'
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : '';
const normalizar = (v: unknown) =>
  texto(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
const ssf = XLSX.SSF as {
  parse_date_code(
    valor: number,
    opciones: { date1904: boolean },
  ): {
    y: number;
    m: number;
    d: number;
    H: number;
    M: number;
    S: number;
  } | null;
};

function esLibro(buffer: Buffer): boolean {
  return (
    buffer.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex')) ||
    buffer.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'))
  );
}

function encabezado(filas: unknown[][]) {
  return filas.slice(0, 20).findIndex((f) => {
    const nombres = f.map(normalizar);
    return ['gas', 'unit', 'value', 'date', 'channel'].every((c) =>
      nombres.includes(c),
    );
  });
}

/** Solo las formas observadas/documentadas: día/mes/año o ISO, sin desplazar la hora. */
export function fechaHanwei(v: unknown, fecha1904 = false): string | null {
  let partes: number[];
  if (v instanceof Date && Number.isFinite(v.getTime())) {
    partes = [
      v.getUTCFullYear(),
      v.getUTCMonth() + 1,
      v.getUTCDate(),
      v.getUTCHours(),
      v.getUTCMinutes(),
      v.getUTCSeconds(),
    ];
  } else if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    const f = ssf.parse_date_code(v, { date1904: fecha1904 });
    if (!f) return null;
    partes = [f.y, f.m, f.d, f.H, f.M, f.S];
  } else {
    const t = texto(v);
    const diaPrimero =
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(
        t,
      );
    const iso =
      /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
    const m = diaPrimero ?? iso;
    if (!m) return null;
    partes = diaPrimero
      ? [+m[3], +m[2], +m[1], +m[4], +m[5], +(m[6] ?? 0)]
      : [+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] ?? 0)];
  }
  const [a, m, d, h, min, s] = partes;
  if (a < 1900 || a > 9999 || !partes.every(Number.isInteger)) return null;
  const fecha = new Date(Date.UTC(a, m - 1, d, h, min, s));
  if (
    fecha.getUTCFullYear() !== a ||
    fecha.getUTCMonth() + 1 !== m ||
    fecha.getUTCDate() !== d ||
    fecha.getUTCHours() !== h ||
    fecha.getUTCMinutes() !== min ||
    fecha.getUTCSeconds() !== s
  )
    return null;
  return `${a}-${pad2(m)}-${pad2(d)}T${pad2(h)}:${pad2(min)}:${pad2(s)}`;
}

function serieValida(v: unknown): string | null {
  const t = texto(v);
  if (!/[a-z0-9]/i.test(t) || /^(?:n\/a|s\/n|sin serie|unknown)$/i.test(t))
    return null;
  try {
    return serieDetector(t);
  } catch {
    return null;
  }
}

/** Hanwei guarda el decimal como texto, incluso con coma en algunas lecturas. */
function numero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(t))
    return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function unidad(v: unknown): string | null {
  const t = normalizar(v).replace(/\s+/g, '');
  return (
    (
      {
        ppm: 'ppm',
        ppb: 'ppb',
        '%lel': '%LEL',
        '%vol': '%vol',
        'vol%': '%vol',
        '%': '%vol',
      } as Record<string, string>
    )[t] ?? null
  );
}

export function parsearHanwei(buffer: Buffer): ResultadoParseo {
  if (!esLibro(buffer))
    throw new BadRequestException(
      'Formato Hanwei no admitido: selecciona un libro Excel .xls o .xlsx auténtico; cambiar la extensión no convierte el archivo.',
    );
  let libro: XLSX.WorkBook;
  try {
    libro = XLSX.read(buffer, {
      type: 'buffer',
      sheetRows: MAX_FILAS + 22,
      cellDates: false,
    });
  } catch {
    throw new BadRequestException(
      'No se pudo leer el Excel de Hanwei. Comprueba que no esté dañado, cifrado o protegido con contraseña.',
    );
  }
  const filas: FilaLectura[] = [];
  let total = 0,
    omitidas = 0,
    hojasLeidas = 0,
    operadorInvalido = 0;
  const motivos = new Map<string, number>(),
    ejemplos: string[] = [];
  const series = new Set<string>();
  let sinSerie = 0;
  let ppbConvertidas = 0;
  const omitir = (hoja: string, fila: number, motivo: string) => {
    omitidas++;
    if (!motivos.has(motivo) && ejemplos.length < 10)
      ejemplos.push(`${hoja}, fila ${fila}: ${motivo}`);
    motivos.set(motivo, (motivos.get(motivo) ?? 0) + 1);
  };
  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre];
    const referencia: unknown = hoja['!fullref'] ?? hoja['!ref'];
    const rango = XLSX.utils.decode_range(
      typeof referencia === 'string' ? referencia : 'A1',
    );
    if (rango.e.r > MAX_FILAS + 20 || rango.e.c > 100)
      throw new BadRequestException(
        `La hoja «${nombre}» supera el máximo admitido de ${MAX_FILAS} filas de datos o 101 columnas.`,
      );
    const datos = XLSX.utils.sheet_to_json<unknown[]>(hoja, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    });
    const indice = encabezado(datos);
    if (indice < 0) {
      if (datos.some((f) => f.some((c) => texto(c))))
        throw new BadRequestException(
          `La hoja «${nombre}» no tiene las columnas de Hanwei. Se requieren: ${ENCABEZADOS.join(', ')}.`,
        );
      continue;
    }
    const nombres = datos[indice].map(normalizar);
    const faltantes = ENCABEZADOS.filter((c) => !nombres.includes(c));
    if (faltantes.length)
      throw new BadRequestException(
        `Hoja «${nombre}»: faltan columnas de Hanwei: ${faltantes.join(', ')}.`,
      );
    if (ENCABEZADOS.some((c) => nombres.filter((n) => n === c).length !== 1))
      throw new BadRequestException(
        `Hoja «${nombre}»: hay columnas repetidas; conserva una sola columna por campo.`,
      );
    const columnas = Object.fromEntries(
      ENCABEZADOS.map((c) => [c, nombres.indexOf(c)]),
    );
    hojasLeidas++;
    for (let i = indice + 1; i < datos.length; i++) {
      const r = datos[i];
      if (!r.some((c) => texto(c))) continue;
      if (++total > MAX_FILAS)
        throw new BadRequestException(
          `El lote Hanwei supera ${MAX_FILAS} filas de datos por archivo.`,
        );
      const c = (nombre: (typeof ENCABEZADOS)[number]) => r[columnas[nombre]];
      const gas = texto(c('gas'))
        .toUpperCase()
        .replace(/₂/g, '2')
        .replace(/₃/g, '3');
      if (!gas) {
        omitir(nombre, i + 1, 'canal sin gas configurado');
        continue;
      }
      if (!/^[A-Z][A-Z0-9]{0,19}$/.test(gas)) {
        omitir(nombre, i + 1, 'Gas no válido');
        continue;
      }
      const medida = unidad(c('unit'));
      if (
        !medida ||
        (gas === 'LEL' && medida !== '%LEL') ||
        (gas === 'O2' && medida !== '%vol') ||
        (medida === '%LEL' && gas !== 'LEL') ||
        (medida === '%vol' && gas !== 'O2')
      ) {
        omitir(nombre, i + 1, 'Unit ausente o incompatible con el gas');
        continue;
      }
      const valor = numero(c('value'));
      if (valor === null) {
        omitir(nombre, i + 1, 'Value ausente o no numérico');
        continue;
      }
      const fechaLocal = fechaHanwei(
        c('date'),
        !!libro.Workbook?.WBProps?.date1904,
      );
      if (!fechaLocal) {
        omitir(nombre, i + 1, 'Date inválida; usa DD/MM/AAAA HH:mm:ss');
        continue;
      }
      if (normalizar(c('alarm')) === 'ol') {
        omitir(
          nombre,
          i + 1,
          'Alarm OL: el valor no se usa como concentración confiable',
        );
        continue;
      }
      const serie = serieValida(c('serial number'));
      if (serie) series.add(serie);
      else sinSerie++;
      const equipo = serie ?? SIN_DETECTOR;
      // Los límites del catálogo de gases tóxicos se expresan en ppm.
      const valorImportado = medida === 'ppb' ? valor / 1000 : valor;
      const unidadImportada = medida === 'ppb' ? 'ppm' : medida;
      if (medida === 'ppb') ppbConvertidas++;
      const operador = texto(c('operator'));
      const control = [...operador].some(
        (l) => l.charCodeAt(0) < 32 || l.charCodeAt(0) === 127,
      );
      if (control) operadorInvalido++;
      const alarma = texto(c('alarm'));
      const evento =
        alarma && normalizar(alarma) !== 'normal'
          ? `Hanwei: ${alarma}`.slice(0, 100)
          : null;
      filas.push({
        gas,
        equipo,
        origen: 'hanwei',
        usuario: control ? null : operador.slice(0, 200) || null,
        organizacion: null,
        grupo: null,
        zona: texto(c('location')).slice(0, 200) || null,
        fechaLocal,
        zonaHoraria: null,
        modo: null,
        bomba: null,
        valor: valorImportado,
        unidad: unidadImportada,
        longitud: null,
        latitud: null,
        evento,
        eventos: evento ? [evento] : [],
        esPrueba: false,
        stelEquipo: null,
        twaEquipo: null,
        hash: hashLectura(
          gas,
          equipo,
          fechaLocal,
          valorImportado,
          unidadImportada,
        ),
      });
    }
  }
  if (!hojasLeidas)
    throw new BadRequestException(
      'El Excel de Hanwei está vacío o no tiene una hoja de registros.',
    );
  if (series.size && sinSerie)
    throw new BadRequestException(
      'El archivo Hanwei mezcla lecturas con serie válida y sin serie. Corrige las series o separa los detectores en archivos distintos antes de importar; no se guardó ninguna lectura.',
    );
  const notas = [
    `Hanwei: ${total} filas revisadas; ${filas.length} lecturas válidas; ${omitidas} filas omitidas.`,
  ];
  if (motivos.size)
    notas.push(
      [...motivos].map(([m, n]) => `${n}: ${m}`).join('; ') +
        '. ' +
        ejemplos.join('; ') +
        '.',
    );
  if (!series.size)
    notas.push(
      'Serial Number no identifica el detector: selecciona uno del catálogo o registra su serie antes de importar.',
    );
  if (ppbConvertidas)
    notas.push(
      `${ppbConvertidas} lecturas convertidas de ppb a ppm (valor / 1000) para usar la misma unidad que los límites; el original conserva los valores fuente.`,
    );
  if (operadorInvalido)
    notas.push(
      `No se asignó operador en ${operadorInvalido} lecturas porque Operator contiene caracteres de control. El original se conserva sin modificaciones.`,
    );
  if (!filas.length)
    throw new BadRequestException(
      'El archivo Hanwei no contiene lecturas válidas. ' + notas.join(' '),
    );
  return {
    filas,
    total,
    omitidas,
    tipo: 'hanwei',
    serieEnArchivo: series.size > 0,
    nota: notas.join(' '),
  };
}

export const parserHanwei = declararParser({
  origen: 'hanwei',
  marca: 'Hanwei',
  aportes: { hanwei: ['lecturas', 'eventos'] },
  serieEnArchivo: true,
  acepta(nombreArchivo, buffer) {
    if (/\.xls$/i.test(nombreArchivo)) return true;
    if (!/\.xlsx$/i.test(nombreArchivo) || !buffer || !esLibro(buffer))
      return false;
    try {
      const libro = XLSX.read(buffer, { type: 'buffer', sheetRows: 20 });
      return libro.SheetNames.some(
        (n) =>
          encabezado(
            XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[n], {
              header: 1,
              raw: true,
              defval: null,
              blankrows: true,
            }),
          ) >= 0,
      );
    } catch {
      return /hanwei/i.test(nombreArchivo);
    }
  },
  parsear: parsearHanwei,
  mensajeSinDatos:
    'Se espera un export Hanwei .xls o .xlsx con Serial Number, Operator, Location, Channel, Gas, Unit, Alarm, Value y Date.',
  comprobarCadencia: () => true,
});
