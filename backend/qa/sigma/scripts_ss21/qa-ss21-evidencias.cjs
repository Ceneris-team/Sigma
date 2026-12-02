/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-255 · SS-21 (SS HU-19): páginas de evidencia a partir de las salidas originales de la ronda 1.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss21-evidencias.cjs <carpeta-evidencias>
 *
 * Genera (html + png): EV-CP-380_r1_ui (tabla de qa-ss21-ui.cjs, 3 corridas), EV-CP-371-382_r1_jest
 * (Jest de QA con base, suites del dev con base y mutaciones) y EV-RG-121_r1_regresion.
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR] = process.argv.slice(2);
const COMMIT = 'develop eb49e132 (HU-19 en af03f387)';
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

  // 1 · API y pantalla
  const ui = leer('EV-CP-380_api_ui_r1_corrida1.json');
  const otras = [2, 3].map((n) => ({ n, j: leer(`corrida${n}/EV-CP-380_api_ui_r1_corrida${n}.json`) }));
  const firma = (j) => j.resultados.map((r) => `${r.cp}:${r.resultado}`).join('|');
  const n = (r) => ui.resultados.filter((x) => x.cp !== 'limpieza' && x.resultado === r).length;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-21 · HU-19 · API real y pantalla en Edge (qa-ss21-ui.cjs) · ${COMMIT}</h1>
    <p>${esc(ui.fecha)} · API ${esc(ui.api)} · Front ${esc(ui.front)} · sufijo ${esc(ui.sufijo)} · base sigma_qa_ss17 (cadena 0001–0147) ·
    <span class="ok">${n('Aprobado')} aprobadas</span> · <span class="ko">${n('Fallido')} fallidas</span> (OBS-208: monitorista sin permiso) ·
    corridas 2 y 3: ${otras.map((o) => `${o.n}: ${firma(o.j) === firma(ui) ? '<span class="ok">idéntica</span>' : '<span class="ko">distinta</span>'}`).join(' · ')}</p>
    <table><tr><th>CP</th><th>Qué</th><th>Esperado</th><th>Obtenido</th><th>Resultado</th></tr>
    ${ui.resultados.map((r) => `<tr><td>${esc(r.cp)}</td><td>${esc(r.que)}</td><td>${esc(r.esperado)}</td><td>${esc(String(r.obtenido).slice(0, 420))}</td><td class="${r.cp === 'OBS-208' ? 'am' : clase(r.resultado)}">${esc(r.cp === 'OBS-208' ? 'Observación' : r.resultado)}</td></tr>`).join('')}
    </table>
    <h2>Datos guardados (base) tras importar desde la pantalla</h2>
    <pre>${esc(JSON.stringify({ blackline: ui.datosApi.blackline_guardado, crowcon: ui.datosApi.crowcon_guardado, aislamiento: ui.datosApi.aislamiento }, null, 1))}</pre>`, 'EV-CP-380_r1_ui');

  // 2 · Jest QA con base, suites del dev y mutaciones
  const qa = leer('EV-CP-371-382_jest_r1.json');
  const dev = leer('EV-CP-381_jest_suites_dev_con_base_r1.json');
  const pruebas = qa.testResults.flatMap((s) => s.assertionResults);
  const variantes = texto('EV-CP-371-382_jest_r1.log').match(/CP-382 variantes[^\n]*/)?.[0] ?? '';
  const mut = (id, desc) => {
    const t = texto(`EV-CP-381_mutacion_${id}_r1.txt`);
    const m = t.match(/Tests:\s+(\d+) failed/);
    return `<tr><td>${id} · ${esc(desc)}</td><td><pre>${esc(t.split('\n').slice(2).join('\n').trim())}</pre></td><td class="${m ? 'ok' : 'ko'}">${m ? `Detectada (${m[1]} en rojo)` : 'No detectada'}</td></tr>`;
  };
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-21 · HU-19 · Jest de QA con PostgreSQL (qa-ss21-identificacion-detector.spec.ts) · ${COMMIT}</h1>
    <p>Base limpia sigma_qa_ss21 (db:migrate 0001–0147). Cada caso en un programa desechable dentro de una transacción que se deshace; al final 0 programas QA-SS21. ${qa.numPassedTests}/${qa.numTotalTests} en verde; 1 es it.failing (DEF-48): en verde significa que el defecto sigue (marco §6).</p>
    <table><tr><th>Caso</th><th>Prueba</th><th>Resultado</th></tr>
    ${pruebas.map((a) => `<tr><td>${esc(a.ancestorTitles.at(-1).split(' · ')[0])}</td><td>${esc(a.title)}</td><td class="${/^DEF-48/.test(a.title) ? 'ko' : clase(a.status)}">${esc(a.status)}${/^DEF-48/.test(a.title) ? ' (it.failing: el defecto sigue)' : ''}</td></tr>`).join('')}
    </table>
    <p>${esc(variantes)}<br>${esc(texto('EV-CP-371-382_jest_r1.log').match(/DEF-48 equipos[^\n]*/)?.[0] ?? '')}</p>
    <h2>CP-381 · suites del dev con base: ${dev.numPassedTests}/${dev.numTotalTests} · ${dev.numPendingTests} omitidas</h2>
    <table><tr><th>Suite</th><th>Pruebas</th><th>Resultado</th></tr>
    ${dev.testResults.map((s) => `<tr><td>${esc(path.basename(s.name))}</td><td>${s.assertionResults.length}</td><td class="${clase(s.status)}">${esc(s.status)}</td></tr>`).join('')}
    </table>
    <h2>CP-381 · mutaciones sobre detectores-importacion.ts (restaurado con git checkout; 4 suites, 52 pruebas)</h2>
    <table><tr><th>Mutación</th><th>Salida</th><th>Resultado</th></tr>
    ${mut('M1', 'revisar acepta la ambigüedad')}${mut('M2', 'planificar sin DETECTOR_AMBIGUO')}${mut('M3', 'la elección toma el primer candidato aunque esté inactivo')}
    </table>`, 'EV-CP-371-382_r1_jest');

  // 3 · Regresión
  const rg = leer('EV-RG-121_jest_analisis_gases_r1.json');
  const base = JSON.parse(fs.readFileSync(path.join(DIR, '..', 'SS-19_HU-15', 'EV-RG-120_jest_analisis_gases_r1.json'), 'utf8'));
  const fallos = (d) => new Set(d.testResults.flatMap((s) => s.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.basename(s.name)} :: ${a.fullName}`)));
  const fR = fallos(rg);
  const fB = fallos(base);
  const nuevos = [...fR].filter((x) => !fB.has(x));
  const reint = [1, 2, 3].map((i) => leer(`EV-RG-121_reintento${i}_r1.json`));
  const porSuite = {};
  for (const f of fR) porSuite[f.split(' :: ')[0]] = (porSuite[f.split(' :: ')[0]] ?? 0) + 1;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-21 · HU-19 · RG-121 · Regresión · ${COMMIT}</h1>
    <table><tr><th>Comando</th><th>Resultado</th></tr>
    <tr><td>ci-preparar-base.ts + Jest con el patrón de analisis-datos.yml (+ qa-ss21) · base limpia sigma_qa_ss21</td><td>${rg.numPassedTests} ✓ · <span class="ko">${rg.numFailedTests} ✗</span> · ${rg.numPendingTests} omitidas · ${rg.numTotalTestSuites} suites</td></tr>
    <tr><td>RG-120 (HU-15, mismo commit)</td><td>${base.numPassedTests} ✓ · ${base.numFailedTests} ✗</td></tr>
    <tr><td>Fallos iguales a RG-120</td><td>${fR.size - nuevos.length} (ya clasificados: OBS-206 y previos)</td></tr>
    <tr><td>Fallos nuevos frente a RG-120</td><td>${nuevos.length}: ${esc(nuevos.join('; '))}</td></tr>
    <tr><td>retencion.integration ×3 aislada</td><td class="am">${reint.map((r) => `${r.numPassedTests} ✓ · ${r.numFailedTests} ✗`).join(' | ')} → estable; RG-120 no la ejecutó (otro patrón)</td></tr>
    <tr><td>retencion.integration en 029680f8 (antes de af03f387)</td><td class="am">${esc(texto('EV-RG-121_retencion_en_029680f8_r1.log').match(/Tests:.*/)?.[0])} → previo a HU-19 (OBS-211)</td></tr>
    <tr><td>frontend · npm test (node --test)</td><td>${esc(texto('EV-RG-121_frontend_node_test_r1.txt').match(/pass \d+/)?.[0])} · ${esc(texto('EV-RG-121_frontend_node_test_r1.txt').match(/fail \d+/)?.[0])}</td></tr>
    <tr><td>frontend · tsc --noEmit · ESLint de IdentificarDetectores y FormularioImportacion</td><td class="ok">0 errores · 0 errores</td></tr>
    <tr><td>backend · npm run typecheck</td><td class="am">2 errores, solo en los POC de QA de qa_jorge (scripts_ss65/poc y su copia; OBS-207); el código de develop compila</td></tr>
    <tr><td>backend · ESLint de detectores-importacion.ts, la spec del dev y la spec QA</td><td class="ok">0 errores</td></tr>
    </table>
    <h2>Fallidas por suite</h2><table><tr><th>Suite</th><th>Fallidas</th></tr>${Object.entries(porSuite).map(([s, k]) => `<tr><td>${esc(s)}</td><td>${k}</td></tr>`).join('')}</table>`, 'EV-RG-121_r1_regresion');
  await browser.close();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
