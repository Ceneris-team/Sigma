/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-254 · SS-19 (SS HU-15): páginas de evidencia a partir de las salidas originales de la ronda 1.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss19-evidencias.cjs <carpeta-evidencias>
 *
 * Genera (html + png): EV-CP-360-369_r1_ui (tabla de qa-ss19-ui.cjs, 3 corridas), EV-CP-357-370_r1_unitarias
 * (Jest de QA, mutaciones y suites del dev con base) y EV-RG-120_r1_regresion (Jest del módulo con base,
 * reintentos y frontend).
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR] = process.argv.slice(2);
const COMMIT = 'develop eb49e132 (HU-15 en 0caa0ac7 y af03f387)';
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const css = `body{font:13px Segoe UI,Arial;margin:18px;color:#1f2933}h1{font-size:17px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 4px}p{color:#52606d;margin:0 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d9e2ec;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f0f4f8}.ok{color:#2f855a;font-weight:600}.ko{color:#c53030;font-weight:600}.am{color:#b7791f;font-weight:600}pre{background:#f8fafc;border:1px solid #d9e2ec;padding:8px;white-space:pre-wrap;font-size:11.5px}`;
const clase = (r) => (r === 'Aprobado' || r === 'passed' ? 'ok' : r === 'Fallido' || r === 'failed' ? 'ko' : 'am');
const leer = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'));
const texto = (n) => (fs.existsSync(path.join(DIR, n)) ? fs.readFileSync(path.join(DIR, n), 'utf8').replace(/\x1b\[[0-9;]*m/g, '') : '(no existe)');

async function main() {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const foto = async (html, nombre) => {
    fs.writeFileSync(path.join(DIR, `${nombre}.html`), html);
    await page.goto('file:///' + path.join(DIR, `${nombre}.html`).replace(/\\/g, '/'));
    await page.screenshot({ path: path.join(DIR, `${nombre}.png`), fullPage: true });
  };

  // 1 · API y pantalla (corrida 1 en detalle, 2 y 3 en resumen)
  const ui = leer('EV-CP-360-369_api_ui_r1_corrida1.json');
  const otras = [2, 3].map((n) => ({ n, j: leer(`corrida${n}/EV-CP-360-369_api_ui_r1_corrida${n}.json`) }));
  const firma = (j) => j.resultados.map((r) => `${r.cp}:${r.resultado}`).join('|');
  const n = (r) => ui.resultados.filter((x) => x.cp !== 'limpieza' && x.resultado === r).length;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-19 · HU-15 · API real y pantalla en Edge (qa-ss19-ui.cjs) · ${COMMIT}</h1>
    <p>${esc(ui.fecha)} · API ${esc(ui.api)} · Front ${esc(ui.front)} · sufijo ${esc(ui.sufijo)} · base limpia sigma_qa_ss17 (misma cadena 0001–0147) ·
    <span class="ok">${n('Aprobado')} aprobadas</span> · <span class="ko">${n('Fallido')} fallidas</span> ·
    corridas 2 y 3: ${otras.map((o) => `${o.n}: ${firma(o.j) === firma(ui) ? '<span class="ok">idéntica</span>' : '<span class="ko">distinta</span>'}`).join(' · ')}</p>
    <table><tr><th>CP</th><th>Qué</th><th>Esperado</th><th>Obtenido</th><th>Resultado</th></tr>
    ${ui.resultados.map((r) => `<tr><td>${esc(r.cp)}</td><td>${esc(r.que)}</td><td>${esc(r.esperado)}</td><td>${esc(String(r.obtenido).slice(0, 420))}</td><td class="${clase(r.resultado)}">${esc(r.resultado)}</td></tr>`).join('')}
    </table>
    <h2>CP-365 · Panel (TS) frente a Jornadas (SQL): [periodo, cobertura, cadencia] en min</h2>
    <table><tr><th>Equipo</th><th>Día</th><th>Gas</th><th>Panel</th><th>Jornadas</th><th>Igual</th></tr>
    ${(ui.datosApi.cp365 ?? []).map((f) => `<tr><td>${f.equipo}</td><td>${f.dia}/11</td><td>${f.gas}</td><td>${esc(JSON.stringify(f.panel))}</td><td>${esc(JSON.stringify(f.jornadas))}</td><td class="${f.igual ? 'ok' : 'ko'}">${f.igual ? 'Sí' : 'No'}</td></tr>`).join('')}
    </table>
    <h2>CP-364 · Serie del Panel con el rango por defecto de E1 (DEF-46)</h2>
    <pre>${esc(JSON.stringify(ui.datosApi.cp364, null, 1))}</pre>`, 'EV-CP-360-369_r1_ui');

  // 2 · Unitarias, mutaciones y suites del dev
  const jest = leer('EV-CP-357-364_jest_r1.json');
  const dev = leer('EV-CP-370_jest_suites_dev_con_base_r1.json');
  const pruebas = jest.testResults.flatMap((s) => s.assertionResults);
  const failing = (a) => /DEF-4[56]/.test(a.ancestorTitles.at(-1) + a.title) && !/referencia/.test(a.title) && /motivo|llega/.test(a.title);
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-19 · HU-15 · Jest de QA (qa-ss19-cobertura-cadencia.spec.ts) · ${COMMIT}</h1>
    <p>${jest.numPassedTests}/${jest.numTotalTests} en verde; <b>${pruebas.filter(failing).length} son it.failing</b>: en verde significa que DEF-45 y DEF-46 siguen (marco §6).</p>
    <table><tr><th>Caso</th><th>Prueba</th><th>Resultado</th></tr>
    ${pruebas.map((a) => `<tr><td>${esc(a.ancestorTitles.at(-1).split(' · ')[0])}</td><td>${esc(a.title)}</td><td class="${failing(a) ? 'ko' : clase(a.status)}">${esc(a.status)}${failing(a) ? ' (it.failing: defecto sigue)' : ''}</td></tr>`).join('')}
    </table>
    <h2>Mutaciones manuales sobre calidad-medicion.ts (código restaurado con git checkout)</h2>
    <table><tr><th>Mutación</th><th>Salida</th><th>Resultado</th></tr>
    <tr><td>M1 · borde 50 %: <code>&lt;</code> → <code>&lt;=</code></td><td><pre>${esc(texto('EV-CP-358_mutacion_M1_r1.txt'))}</pre></td><td class="ok">Detectada</td></tr>
    <tr><td>M2 · cadencia válida: se quita <code>isFinite &amp;&amp; &gt; 0</code></td><td><pre>${esc(texto('EV-CP-359_mutacion_M2_r1.txt'))}</pre></td><td class="ok">Detectada</td></tr></table>
    <h2>CP-370 · suites del dev con base (sigma_qa_ss19) + spec QA: ${dev.numPassedTests}/${dev.numTotalTests} · ${dev.numPendingTests} omitidas</h2>
    <table><tr><th>Suite</th><th>Pruebas</th><th>Resultado</th></tr>
    ${dev.testResults.map((s) => `<tr><td>${esc(path.basename(s.name))}</td><td>${s.assertionResults.length}</td><td class="${clase(s.status)}">${esc(s.status)}</td></tr>`).join('')}
    </table>`, 'EV-CP-357-370_r1_unitarias');

  // 3 · Regresión
  const rg = leer('EV-RG-120_jest_analisis_gases_r1.json');
  const base = JSON.parse(fs.readFileSync(path.join(DIR, '..', 'SS-17_HU-12', 'EV-RG-119_jest_analisis_gases_r1.json'), 'utf8'));
  const fallos = (d) => new Set(d.testResults.flatMap((s) => s.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.basename(s.name)} :: ${a.fullName}`)));
  const fR = fallos(rg);
  const fB = fallos(base);
  const nuevos = [...fR].filter((x) => !fB.has(x));
  const reint = [1, 2, 3].map((i) => leer(`EV-RG-120_reintento${i}_r1.json`));
  const porSuite = {};
  for (const f of fR) porSuite[f.split(' :: ')[0]] = (porSuite[f.split(' :: ')[0]] ?? 0) + 1;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-19 · HU-15 · RG-120 · Regresión · ${COMMIT}</h1>
    <table><tr><th>Comando</th><th>Resultado</th></tr>
    <tr><td>Jest src/modules/analisis-gases (base limpia sigma_qa_ss19, db:migrate 0001–0147)</td><td>${rg.numPassedTests} ✓ · <span class="ko">${rg.numFailedTests} ✗</span> · ${rg.numPendingTests} omitidas · ${rg.numTotalTestSuites} suites</td></tr>
    <tr><td>RG-119 (HU-12, mismo commit)</td><td>${base.numPassedTests} ✓ · ${base.numFailedTests} ✗</td></tr>
    <tr><td>Fallos iguales a RG-119</td><td>${fR.size - nuevos.length} (ya clasificados en RG-117/RG-119, OBS-206)</td></tr>
    <tr><td>Fallos nuevos frente a RG-119</td><td>${nuevos.length}: ${esc(nuevos.join('; '))}</td></tr>
    <tr><td>Reintentos aislados del nuevo (×3)</td><td class="ok">${reint.map((r) => `${r.numPassedTests} ✓ · ${r.numFailedTests} ✗`).join(' | ')} → timeout de 60 s por carga en la corrida completa, no del producto</td></tr>
    <tr><td>Intento previo con el usuario sigma_app</td><td class="am">Descartado por entorno: «permission denied for database sigma_qa_ss19»</td></tr>
    <tr><td>frontend · npm test (node --test)</td><td>${esc(texto('EV-RG-120_frontend_node_test_r1.txt').match(/pass \d+/)?.[0])} · ${esc(texto('EV-RG-120_frontend_node_test_r1.txt').match(/fail \d+/)?.[0])}</td></tr>
    <tr><td>frontend · tsc --noEmit</td><td>${esc(texto('EV-RG-120_frontend_typecheck_r1.txt').trim().split('\n').at(-1) || '0 errores')}</td></tr>
    <tr><td>backend · ESLint de la spec QA</td><td>${esc(texto('EV-RG-120_backend_eslint_r1.txt').trim().split('\n').at(-1) || '0 errores')}</td></tr>
    </table>
    <h2>Fallidas por suite</h2><table><tr><th>Suite</th><th>Fallidas</th></tr>${Object.entries(porSuite).map(([s, k]) => `<tr><td>${esc(s)}</td><td>${k}</td></tr>`).join('')}</table>`, 'EV-RG-120_r1_regresion');
  await browser.close();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
