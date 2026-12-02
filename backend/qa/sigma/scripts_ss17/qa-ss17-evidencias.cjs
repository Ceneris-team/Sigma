/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-253 · SS-17 (SS HU-12): páginas de evidencia a partir de las salidas originales de la ronda 1.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss17-evidencias.cjs <carpeta-evidencias>
 *
 * Genera (html + png): EV-CP-345-356_r1_ui (tabla de qa-ss17-ui.cjs), EV-CP-348-352_r1_unitarias
 * (node --test de QA y Jest qa-ss17-calidad-avisos), EV-CP-347_r1_siglas (inventario de siglas
 * visibles) y EV-RG-119_r1_regresion (Jest del módulo con base, node --test, tsc y ESLint del front).
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR] = process.argv.slice(2);
const COMMIT = 'develop eb49e132 (HU-12 en af03f387)';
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

  // 1 · E2E
  const ui = leer('EV-CP-345-356_ui_r1.json');
  const n = (r) => ui.resultados.filter((x) => x.resultado === r).length;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-17 · HU-12 · API real, SQL y pantalla en Edge (qa-ss17-ui.cjs) · ${COMMIT}</h1>
    <p>${esc(ui.fecha)} · API ${esc(ui.api)} · Front ${esc(ui.front)} · sufijo ${esc(ui.sufijo)} · base limpia sigma_qa_ss17 ·
    <span class="ok">${n('Aprobado')} aprobadas</span> · <span class="ko">${n('Fallido')} fallidas</span></p>
    <table><tr><th>CP</th><th>Qué</th><th>Esperado</th><th>Obtenido</th><th>Resultado</th></tr>
    ${ui.resultados.map((r) => `<tr><td>${esc(r.cp)}</td><td>${esc(r.que)}</td><td>${esc(r.esperado)}</td><td>${esc(r.obtenido)}</td><td class="${clase(r.resultado)}">${esc(r.resultado)}</td></tr>`).join('')}
    </table>
    <h2>Diagnóstico del selector «Gas» (DEF-41)</h2>
    <table><tr><th>Gas pedido</th><th>Vía</th><th>URL resultante</th><th>Opción elegida</th></tr>
    ${(ui.diagnostico ?? []).filter((d) => d.gas === 'PID').slice(0, 3).map((d) => `<tr><td>${esc(d.gas)}</td><td>${esc(d.via)}</td><td>${esc(new URL(d.despues).search)}</td><td>${esc(d.elegido)}</td></tr>`).join('')}
    </table>
    <h2>Avisos de COV (PID) en el espacio A (DEF-40)</h2>
    <pre>${esc((ui.resultados.find((r) => r.cp === 'CP-352')?.extra?.avisos ?? []).join('\n'))}</pre>`, 'EV-CP-345-356_r1_ui');

  // 2 · Unitarias
  const jest = leer('EV-CP-352_jest_r1.json');
  const pruebas = jest.testResults.flatMap((s) => s.assertionResults);
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-17 · HU-12 · Pruebas unitarias de QA · ${COMMIT}</h1>
    <h2>node --test backend/qa/sigma/scripts_ss17/qa-ss17-avisos.test.mjs (CP-348 a CP-350)</h2>
    <pre>${esc(texto('EV-CP-348-350_node_test_r1.txt'))}</pre>
    <h2>Jest src/modules/analisis-gases/qa-ss17-calidad-avisos.spec.ts (CP-352) · ${jest.numPassedTests}/${jest.numTotalTests}</h2>
    <p>Las 4 de «convivencia» son <b>it.failing</b>: en verde significa que DEF-40 sigue (marco §6).</p>
    <table><tr><th>Bloque</th><th>Prueba</th><th>Resultado</th></tr>
    ${pruebas.map((a) => `<tr><td>${esc(a.ancestorTitles.at(-1))}</td><td>${esc(a.title)}</td><td class="${clase(a.status)}">${esc(a.status)}${/DEF-40/.test(a.ancestorTitles.at(-1)) ? ' (it.failing: defecto sigue)' : ''}</td></tr>`).join('')}
    </table>`, 'EV-CP-348-352_r1_unitarias');

  // 3 · Inventario de siglas
  const inv = ui.resultados.find((r) => r.cp === 'CP-347')?.extra ?? { conteo: {}, sinDefinir: [] };
  const textos = leer('EV-CP-347_textos_pantalla_r1.json');
  const ejemplo = (s) => {
    for (const [k, v] of Object.entries(textos)) {
      if (typeof v !== 'string') continue;
      const l = v.split('\n').find((x) => new RegExp(`(?<![\\p{L}\\d])${s.replace(/\./g, '\\.')}(?![\\p{L}\\d])`, 'u').test(x));
      if (l) return `${k}: ${l.slice(0, 150)}`;
    }
    return '';
  };
  const clasif = { DATA: 'Nombre literal de archivo de export (DATA &lt;id&gt;.xlsx): no es sigla de la pantalla', PROMEDIO: 'Nombre literal de archivo de export (PROMEDIO.xlsx)', OK: 'Estado «OK» de uso común', SA: 'Parte de «D.S. 015-2005-SA»', CP: 'Código interno de QA en la fuente de O₂ (DEF-43)', OBS: 'Código interno de QA en la fuente de O₂ (DEF-43)' };
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-17 · HU-12 · CP-347 · Siglas visibles frente a «Siglas y unidades» · ${COMMIT}</h1>
    <p>Texto de cada nodo visible (sin text-transform) en: resultados de A (O₂ y COV/PID) y B, Ayuda › Glosario (con y sin datos) y Preguntas frecuentes, Configuración (5 secciones).
    Definidas en el glosario: <b>${[...new Set(Object.keys(inv.conteo).filter((s) => !inv.sinDefinir.includes(s)))].join(', ')}</b>.</p>
    <table><tr><th>Sigla</th><th>Veces</th><th>Clasificación QA</th><th>Ejemplo en pantalla</th></tr>
    ${inv.sinDefinir.map((s) => `<tr><td><b>${esc(s)}</b></td><td>${inv.conteo[s]}</td><td class="${clasif[s] && !/DEF/.test(clasif[s]) ? 'am' : 'ko'}">${clasif[s] ?? 'Sigla sin definición (DEF-42)'}</td><td>${esc(ejemplo(s))}</td></tr>`).join('')}
    </table>`, 'EV-CP-347_r1_siglas');

  // 4 · Regresión
  const rg = fs.existsSync(path.join(DIR, 'EV-RG-119_jest_analisis_gases_r1.json')) ? leer('EV-RG-119_jest_analisis_gases_r1.json') : null;
  const fallidas = rg ? rg.testResults.flatMap((s) => s.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ suite: path.basename(s.name), t: a.fullName }))) : [];
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-17 · HU-12 · RG-119 · Regresión · ${COMMIT}</h1>
    <table><tr><th>Comando</th><th>Resultado</th></tr>
    <tr><td>Jest src/modules/analisis-gases (con base sigma_qa_ss17)</td><td>${rg ? `${rg.numPassedTests} ✓ · <span class="${rg.numFailedTests ? 'ko' : 'ok'}">${rg.numFailedTests} ✗</span> · ${rg.numPendingTests} omitidas · ${rg.numTotalTestSuites} suites` : 'sin salida'}</td></tr>
    <tr><td>frontend · npm test (node --test, incluye avisos-calidad.test.mjs)</td><td>${esc(texto('EV-RG-119_frontend_node_test_r1.txt').match(/pass \d+/)?.[0])} · ${esc(texto('EV-RG-119_frontend_node_test_r1.txt').match(/fail \d+/)?.[0])}</td></tr>
    <tr><td>frontend · tsc --noEmit</td><td>${esc(texto('EV-RG-119_frontend_typecheck_r1.txt').trim().split('\n').at(-1))}</td></tr>
    <tr><td>frontend · ESLint de los TSX tocados por HU-12 + Glosario y ModuloGases</td><td>${esc(texto('EV-RG-119_frontend_eslint_r1.txt').trim().split('\n').at(-1))}</td></tr>
    </table>
    ${fallidas.length ? `<h2>Fallidas (${fallidas.length})</h2><table><tr><th>Suite</th><th>Prueba</th></tr>${fallidas.map((f) => `<tr><td>${esc(f.suite)}</td><td>${esc(f.t)}</td></tr>`).join('')}</table>` : ''}`, 'EV-RG-119_r1_regresion');

  // 5 · Recorte legible de la fuente de O₂ (DEF-43) y de sus avisos (DEF-40) desde la captura original
  const recortar = async (origen, destino, clip) => {
    // Visor de imágenes del navegador con el viewport igual a la imagen (1440 × 2509): sin márgenes ni centrado.
    const v = await browser.newPage({ viewport: { width: 1440, height: 2509 } });
    await v.goto('file:///' + path.join(DIR, origen).replace(/\\/g, '/'));
    await v.waitForTimeout(300);
    await v.screenshot({ path: path.join(DIR, destino), clip });
    await v.close();
  };
  await recortar('EV-CP-353_o2_norma_aplicada_r1.png', 'EV-DEF-43_o2_fuente_recorte_r1.png', { x: 265, y: 1040, width: 750, height: 630 });
  await browser.close();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
