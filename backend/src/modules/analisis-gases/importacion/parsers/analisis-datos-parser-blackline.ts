import { BadRequestException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import {
  cellText,
  normalizarTexto,
} from '../../../../common/excel/excel-parsing.util';
import { eventosDetectoresExcel } from '../../detectores';
import type {
  FilaLectura,
  LimitesLeidos,
  ResultadoParseo,
  TipoExport,
} from './analisis-datos-parser';
import { declararParser } from './analisis-datos-parser';
import {
  EVENTOS_PRUEBA,
  eventoPrincipal,
  prioridadEvento,
} from '../../jornadas/analisis-datos-eventos';
import {
  fechaLocalValidada,
  hashLectura,
  HORA_EXPORT,
  parseFechaLocal,
  parseNumero,
  serieDetector,
} from './analisis-datos-parseo-comun';

/**
 * Columna de la lectura instantánea. El export crudo la llama "Sensor Reading";
 * la tabla dinámica de la consola, "Promedio de Sensor Reading (Err Adj)" —
 * mismo dato agrupado por minuto, así que las ráfagas de 10 s se aplastan.
 */
/** Lectura instantánea tal como la transmitió el detector. */
const NOMBRES_LECTURA_CRUDA = [
  'sensor reading',
  'reading',
  'sensor reading (err adj)',
];
/**
 * Lectura ya agregada por la tabla dinámica de la consola. No es la misma
 * medida: el pivot agrupa por minuto, así que aplasta las ráfagas de 10 s. El
 * mínimo real de O₂ del 2026-08-24 —19.5 %vol, el que hizo sonar la alarma—
 * sale de ahí como 19.55, un valor que el detector nunca midió y que además
 * cae del lado bueno del setpoint.
 */
const NOMBRES_LECTURA_PROMEDIADA = [
  'promedio de sensor reading (err adj)',
  'promedio de sensor reading',
];
const NOMBRES_LECTURA = [
  ...NOMBRES_LECTURA_CRUDA,
  ...NOMBRES_LECTURA_PROMEDIADA,
];

/** Sensores por fila que se leen en el export ancho (DeviceLog llega a 11). */
const MAX_SENSORES_ANCHO = 12;

/**
 * El mismo sensor de O₂ llega como "%vol" en el Device Log y como "vol" en el
 * Device Report. Sin unificar, la pantalla los trata como dos series.
 */
function normalizarUnidad(unidad: string): string {
  const t = unidad.trim();
  if (normalizarTexto(t) === 'vol') return '%vol';
  return t;
}

/**
 * Quita las lecturas repetidas dentro de un mismo archivo conservando la fila
 * con más contexto (evento más informativo, STEL/TWA del equipo). Va antes del
 * hash a propósito: el evento no entra en el hash, así que sin esto el mismo
 * pico entraría tres veces y el gráfico dibujaría tres puntos encima.
 *
 * Los eventos de las filas descartadas no se pierden: se juntan en `eventos`.
 * Quedarse solo con el más informativo borró el "High threshold ended" de las
 * 06:39:28, y con él el único dato del detector que dice cuándo terminó la
 * alarma del 2026-08-24.
 */
function deduplicarFilas(filas: FilaLectura[]): FilaLectura[] {
  const mejor = new Map<string, FilaLectura>();
  const eventos = new Map<string, Set<string>>();
  const prueba = new Set<string>();
  const peso = (f: FilaLectura) =>
    prioridadEvento(f.evento) +
    (f.stelEquipo === null ? 0 : 1) +
    (f.twaEquipo === null ? 0 : 1);
  for (const f of filas) {
    const previa = mejor.get(f.hash);
    if (!previa || peso(f) > peso(previa)) mejor.set(f.hash, f);
    const vistos = eventos.get(f.hash) ?? new Set<string>();
    for (const e of f.eventos) vistos.add(e);
    eventos.set(f.hash, vistos);
    if (f.esPrueba) prueba.add(f.hash);
  }
  return [...mejor.values()].map((f) => {
    const todos = [...(eventos.get(f.hash) ?? [])].sort();
    return {
      ...f,
      eventos: todos,
      evento: eventoPrincipal(todos),
      esPrueba: prueba.has(f.hash),
    };
  });
}

function textoONull(v: unknown, max: number): string | null {
  const t = cellText(v).trim();
  return t ? t.slice(0, max) : null;
}

/** Encabezados del export de Blackline → índice de columna (0-based). */
function mapearColumnas(fila: ExcelJS.Row): Record<string, number> {
  const idx: Record<string, number> = {};
  fila.eachCell({ includeEmpty: false }, (cell, col) => {
    idx[normalizarTexto(cellText(cell.value))] = col - 1;
  });
  return idx;
}

/**
 * Igual que `mapearColumnas` pero unificando los dos dialectos del formato
 * ancho: el Device Log escribe "Sensor 1 Type" y el Device Report
 * "Sensor_1_Gas". Los guiones bajos pasan a espacios y los espacios repetidos
 * se colapsan, así una sola lista de nombres cubre ambos.
 */
function mapearColumnasAncho(fila: ExcelJS.Row): Record<string, number> {
  const idx: Record<string, number> = {};
  fila.eachCell({ includeEmpty: false }, (cell, col) => {
    idx[
      normalizarTexto(cellText(cell.value))
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
    ] = col - 1;
  });
  return idx;
}

/**
 * Fecha del Device Report: "8/24/26 5:35" (M/D/YY, sin segundos). Solo se usa
 * cuando `parseFechaLocal` no reconoce la celda.
 */
const FECHA_CORTA = new RegExp(
  String.raw`^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})[ ,T]+` + HORA_EXPORT + '$',
);

function parseFechaCorta(texto: string): string | null {
  const m = texto.trim().match(FECHA_CORTA);
  if (!m) return null;
  const anio = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return fechaLocalValidada(
    anio,
    Number(m[1]),
    Number(m[2]),
    m[4],
    m[5],
    m[6],
    m[7],
  );
}

function columna(idx: Record<string, number>, ...nombres: string[]): number {
  for (const n of nombres) {
    const i = idx[n];
    if (i !== undefined) return i;
  }
  return -1;
}

/**
 * Columnas de límite de las tablas dinámicas de la consola. La tabla las
 * escribe con el prefijo del agregado ("Promedio de Low Limit") aunque el
 * valor sea constante para todo el gas.
 */
const NOMBRES_LIMITE = {
  inferior: [
    'low limit',
    'promedio de low limit',
    'low alarm',
    'low set point',
  ],
  superior: [
    'high limit',
    'promedio de high limit',
    'high alarm',
    'high set point',
  ],
  stel: ['stel limit', 'promedio de stel limit'],
  twa: ['twa limit', 'promedio de twa limit'],
  sobre: ['over limit', 'promedio de over limit'],
};

/**
 * Lee los límites que el propio export declara, uno por gas. No se aplican:
 * se guardan para enseñárselos al ingeniero junto a los vigentes, porque el
 * "Low Limit" de O₂ llega como 25 %vol —imposible como setpoint— y el "High
 * Limit" resulta ser el mismo número que el "TWA Limit".
 */
function leerLimitesEquipo(
  datos: ExcelJS.Row[],
  idx: Record<string, number>,
): LimitesLeidos[] {
  const cGas = columna(idx, 'sensor type');
  const cUnidad = columna(idx, 'units', 'unit', 'sensor units', 'sensor unit');
  const cols = {
    limiteInferior: columna(idx, ...NOMBRES_LIMITE.inferior),
    limiteSuperior: columna(idx, ...NOMBRES_LIMITE.superior),
    stel: columna(idx, ...NOMBRES_LIMITE.stel),
    twa: columna(idx, ...NOMBRES_LIMITE.twa),
    sobreLimite: columna(idx, ...NOMBRES_LIMITE.sobre),
  };
  const claves = Object.keys(cols) as Array<keyof typeof cols>;
  if (cGas < 0 || claves.every((k) => cols[k] < 0)) return [];

  const porGas = new Map<string, LimitesLeidos>();
  for (const row of datos) {
    const gas = cellText(row.getCell(cGas + 1).value)
      .trim()
      .toUpperCase()
      .slice(0, 20);
    if (!gas) continue;
    const l = porGas.get(gas) ?? {
      gas,
      unidad: '',
      limiteInferior: null,
      limiteSuperior: null,
      stel: null,
      twa: null,
      sobreLimite: null,
    };
    // El primer valor no nulo manda: la tabla repite el mismo límite en todas
    // las filas del gas, pero deja en blanco las de los gases que no lo tienen.
    for (const clave of claves) {
      if (l[clave] === null && cols[clave] >= 0)
        l[clave] = parseNumero(row.getCell(cols[clave] + 1).value);
    }
    if (!l.unidad && cUnidad >= 0)
      l.unidad = normalizarUnidad(
        cellText(row.getCell(cUnidad + 1).value),
      ).slice(0, 20);
    porGas.set(gas, l);
  }
  return [...porGas.values()].filter((l) => claves.some((k) => l[k] !== null));
}

// ── Servicio ──────────────────────────────────────────────────────────────────

export async function parsearExcel(buffer: Buffer): Promise<ResultadoParseo> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw new BadRequestException(
      'No se pudo leer el archivo. Debe ser un Excel (.xlsx) exportado desde Blackline.',
    );
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new BadRequestException('El libro no tiene hojas.');

  const filasExcel: ExcelJS.Row[] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    filasExcel.push(row);
  });
  const lecturas = parsearLecturasExcel(filasExcel);
  const eventosDetectores = eventosDetectoresExcel(filasExcel, parseFechaLocal);
  if (
    !lecturas.filas.length &&
    !lecturas.limites?.length &&
    eventosDetectores.length
  ) {
    return {
      ...lecturas,
      // Se conserva en el historial, pero no cuenta como export de exposición.
      tipo: 'desconocido',
      total: eventosDetectores.length,
      omitidas: 0,
      eventosDetectores,
      nota: 'Se actualizaron los eventos de los detectores. Este archivo no aporta lecturas de exposición.',
    };
  }
  return { ...lecturas, eventosDetectores };
}

