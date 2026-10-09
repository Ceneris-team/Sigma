/**
 * Cruza el libro de QA contra la ejecucion real de Jest.
 *
 *   npm run test:trazabilidad
 *   npm run test:trazabilidad -- --patron=qa-cp
 *   npm run test:trazabilidad -- --json=reportes/jest.json      (reusa una corrida)
 *   npm run test:trazabilidad -- --libro=../../ia/entre/QA_Casos_de_Prueba_y_RTM.xlsx
 *
 * El libro `qa/minsur/_trabajo/QA_Casos_de_Prueba_y_RTM.xlsx` es el catalogo: dice que casos
 * existen, que requisito cubre cada uno y en que estado los dejo QA a mano.
 * Jest es el ejecutor: cada `describe` que empieza con CP-nnn es la ejecucion
 * automatica de ese caso. Este script compara las dos listas y responde tres
 * preguntas que ninguna de las dos contesta sola:
 *
 *   1. Que casos del libro ya corren solos y que casos siguen siendo manuales.
 *   2. Si el estado escrito en el libro sigue siendo cierto hoy.
 *   3. Que requisito de la RTM queda verde, rojo o a medias.
 *
 * Sale con codigo != 0 cuando una prueba falla de verdad o cuando el libro
 * afirma algo que la ejecucion contradice: eso es lo que se vigila en CI.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { spawnSync } from 'child_process';
import { dirname, join, basename, resolve } from 'path';
import { fileURLToPath } from 'url';
import { hostname, userInfo } from 'os';
import ExcelJS from 'exceljs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'reportes');

const arg = (n, def) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const libroEntrada = resolve(
  raiz,
  arg('libro', 'qa/minsur/_trabajo/QA_Casos_de_Prueba_y_RTM.xlsx'),
);
const jsonReusado = arg('json', null);
const patron = arg('patron', null);
const libroSalida = join(carpeta, 'QA_Casos_de_Prueba_y_RTM_ejecutado.xlsx');
const jsonJest = join(carpeta, 'jest.json');

// Columnas del libro, 1-based. Si el libro cambia de forma, se cambian aqui.
const CP = {
  id: 1,
  requisito: 2,
  tipo: 3,
  prioridad: 4,
  esperado: 8,
  obtenido: 9,
  estado: 10,
  defecto: 11,
  ejecutor: 12,
  fecha: 13,
};
const RTM = { id: 1, requisito: 2, casos: 6, cobertura: 8, estado: 9 };

mkdirSync(carpeta, { recursive: true });

/**
 * Sello de la corrida. Una captura de pantalla sin fecha, maquina y version no
 * sirve como evidencia: no se puede repetir ni fechar. Va al terminal, al txt y
 * al libro, para que los tres digan lo mismo.
 */
const dosDig = (n) => String(n).padStart(2, '0');
const ahora = new Date();
const fechaHoy = `${dosDig(ahora.getDate())}/${dosDig(ahora.getMonth() + 1)}/${ahora.getFullYear()}`;
const horaHoy = `${dosDig(ahora.getHours())}:${dosDig(ahora.getMinutes())}:${dosDig(ahora.getSeconds())}`;
const versionJest = JSON.parse(
  readFileSync(join(raiz, 'node_modules', 'jest', 'package.json'), 'utf8'),
).version;
const sello = {
  cuando: `${fechaHoy} ${horaHoy}`,
  quien: `${userInfo().username}@${hostname()}`,
  entorno: `Node ${process.version} | Jest ${versionJest} | ${process.platform}`,
  comando: ['node', 'scripts/qa-trazabilidad.mjs', ...process.argv.slice(2)].join(' '),
};

