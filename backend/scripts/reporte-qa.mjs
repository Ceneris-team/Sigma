/**
 * Ejecuta Jest y convierte su salida JSON en un reporte HTML legible para QA.
 *
 *   npm run test:reporte              todas las pruebas
 *   npm run test:reporte -- monitoreo solo las que coinciden con el patron
 *
 * Deja jest.json y reporte-qa.html en backend/reportes/. Los casos cuyo
 * nombre lleva CP-nnn se listan aparte: son los del documento de Casos de Prueba.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { spawnSync } from 'child_process';
import { dirname, join, basename } from 'path';
import { fileURLToPath } from 'url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'reportes');
const entrada = join(carpeta, 'jest.json');
const salida = join(carpeta, 'reporte-qa.html');
const patron = process.argv[2];

mkdirSync(carpeta, { recursive: true });

// Jest devuelve codigo != 0 cuando algo falla; aqui eso no es un error, es el
// resultado que hay que reportar. Por eso se ignora el codigo de salida.
// Jest dibuja su barra de progreso borrando y reescribiendo lineas. Lanzado
// como proceso hijo, ese borrado no llega al terminal y cada refresco queda
// impreso: se ven decenas de bloques RUNS/PASS apilados. Como aqui la salida
// util son los archivos, se captura y solo se muestra el resumen final.
const binJest = join(raiz, 'node_modules', 'jest', 'bin', 'jest.js');
const jest = spawnSync(
  process.execPath,
  [binJest, ...(patron ? [patron] : []), '--json', `--outputFile=${entrada}`],
  { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
);
if (jest.error) throw jest.error;

const consola = ((jest.stdout ?? '') + (jest.stderr ?? '')).replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
const resumenJest = consola.slice(consola.search(/^Test Suites:/m));
// Si algo falla, el detalle importa mas que la limpieza.
process.stdout.write(jest.status === 0 ? resumenJest : consola);
process.stdout.write('\n');

const r = JSON.parse(readFileSync(entrada, 'utf8'));

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Jest colorea la consola; en el HTML esos códigos sobran. */
const sinColor = (s) => String(s).replace(/\u001b\[[0-9;]*m/g, '');

const dosDig = (n) => String(n).padStart(2, '0');
const fecha = (ms) => {
  const d = new Date(ms);
  return `${dosDig(d.getDate())}/${dosDig(d.getMonth() + 1)}/${d.getFullYear()} ${dosDig(d.getHours())}:${dosDig(d.getMinutes())}`;
};

const ETIQUETA = {
  passed: 'Aprobado',
  failed: 'Fallido',
  pending: 'Omitido',
  todo: 'Por hacer',
};

/** Un test declarado con it.failing documenta un defecto abierto conocido. */
const esDefectoAbierto = (a) => a.failing === true && a.status === 'passed';

const suites = r.testResults.map((s) => ({
  archivo: basename(s.name),
  ruta: s.name.replace(/\\/g, '/').replace(/^.*\/(src\/.*)$/, '$1'),
  duracion: s.endTime - s.startTime,
  tests: s.assertionResults.map((a) => ({
    titulo: a.title,
    grupo: a.ancestorTitles.join(' > '),
    estado: a.status,
    defectoAbierto: esDefectoAbierto(a),
    duracion: a.duration ?? 0,
    aserciones: a.numPassingAsserts ?? 0,
    error: a.failureMessages.map(sinColor).join('\n\n'),
  })),
}));

const todos = suites.flatMap((s) => s.tests);
const casosCP = todos.filter(
  (t) => /CP-\d+/.test(t.grupo) || /CP-\d+/.test(t.titulo),
);
const idCaso = (t) =>
  (/(CP-\d+)/.exec(t.grupo) ?? /(CP-\d+)/.exec(t.titulo))[1];

// Un caso del documento agrupa varios tests: basta uno rojo para darlo por fallido.
const porCaso = new Map();
for (const t of casosCP) {
  const id = idCaso(t);
  const acc = porCaso.get(id) ?? {
    id,
    total: 0,
    fallidos: 0,
    abiertos: 0,
    grupo: t.grupo,
  };
  acc.total++;
  if (t.estado === 'failed') acc.fallidos++;
  if (t.defectoAbierto) acc.abiertos++;
  porCaso.set(id, acc);
}

const conteo = (e) => todos.filter((t) => t.estado === e).length;
const resumen = {
  total: todos.length,
  aprobados: conteo('passed'),
  fallidos: conteo('failed'),
  omitidos: conteo('pending') + conteo('todo'),
  abiertos: todos.filter((t) => t.defectoAbierto).length,
  suites: suites.length,
  duracion: suites.reduce((a, s) => a + s.duracion, 0),
};

const chip = (t) => {
  if (t.defectoAbierto)
    return '<span class="chip abierto">Defecto abierto</span>';
  return `<span class="chip ${t.estado}">${ETIQUETA[t.estado] ?? t.estado}</span>`;
};

const filasCasos = [...porCaso.values()]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map(
    (c) => `<tr>
      <td class="id">${esc(c.id)}</td>
      <td>${esc(c.grupo.replace(/^CP-\d+\s*[^\w(]*\s*/, ''))}</td>
      <td class="num">${c.total}</td>
      <td>${
        c.fallidos || c.abiertos
          ? // Un it.failing verde significa que el comportamiento pedido sigue
            // sin cumplirse: para el documento de pruebas, el caso es fallido.
            `<span class="chip failed">Fallido${c.abiertos ? ' (defecto abierto)' : ''}</span>`
          : '<span class="chip passed">Aprobado</span>'
      }</td>
    </tr>`,
  )
  .join('\n');

const bloquesSuite = suites
  .map(
    (s) => `<section class="suite">
      <h3>${esc(s.archivo)} <small>${esc(s.ruta)} - ${s.duracion} ms</small></h3>
      <table>
        <thead><tr><th>Grupo</th><th>Prueba</th><th>Estado</th><th class="num">ms</th></tr></thead>
        <tbody>
        ${s.tests
          .map(
            (t) => `<tr class="${t.estado}">
              <td class="grupo">${esc(t.grupo)}</td>
              <td>${esc(t.titulo)}${t.error ? `<pre>${esc(t.error)}</pre>` : ''}</td>
              <td>${chip(t)}</td>
              <td class="num">${t.duracion}</td>
            </tr>`,
          )
          .join('\n')}
        </tbody>
      </table>
    </section>`,
  )
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Reporte de ejecucion de pruebas</title>
<style>
  :root { --tinta:#1b2430; --suave:#5b6b7c; --linea:#dde3ea; --ok:#1a7f4b; --mal:#b3261e; --obs:#8a6100; }
  * { box-sizing:border-box; }
  body { font:14px/1.5 "Segoe UI",system-ui,sans-serif; color:var(--tinta); margin:0; padding:32px; background:#f6f8fa; }
  main { max-width:1100px; margin:0 auto; background:#fff; padding:36px 40px; border:1px solid var(--linea); }
  h1 { font-size:22px; margin:0 0 4px; }
  h2 { font-size:16px; margin:32px 0 10px; padding-bottom:6px; border-bottom:2px solid var(--tinta); }
  h3 { font-size:14px; margin:22px 0 8px; }
  h3 small { font-weight:400; color:var(--suave); font-size:12px; }
  .meta { color:var(--suave); font-size:12px; margin-bottom:24px; }
  .tarjetas { display:flex; gap:12px; flex-wrap:wrap; }
  .tarjeta { flex:1 1 130px; border:1px solid var(--linea); padding:12px 14px; }
  .tarjeta b { display:block; font-size:26px; line-height:1.2; }
  .tarjeta span { color:var(--suave); font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
  table { width:100%; border-collapse:collapse; margin-bottom:6px; }
  th,td { text-align:left; padding:7px 9px; border-bottom:1px solid var(--linea); vertical-align:top; }
  th { font-size:11px; text-transform:uppercase; letter-spacing:.04em; color:var(--suave); }
  td.num, th.num { text-align:right; width:60px; }
  td.id { font-weight:600; white-space:nowrap; }
  td.grupo { color:var(--suave); width:32%; }
  tr.failed { background:#fdf3f2; }
  .chip { display:inline-block; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:600; white-space:nowrap; }
  .chip.passed { background:#e6f4ec; color:var(--ok); }
  .chip.failed { background:#fbe9e7; color:var(--mal); }
  .chip.pending,.chip.todo { background:#eef1f4; color:var(--suave); }
  .chip.abierto { background:#fdf3d9; color:var(--obs); }
  pre { white-space:pre-wrap; font:12px/1.45 Consolas,monospace; background:#fbfbfc; border-left:3px solid var(--mal);
        padding:8px 10px; margin:8px 0 0; color:#40301f; overflow-x:auto; }
  footer { margin-top:32px; padding-top:12px; border-top:1px solid var(--linea); color:var(--suave); font-size:11px; }
  @media print { body { background:#fff; padding:0; } main { border:0; padding:0; } }
</style>
</head>
<body>
<main>
  <h1>Reporte de ejecucion de pruebas automaticas</h1>
  <p class="meta">
    Plataforma San Martin - Modulo Analisis de datos - Cerro Verde<br>
    Ejecutado por Jorge Luis Sacayco Rojas (QA) - ${fecha(r.startTime)} -
    Jest, ${resumen.suites} suites en ${(resumen.duracion / 1000).toFixed(1)} s
  </p>

  <div class="tarjetas">
    <div class="tarjeta"><b>${resumen.total}</b><span>Pruebas</span></div>
    <div class="tarjeta"><b style="color:var(--ok)">${resumen.aprobados}</b><span>Aprobadas</span></div>
    <div class="tarjeta"><b style="color:var(--mal)">${resumen.fallidos}</b><span>Fallidas</span></div>
    <div class="tarjeta"><b style="color:var(--obs)">${resumen.abiertos}</b><span>Defectos abiertos</span></div>
    <div class="tarjeta"><b>${resumen.omitidos}</b><span>Omitidas</span></div>
  </div>

  ${
    porCaso.size
      ? `<h2>Casos del documento de pruebas</h2>
  <table>
    <thead><tr><th>Caso</th><th>Titulo</th><th class="num">Pruebas</th><th>Resultado</th></tr></thead>
    <tbody>${filasCasos}</tbody>
  </table>
  <p class="meta">"Defecto abierto" es una prueba marcada <code>it.failing</code>: hoy pasa porque el
  defecto sigue ahi, y se pondra en rojo el dia que se corrija.</p>`
      : ''
  }

  <h2>Detalle por archivo de pruebas</h2>
  ${bloquesSuite}

  <footer>Generado desde la salida JSON de Jest con backend/scripts/reporte-qa.mjs. Documento de trabajo interno.</footer>
</main>
</body>
</html>
`;

// El listado por prueba de Jest no sobrevive a una redireccion a archivo, asi
// que la version en texto se arma tambien desde el JSON.
const linea = '-'.repeat(78);
const texto = [
  'REPORTE DE EJECUCION DE PRUEBAS AUTOMATICAS',
  'Plataforma San Martin - Modulo Analisis de datos',
  `Ejecutado por Jorge Luis Sacayco Rojas (QA)  ${fecha(r.startTime)}`,
  patron ? `Filtro: ${patron}` : 'Sin filtro: todas las suites',
  linea,
  `${resumen.total} pruebas | ${resumen.aprobados} aprobadas | ${resumen.fallidos} fallidas | ` +
    `${resumen.abiertos} defectos abiertos | ${resumen.omitidos} omitidas`,
  `${resumen.suites} archivos de prueba en ${(resumen.duracion / 1000).toFixed(1)} s`,
  linea,
  '',
];

if (porCaso.size) {
  texto.push('CASOS DEL DOCUMENTO DE PRUEBAS', '');
  for (const c of [...porCaso.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const veredicto = c.fallidos || c.abiertos ? 'FALLIDO' : 'APROBADO';
    texto.push(
      `  ${c.id}  ${veredicto.padEnd(9)} ${String(c.total).padStart(2)} pruebas  ` +
        c.grupo.replace(/^CP-\d+\s*[^\w(]*\s*/, '') +
        (c.abiertos ? '  [defecto abierto]' : ''),
    );
  }
  texto.push('');
}

for (const s of suites) {
  texto.push(linea, `${s.archivo}   (${s.ruta}, ${s.duracion} ms)`, '');
  let grupo = null;
  for (const t of s.tests) {
    if (t.grupo !== grupo) {
      grupo = t.grupo;
      texto.push(`  ${grupo}`);
    }
    const marca = t.defectoAbierto
      ? '[DEFECTO ABIERTO]'
      : t.estado === 'passed'
        ? '[OK]     '
        : `[${(ETIQUETA[t.estado] ?? t.estado).toUpperCase()}]`;
    texto.push(`    ${marca} ${t.titulo}  (${t.duracion} ms)`);
    if (t.error) {
      texto.push(...t.error.split('\n').map((l) => '        | ' + l));
    }
  }
  texto.push('');
}

texto.push(
  linea,
  'Un [DEFECTO ABIERTO] es una prueba marcada it.failing: hoy pasa porque el',
  'defecto sigue ahi, y se pondra en rojo el dia que se corrija.',
  'Generado con backend/scripts/reporte-qa.mjs desde la salida JSON de Jest.',
);

const salidaTxt = salida.replace(/\.html$/, '.txt');

mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, html, 'utf8');
writeFileSync(salidaTxt, texto.join('\r\n'), 'utf8');
console.log(`Reporte HTML:  ${salida}`);
console.log(`Reporte texto: ${salidaTxt}`);
console.log(
  `${resumen.total} pruebas, ${resumen.aprobados} aprobadas, ${resumen.fallidos} fallidas, ${resumen.abiertos} defectos abiertos`,
);