function parsearLecturasExcel(filasExcel: ExcelJS.Row[]): ResultadoParseo {
  if (filasExcel.length === 0)
    return { filas: [], total: 0, omitidas: 0, tipo: 'desconocido' };

  // El encabezado puede no estar en la primera fila.
  let idxEncabezado = -1;
  let idx: Record<string, number> = {};
  for (let i = 0; i < Math.min(filasExcel.length, 20); i++) {
    const candidato = mapearColumnas(filasExcel[i]);
    if (
      columna(candidato, 'sensor type') >= 0 &&
      columna(candidato, ...NOMBRES_LECTURA) >= 0
    ) {
      idxEncabezado = i;
      idx = candidato;
      break;
    }
  }
  if (idxEncabezado < 0) {
    // El export de TWA trae "Sensor Type" y el acumulado, pero ninguna
    // lectura instantánea: no puede ser una serie. Aun así vale la pena
    // importarlo, porque es el único que declara el "TWA Limit" del equipo.
    for (let i = 0; i < Math.min(filasExcel.length, 20); i++) {
      const candidato = mapearColumnas(filasExcel[i]);
      if (
        columna(candidato, 'sensor type') >= 0 &&
        columna(candidato, 'twa reading', 'promedio de twa reading') >= 0
      ) {
        const datos = filasExcel.slice(i + 1);
        const limites = leerLimitesEquipo(datos, candidato);
        if (limites.length > 0)
          return {
            filas: [],
            total: datos.length,
            omitidas: datos.length,
            limites,
            tipo: 'pivot-twa',
            nota: 'Este export trae el TWA acumulado, no la lectura instantánea: no se importa como serie. Sí aporta el "TWA Limit" que declara el equipo.',
          };
        throw new BadRequestException(
          'Este export solo trae el TWA acumulado, no la lectura instantánea, así que no se puede dibujar como serie. El TWA ya viene dentro del export con "STEL Reading"/"TWA Reading": importa ese archivo.',
        );
      }
    }
    return parsearFilasAncho(filasExcel);
  }

  // El pivot de "Promedio de Sensor Reading" mide otra cosa que el detector:
  // agrupa por minuto y aplasta las ráfagas de 10 s. Importarlo como serie
  // mete una lectura que nunca existió al lado de la buena —el 06:39:14 del
  // 2026-08-24 llega como O₂ 19.55 mientras los otros tres exports traen el
  // 19.5 que disparó la alarma— y como el valor entra en el hash de
  // identidad, las dos conviven en el mismo segundo. Se importa solo por sus
  // columnas de límite, igual que el de TWA.
  const datosPivot = filasExcel.slice(idxEncabezado + 1);
  if (
    columna(idx, ...NOMBRES_LECTURA_CRUDA) < 0 &&
    columna(idx, ...NOMBRES_LECTURA_PROMEDIADA) >= 0
  ) {
    const limites = leerLimitesEquipo(datosPivot, idx);
    if (limites.length > 0)
      return {
        filas: [],
        total: datosPivot.length,
        omitidas: datosPivot.length,
        limites,
        tipo: 'pivot-promedio',
        nota:
          'Este export promedia las lecturas por minuto, así que no es la serie del detector: no se importa como tal. ' +
          'Sí aporta los límites que declara el equipo. La serie real está en el export con "Sensor Reading".',
      };
    throw new BadRequestException(
      'Este export trae la lectura promediada por minuto, no la que transmitió el detector, así que no se puede dibujar como serie. Importa el export con "Sensor Reading" (el que además trae "STEL Reading"/"TWA Reading").',
    );
  }

  const cGas = columna(idx, 'sensor type');
  const cFecha = columna(
    idx,
    'date/time',
    'date time',
    'datetime',
    'fecha/hora',
    'incident date',
  );
  const cValor = columna(idx, ...NOMBRES_LECTURA);
  const cUnidad = columna(idx, 'units', 'unit', 'sensor units', 'sensor unit');
  const cStel = columna(
    idx,
    'stel reading',
    'stel',
    'promedio de stel reading',
  );
  const cTwa = columna(idx, 'twa reading', 'twa', 'promedio de twa reading');
  const cPico = columna(idx, 'peak reading');
  const cEvento = columna(idx, 'event type', 'event_type');
  // La tabla dinámica no trae "Device ID": el número de equipo va en "User".
  const cEquipo = columna(idx, 'device id', 'device', 'user');
  const cUsuario = columna(idx, 'user');
  const cOrg = columna(idx, 'organization');
  const cGrupo = columna(idx, 'group');
  const cZona = columna(idx, 'zone name', 'zone');
  const cTz = columna(idx, 'time zone', 'timezone');
  const cModo = columna(idx, 'mode');
  const cBomba = columna(idx, 'pump');
  const cLon = columna(idx, 'longitude');
  const cLat = columna(idx, 'latitude');
  if (cFecha < 0 || cEquipo < 0 || cUnidad < 0)
    return parsearFilasAncho(filasExcel);

  const celda = (row: ExcelJS.Row, c: number): unknown =>
    c < 0 ? null : row.getCell(c + 1).value;

  const filas: FilaLectura[] = [];
  let omitidas = 0;
  const datos = filasExcel.slice(idxEncabezado + 1);
  for (const row of datos) {
    const gas = cellText(celda(row, cGas)).trim().toUpperCase().slice(0, 20);
    const equipoRaw = cellText(celda(row, cEquipo)).trim();
    const equipo = equipoRaw ? serieDetector(equipoRaw) : '';
    const fechaLocal = parseFechaLocal(celda(row, cFecha));
    const valor = parseNumero(celda(row, cValor));
    const unidad = normalizarUnidad(cellText(celda(row, cUnidad))).slice(0, 20);
    if (!gas || !equipo || !fechaLocal || valor === null || !unidad) {
      omitidas += 1;
      continue;
    }
    const usuario = textoONull(celda(row, cUsuario), 200);
    const longitud = parseNumero(celda(row, cLon));
    const latitud = parseNumero(celda(row, cLat));
    // "Peak Reading" no trae un número sino la marca "Peak": es el instante
    // que el detector guardó como pico del episodio.
    const evento =
      textoONull(celda(row, cEvento), 60) ??
      (cellText(celda(row, cPico)).trim() ? 'Peak reading' : null);
    const hash = hashLectura(gas, equipo, fechaLocal, valor, unidad);
    filas.push({
      gas,
      equipo,
      origen: 'blackline',
      usuario,
      organizacion: textoONull(celda(row, cOrg), 200),
      grupo: textoONull(celda(row, cGrupo), 200),
      zona: textoONull(celda(row, cZona), 200),
      fechaLocal,
      zonaHoraria: textoONull(celda(row, cTz), 60),
      modo: textoONull(celda(row, cModo), 80),
      bomba: textoONull(celda(row, cBomba), 20),
      valor,
      unidad,
      longitud,
      latitud,
      evento,
      eventos: evento ? [evento] : [],
      esPrueba: EVENTOS_PRUEBA.has(normalizarTexto(evento ?? '')),
      stelEquipo: parseNumero(celda(row, cStel)),
      twaEquipo: parseNumero(celda(row, cTwa)),
      hash,
    });
  }
  return {
    filas: deduplicarFilas(filas),
    total: datos.length,
    omitidas,
    limites: leerLimitesEquipo(datos, idx),
    tipo: 'largo',
  };
}