// ── 1. La ejecucion de Jest ──────────────────────────────────────────────────
if (!jsonReusado) {
  // Jest dibuja su progreso borrando lineas; como proceso hijo ese borrado no
  // llega al terminal y quedan decenas de bloques apilados. Se captura y solo
  // se muestra el resumen, o todo si algo se rompio.
  const bin = join(raiz, 'node_modules', 'jest', 'bin', 'jest.js');
  const j = spawnSync(
    process.execPath,
    [bin, ...(patron ? [patron] : []), '--json', `--outputFile=${jsonJest}`],
    { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  if (j.error) throw j.error;
  const consola = ((j.stdout ?? '') + (j.stderr ?? '')).replace(
    /\u001b\[[0-9;]*[A-Za-z]/g,
    '',
  );
  const i = consola.search(/^Test Suites:/m);
  process.stdout.write(
    (j.status === 0 && i >= 0 ? consola.slice(i) : consola) + '\n',
  );
}
const rutaJson = jsonReusado ? resolve(raiz, jsonReusado) : jsonJest;
if (!existsSync(rutaJson))
  throw new Error(`No existe la salida de Jest: ${rutaJson}`);
const jest = JSON.parse(readFileSync(rutaJson, 'utf8'));

/** Un `it.failing` verde significa que el defecto que documenta sigue ahi. */
const esDefectoAbierto = (a) => a.failing === true && a.status === 'passed';

/** CP-nnn -> lo que hizo Jest con ese caso. */
const ejecutado = new Map();
for (const suite of jest.testResults) {
  for (const a of suite.assertionResults) {
    const m =
      /(CP-\d+)/.exec(a.ancestorTitles.join(' ')) ?? /(CP-\d+)/.exec(a.title);
    if (!m) continue;
    const acc = ejecutado.get(m[1]) ?? {
      id: m[1],
      pruebas: 0,
      fallidas: 0,
      omitidas: 0,
      abiertos: 0,
      aserciones: 0,
      ms: 0,
      archivo: basename(suite.name),
      titulo: a.ancestorTitles[0] ?? '',
      errores: [],
    };
    acc.pruebas++;
    acc.aserciones += a.numPassingAsserts ?? 0;
    acc.ms += a.duration ?? 0;
    if (a.status === 'failed') {
      acc.fallidas++;
      acc.errores.push(a.title);
    }
    if (a.status === 'pending' || a.status === 'todo') acc.omitidas++;
    if (esDefectoAbierto(a)) {
      acc.abiertos++;
      acc.errores.push(`${a.title} (defecto abierto)`);
    }
    ejecutado.set(m[1], acc);
  }
}
// Un caso del libro agrupa varias pruebas: basta una roja para darlo por fallido.
for (const c of ejecutado.values()) {
  c.veredicto =
    c.fallidas || c.abiertos
      ? 'Fallido'
      : c.pruebas > c.omitidas
        ? 'Aprobado'
        : 'Pendiente';
}

// ── 2. El catalogo del libro ─────────────────────────────────────────────────
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(libroEntrada);
const hojaCP = wb.getWorksheet('Casos de Prueba');
const hojaRTM = wb.getWorksheet('RTM');
if (!hojaCP || !hojaRTM)
  throw new Error('El libro no tiene las hojas "Casos de Prueba" y "RTM"');

/** El texto plano de una celda, venga como cadena, formula o texto enriquecido. */
const texto = (celda) => {
  const v = celda?.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    return String(v.result ?? v.text ?? '');
  }
  return String(v);
};

const casos = [];
hojaCP.eachRow((fila, n) => {
  if (n === 1) return;
  const id = texto(fila.getCell(CP.id)).trim();
  if (!/^CP-\d+$/.test(id)) return;
  casos.push({
    id,
    fila: n,
    requisito: texto(fila.getCell(CP.requisito)).trim(),
    tipo: texto(fila.getCell(CP.tipo)).trim(),
    prioridad: texto(fila.getCell(CP.prioridad)).trim(),
    declarado: texto(fila.getCell(CP.estado)).trim() || 'Pendiente',
    defecto: texto(fila.getCell(CP.defecto)).trim(),
    obtenido: texto(fila.getCell(CP.obtenido)).trim(),
    jest: ejecutado.get(id) ?? null,
  });
});

const requisitos = [];
hojaRTM.eachRow((fila, n) => {
  if (n === 1) return;
  const id = texto(fila.getCell(RTM.id)).trim();
  if (!/^RQ-\d+$/.test(id)) return;
  requisitos.push({
    id,
    fila: n,
    nombre: texto(fila.getCell(RTM.requisito)).trim(),
    casos: texto(fila.getCell(RTM.casos)).match(/CP-\d+/g) ?? [],
  });
});

// ── 3. El cruce ──────────────────────────────────────────────────────────────
const enLibro = new Set(casos.map((c) => c.id));
const huerfanos = [...ejecutado.keys()].filter((id) => !enLibro.has(id)).sort();

/**
 * Una discrepancia es el libro afirmando algo que la ejecucion de hoy no
 * sostiene. Que un caso "Pendiente" ya corra solo no es discrepancia: es la
 * senal de que hay que firmarlo. Que un "Aprobado" salga rojo, si.
 */
const discrepancias = [];
for (const c of casos) {
  if (!c.jest) continue;
  if (c.declarado === c.jest.veredicto) continue;
  if (c.declarado === 'Pendiente') {
    discrepancias.push({
      ...c,
      clase: 'por-firmar',
      detalle: `Jest lo da por ${c.jest.veredicto} y el libro lo tiene Pendiente.`,
    });
  } else {
    discrepancias.push({
      ...c,
      clase: 'contradiccion',
      detalle: `El libro dice "${c.declarado}" y Jest lo da por ${c.jest.veredicto}.`,
    });
  }
}
// Un caso fallido tiene que llevar numero de defecto: lo pide la propia leyenda.
const sinDefecto = casos.filter(
  (c) =>
    (c.jest?.veredicto === 'Fallido' || c.declarado === 'Fallido') &&
    !c.defecto,
);
/**
 * Un rojo que el libro ya declara Fallido y con numero de defecto es un defecto
 * conocido y aceptado: no puede tener a CI en rojo para siempre. El que rompe el
 * build es el rojo nuevo, el que nadie firmo todavia.
 */
const esRojoConocido = (c) =>
  c.jest?.veredicto === 'Fallido' && c.declarado === 'Fallido' && !!c.defecto;

const estadoRequisito = (r) => {
  const suyos = r.casos
    .map((id) => casos.find((c) => c.id === id))
    .filter(Boolean);
  if (!suyos.length) return 'Sin cubrir';
  const auto = suyos.filter((c) => c.jest);
  if (!auto.length) return 'Pendiente';
  if (auto.some((c) => c.jest.veredicto === 'Fallido')) return 'Fallido';
  if (auto.length < suyos.length) return `Parcial (${auto.length}/${suyos.length})`;
  return 'Aprobado';
};
for (const r of requisitos) r.estado = estadoRequisito(r);

const automatizados = casos.filter((c) => c.jest);
const manuales = casos.filter((c) => !c.jest);
const resumen = {
  casos: casos.length,
  automatizados: automatizados.length,
  aprobados: automatizados.filter((c) => c.jest.veredicto === 'Aprobado').length,
  fallidos: automatizados.filter((c) => c.jest.veredicto === 'Fallido').length,
  rojosConocidos: automatizados.filter(esRojoConocido).length,
  rojosNuevos: automatizados.filter(
    (c) => c.jest.veredicto === 'Fallido' && !esRojoConocido(c),
  ).length,
  manuales: manuales.length,
  pruebas: automatizados.reduce((a, c) => a + c.jest.pruebas, 0),
  requisitos: requisitos.length,
  reqVerdes: requisitos.filter((r) => r.estado === 'Aprobado').length,
  reqSinCubrir: requisitos.filter((r) => r.estado === 'Sin cubrir').length,
};

// ── 4. El libro con la ejecucion escrita ─────────────────────────────────────
/**
 * Escribe respetando el formato de la columna y sin pisar lo que QA ya redacto.
 * `vacios` son los valores que cuentan como "todavia no hay nada aqui": para el
 * Estado, "Pendiente" es uno de ellos — significa que el caso no se ha
 * ejecutado, y en cuanto se ejecuta deja de ser cierto. Un Estado que QA si
 * decidio (Aprobado, Fallido, Bloqueado, No aplica) no se toca: si contradice a
 * Jest, sale como discrepancia, que es una decision de persona.
 */
const escribirSiVacio = (hoja, fila, col, valor, vacios = []) => {
  const celda = hoja.getRow(fila).getCell(col);
  const actual = texto(celda).trim();
  if (actual && !vacios.includes(actual)) return false;
  if (actual === valor) return false;
  celda.style = { ...hoja.getRow(2).getCell(col).style };
  celda.value = valor;
  return true;
};

let escritas = 0;
for (const c of automatizados) {
  const j = c.jest;
  const linea =
    `Ejecucion automatica (${j.archivo}): ${j.pruebas} prueba${j.pruebas === 1 ? '' : 's'}, ` +
    `${j.pruebas - j.fallidas - j.abiertos - j.omitidas} en verde` +
    (j.fallidas ? `, ${j.fallidas} en rojo` : '') +
    (j.abiertos ? `, ${j.abiertos} defecto(s) abierto(s)` : '') +
    `. Veredicto: ${j.veredicto}.`;
  if (escribirSiVacio(hojaCP, c.fila, CP.obtenido, linea)) escritas++;
  if (escribirSiVacio(hojaCP, c.fila, CP.estado, j.veredicto, ['Pendiente']))
    escritas++;
  if (escribirSiVacio(hojaCP, c.fila, CP.ejecutor, 'Jest (automatizado)'))
    escritas++;
  if (escribirSiVacio(hojaCP, c.fila, CP.fecha, fechaHoy)) escritas++;
}
// La RTM tiene la columna "Estado de ejecucion" en blanco por definicion: la
// llena la ejecucion, no el redactor. Aqui si se sobreescribe.
for (const r of requisitos) {
  const celda = hojaRTM.getRow(r.fila).getCell(RTM.estado);
  celda.style = { ...hojaRTM.getRow(2).getCell(RTM.estado).style };
  celda.value = r.estado;
}

// Hoja nueva con la evidencia: que caso corre en que archivo y con que numeros.
const nombreHoja = 'Ejecución automática';
if (wb.getWorksheet(nombreHoja))
  wb.removeWorksheet(wb.getWorksheet(nombreHoja).id);
const hojaAuto = wb.addWorksheet(nombreHoja);
hojaAuto.columns = [
  { header: 'Caso', width: 10 },
  { header: 'Requisito', width: 11 },
  { header: 'Tipo', width: 13 },
  { header: 'Prioridad', width: 11 },
  { header: 'Automatizado', width: 14 },
  { header: 'Estado en el libro', width: 18 },
  { header: 'Veredicto Jest', width: 15 },
  { header: 'Pruebas', width: 9 },
  { header: 'Aserciones', width: 11 },
  { header: 'ms', width: 8 },
  { header: 'Archivo de pruebas', width: 30 },
  { header: 'Observación', width: 70 },
];
hojaAuto.getRow(1).font = { bold: true };
hojaAuto.views = [{ state: 'frozen', ySplit: 1 }];
for (const c of casos) {
  const d = discrepancias.find((x) => x.id === c.id);
  hojaAuto.addRow([
    c.id,
    c.requisito,
    c.tipo,
    c.prioridad,
    c.jest ? 'Sí' : 'No',
    c.declarado,
    c.jest?.veredicto ?? '—',
    c.jest?.pruebas ?? '',
    c.jest?.aserciones ?? '',
    c.jest?.ms ?? '',
    c.jest?.archivo ?? '',
    d
      ? d.detalle
      : c.jest
        ? 'Coincide con el libro.'
        : 'Sin cobertura automática: se ejecuta a mano.',
  ]).alignment = { vertical: 'top', wrapText: true };
}
hojaAuto.addRow([]);
hojaAuto.addRow(['Sello de la corrida']).font = { bold: true };
for (const [k, v] of [
  ['Ejecutado', `${sello.cuando}  por ${sello.quien}`],
  ['Entorno', sello.entorno],
  ['Comando', sello.comando],
  ['Libro de origen', libroEntrada.replace(/\\/g, '/')],
])
  hojaAuto.addRow([k, v]);
hojaAuto.addRow([]);
hojaAuto.addRow([
  'Generado por backend/scripts/qa-trazabilidad.mjs desde la salida JSON de Jest.',
]).font = { italic: true };
hojaAuto.addRow([
  'Un "defecto abierto" es una prueba it.failing: hoy pasa porque el defecto sigue ahí, y se pondrá en rojo el día que se corrija.',
]).font = { italic: true };

await wb.xlsx.writeFile(libroSalida);

// ── 5. El veredicto en el terminal ───────────────────────────────────────────
const linea = '-'.repeat(78);
const L = [];
const say = (...s) => L.push(s.join(''));

say('TRAZABILIDAD QA -> JEST');
say('Plataforma San Martin | Modulo Analisis de datos de gases | Cerro Verde');
say(linea);
say(`Ejecutado:  ${sello.cuando}   por ${sello.quien}`);
say(`Entorno:    ${sello.entorno}`);
say(`Comando:    ${sello.comando}`);
say(`Libro:      ${libroEntrada.replace(/\\/g, '/')}`);
say(
  `Jest:       ${rutaJson.replace(/\\/g, '/')}${patron ? `   FILTRO ACTIVO: ${patron}` : ''}`,
);
if (patron)
  say(
    '            Aviso: con filtro, junit.xml y reporte-jest.html cubren solo',
    ' esa suite. Para la evidencia del modulo, usar npm run test:evidencia.',
  );
if (jsonReusado)
  say(
    `            Corrida reusada, no se volvio a ejecutar Jest. ` +
      `${jest.numTotalTests} pruebas, ${jest.numFailedTests} fallidas en toda la salida.`,
  );
say(linea);
say(
  `${resumen.casos} casos en el libro | ${resumen.automatizados} automatizados `,
  `(${resumen.aprobados} aprobados, ${resumen.fallidos} fallidos: ` +
    `${resumen.rojosConocidos} con defecto ya firmado, ${resumen.rojosNuevos} sin firmar) | ` +
    `${resumen.manuales} solo manuales`,
);
say(`${resumen.pruebas} pruebas de Jest atadas a un caso`);
say(
  `${resumen.requisitos} requisitos en la RTM | ${resumen.reqVerdes} en verde | ${resumen.reqSinCubrir} sin cubrir`,
);
say(linea, '\n');

say('CASOS CON EJECUCION AUTOMATICA', '');
for (const c of automatizados) {
  const j = c.jest;
  const marca =
    j.veredicto === 'Aprobado'
      ? '[OK]     '
      : esRojoConocido(c)
        ? `[${c.defecto}] `
        : '[FALLIDO]';
  say(
    `  ${marca} ${c.id}  ${c.requisito.padEnd(6)} ${String(j.pruebas).padStart(2)} pruebas  ${j.archivo}`,
  );
  for (const e of j.errores) say(`             ! ${e}`);
}
say('');

if (discrepancias.length) {
  say('DISCREPANCIAS ENTRE EL LIBRO Y LA EJECUCION', '');
  for (const d of discrepancias) {
    say(
      `  ${d.clase === 'contradiccion' ? '[CONTRADICCION]' : '[POR FIRMAR]   '} ${d.id}  ${d.detalle}`,
    );
  }
  say('');
}
if (sinDefecto.length) {
  say('CASOS FALLIDOS SIN NUMERO DE DEFECTO', '');
  for (const c of sinDefecto)
    say(
      `  [SIN DEFECTO]  ${c.id}  la leyenda del libro exige un numero en la columna Defecto.`,
    );
  say('');
}
if (huerfanos.length) {
  say('PRUEBAS SIN CASO EN EL LIBRO', '');
  for (const id of huerfanos)
    say(
      `  [HUERFANO]     ${id}  hay pruebas con esta etiqueta y ninguna fila que la declare.`,
    );
  say('');
}

say('REQUISITOS (RTM)', '');
for (const r of requisitos) {
  const marca =
    {
      Aprobado: '[OK]     ',
      Fallido: '[FALLIDO]',
      'Sin cubrir': '[HUECO]  ',
      Pendiente: '[MANUAL] ',
    }[r.estado] ?? '[PARCIAL]';
  say(
    `  ${marca} ${r.id}  ${r.estado.padEnd(14)} ${r.casos.join(', ') || 'sin casos'}`,
  );
}
say('');

say('CASOS QUE SIGUEN SIENDO MANUALES', '');
const porTipo = new Map();
for (const c of manuales)
  porTipo.set(c.tipo, [...(porTipo.get(c.tipo) ?? []), c.id]);
for (const [tipo, ids] of porTipo)
  say(
    `  ${(tipo || 'sin tipo').padEnd(13)} ${ids.length} casos: ${ids.join(', ')}`,
  );
say('');
say(linea);
say(`Libro con la ejecucion escrita: ${libroSalida.replace(/\\/g, '/')}`);
say(
  `Celdas rellenadas: ${escritas} (solo las que estaban vacias) + la columna Estado de ejecucion de la RTM.`,
);
say('El libro de origen no se modifica.');

const salida = L.join('\n');
process.stdout.write(salida + '\n');
const salidaTxt = join(carpeta, 'trazabilidad-qa.txt');
writeFileSync(salidaTxt, salida.replace(/\n/g, '\r\n'), 'utf8');
console.log(`\nResumen en texto: ${salidaTxt.replace(/\\/g, '/')}`);

// Rompen el build: el libro contradicho, un rojo que nadie firmo, un fallido sin
// numero de defecto y una prueba CP-nnn que no existe en el libro.
// No lo rompen: los defectos ya firmados, los casos por firmar y los manuales.
const rotas =
  discrepancias.filter((d) => d.clase === 'contradiccion').length +
  resumen.rojosNuevos +
  sinDefecto.length +
  huerfanos.length;
if (rotas) {
  console.log(
    `\n${rotas} asunto(s) que exigen decision de QA. Salida con codigo 1.`,
  );
  process.exitCode = 1;
} else if (resumen.rojosConocidos) {
  console.log(
    `\nSin sorpresas. ${resumen.rojosConocidos} defecto(s) abierto(s) ya firmado(s) en el libro.`,
  );
}