/**
 * Formato ancho de Blackline: un instante por fila y los sensores repartidos
 * en columnas ("Sensor 1 Type"/"Sensor 1 Reading"/"Sensor 1 Unit" en el
 * Device Log, "Sensor_1_Gas"/"Sensor_1_Reading"/"Sensor_1_Unit" en el Device
 * Report). Es el único formato que trae "Event Type", y por tanto las
 * alarmas, el Gas bump y las ráfagas de 10 s con su contexto.
 *
 * El Device Log declara hasta 11 sensores aunque solo 3 estén conectados: un
 * par sin nombre de gas se descarta aunque traiga lectura (Sensor 4 llega con
 * 0.0000 ppm y sin tipo). Las filas de servicio ("Logged on", "Device
 * status") no traen ninguna lectura: cuentan como omitidas, no como error.
 */
function parsearFilasAncho(filasExcel: ExcelJS.Row[]): ResultadoParseo {
  const nombresFecha = [
    'date/time',
    'date time',
    'datetime',
    'user_datetime',
    'user datetime',
    'fecha/hora',
  ];

  let idxEncabezado = -1;
  let idx: Record<string, number> = {};
  for (let i = 0; i < Math.min(filasExcel.length, 20); i++) {
    const candidato = mapearColumnasAncho(filasExcel[i]);
    const tieneFecha = columna(candidato, ...nombresFecha) >= 0;
    const tieneSensor =
      columna(candidato, 'sensor 1 type', 'sensor 1 gas') >= 0 &&
      columna(candidato, 'sensor 1 reading') >= 0;
    if (tieneFecha && tieneSensor) {
      idxEncabezado = i;
      idx = candidato;
      break;
    }
  }
  if (idxEncabezado < 0)
    return {
      filas: [],
      total: filasExcel.length,
      omitidas: filasExcel.length,
      tipo: 'desconocido',
    };

  // Los dos exports anchos se distinguen por cómo nombran el sensor: el
  // Device Report escribe "Sensor_1_Gas" y el Device Log "Sensor 1 Type".
  // Importa saberlo porque solo el Report trae la fila de "Gas bump", y
  // porque cada uno tiene lecturas que al otro le faltan.
  const tipo: TipoExport =
    columna(idx, 'sensor 1 gas') >= 0 ? 'device-report' : 'device-log';

  const cFecha = columna(idx, ...nombresFecha);
  const cEquipo = columna(idx, 'device id', 'unit_id', 'unit id', 'device');
  const cEvento = columna(idx, 'event type', 'event_type');
  const cUsuario = columna(idx, 'user', 'device_user_name', 'device user name');
  const cOrg = columna(idx, 'organization');
  const cGrupo = columna(idx, 'group');
  const cZona = columna(idx, 'zone name', 'zone');
  const cTz = columna(idx, 'time zone', 'timezone');
  const cModo = columna(idx, 'mode');
  const cBomba = columna(idx, 'pump');
  const cLon = columna(idx, 'longitude');
  const cLat = columna(idx, 'latitude');
  if (cEquipo < 0)
    return {
      filas: [],
      total: filasExcel.length - 1,
      omitidas: filasExcel.length - 1,
      tipo,
    };

  // Columnas de cada sensor, resueltas una sola vez.
  const sensores: { cTipo: number; cValor: number; cUnidad: number }[] = [];
  for (let n = 1; n <= MAX_SENSORES_ANCHO; n++) {
    const cTipo = columna(idx, `sensor ${n} type`, `sensor ${n} gas`);
    const cValor = columna(idx, `sensor ${n} reading`);
    const cUnidad = columna(idx, `sensor ${n} unit`, `sensor ${n} units`);
    if (cTipo >= 0 && cValor >= 0) sensores.push({ cTipo, cValor, cUnidad });
  }
  if (sensores.length === 0)
    return {
      filas: [],
      total: filasExcel.length - 1,
      omitidas: filasExcel.length - 1,
      tipo,
    };

  const celda = (row: ExcelJS.Row, c: number): unknown =>
    c < 0 ? null : row.getCell(c + 1).value;

  const filas: FilaLectura[] = [];
  let omitidas = 0;
  const datos = filasExcel.slice(idxEncabezado + 1);
  for (const row of datos) {
    const equipoRaw = cellText(celda(row, cEquipo)).trim();
    const equipo = equipoRaw ? serieDetector(equipoRaw) : '';
    const fechaLocal =
      parseFechaLocal(celda(row, cFecha)) ??
      parseFechaCorta(cellText(celda(row, cFecha)));
    if (!equipo || !fechaLocal) {
      omitidas += 1;
      continue;
    }
    const evento = textoONull(celda(row, cEvento), 60);
    const esPrueba = EVENTOS_PRUEBA.has(normalizarTexto(evento ?? ''));
    const usuario = textoONull(celda(row, cUsuario), 200);
    const longitud = parseNumero(celda(row, cLon));
    const latitud = parseNumero(celda(row, cLat));
    const organizacion = textoONull(celda(row, cOrg), 200);
    const grupo = textoONull(celda(row, cGrupo), 200);
    const zona = textoONull(celda(row, cZona), 200);
    const zonaHoraria = textoONull(celda(row, cTz), 60);
    const modo = textoONull(celda(row, cModo), 80);
    const bomba = textoONull(celda(row, cBomba), 20);

    let leidas = 0;
    for (const sensor of sensores) {
      const gas = cellText(celda(row, sensor.cTipo))
        .trim()
        .toUpperCase()
        .slice(0, 20);
      const valor = parseNumero(celda(row, sensor.cValor));
      const unidad = normalizarUnidad(
        cellText(celda(row, sensor.cUnidad)),
      ).slice(0, 20);
      // Sin nombre de gas la lectura no se puede atribuir a nada (Sensor 4
      // del Device Log): se descarta en silencio, no es un error de la fila.
      if (!gas || valor === null || !unidad) continue;
      const hash = hashLectura(gas, equipo, fechaLocal, valor, unidad);
      filas.push({
        gas,
        equipo,
        origen: 'blackline',
        usuario,
        organizacion,
        grupo,
        zona,
        fechaLocal,
        zonaHoraria,
        modo,
        bomba,
        valor,
        unidad,
        longitud,
        latitud,
        evento,
        eventos: evento ? [evento] : [],
        esPrueba,
        stelEquipo: null,
        twaEquipo: null,
        hash,
      });
      leidas += 1;
    }
    if (leidas === 0) omitidas += 1;
  }
  return { filas: deduplicarFilas(filas), total: datos.length, omitidas, tipo };
}

export const parserBlackline = declararParser({
  origen: 'blackline',
  marca: 'Blackline',
  aportes: {
    'device-log': ['lecturas', 'eventos'],
    'device-report': ['lecturas', 'eventos'],
    largo: ['lecturas', 'exposicion'],
    'pivot-promedio': ['limites'],
    'pivot-twa': ['limites'],
  },
  serieEnArchivo: true,
  /**
   * Los tres exports que arman el gráfico. Ninguno basta solo: el Device Log
   * deja tramos de 10 a 30 min sin filas que el largo (STEL.xlsx) cubre cada
   * 5 min, el largo no trae las alarmas con su hora exacta y solo el Device
   * Report trae el Gas bump. Importar uno sin los otros dibujó huecos que no
   * existieron en la jornada del 2026-08-24; por eso se exigen juntos, por
   * equipo, y el lote se rechaza entero si falta alguno.
   */
  obligatorios: {
    tipos: ['largo', 'device-log', 'device-report'],
    nombres: {
      largo: 'STEL (STEL.xlsx)',
      'device-log': 'Device Log (DeviceLog.xlsx)',
      'device-report': 'Device Report (DATA <n.º de serie>.xlsx)',
    },
    explicacion:
      'De Blackline se suben juntos el STEL, el Device Log y el Device Report de cada equipo; ' +
      'por separado el gráfico muestra huecos que no existieron o cuenta la prueba con gas como exposición. PROMEDIO y TWA son opcionales.',
  },
  // Es el parser por defecto: recibe lo que ningún otro reclama y, si no
  // reconoce las columnas, responde con lo que esperaba encontrar.
  acepta: () => true,
  parsear: parsearExcel,
  mensajeSinDatos:
    'El archivo no tiene lecturas reconocibles. Se acepta el export largo de Blackline ("Sensor Type", "Date/Time", "Device ID", "Sensor Reading", "Units"/"Sensor Units") y el ancho del Device Log / Device Report ("Date/Time" o "User_DateTime" más "Sensor 1 Type"/"Sensor 1 Reading").',
  comprobarCadencia: (resultado) => resultado.tipo === 'largo',
});
