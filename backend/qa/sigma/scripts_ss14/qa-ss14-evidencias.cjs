/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-251 · SS-14 (SS HU-07): páginas de evidencia a partir de las salidas originales de la ronda.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss14-evidencias.cjs <carpeta-ronda>
 *
 * Genera EV-CP-331-341_r1_api.html/.png (tabla de qa-ss14-api-ui), EV-DEF-39_r1_jest_dev.html/.png
 * (las 5 suites del dev, con la falla de la prueba SQL) y EV-RG-117_r1_regresion.html/.png.
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR] = process.argv.slice(2);
const COMMIT = 'develop af03f387 (SS-14 en d5a41f8e)';
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const css = `body{font:13px Segoe UI,Arial;margin:18px;color:#1f2933}h1{font-size:17px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 4px}p{color:#52606d;margin:0 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d9e2ec;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f0f4f8}.ok{color:#2f855a;font-weight:600}.ko{color:#c53030;font-weight:600}.am{color:#b7791f;font-weight:600}pre{background:#fff5f5;border:1px solid #feb2b2;padding:8px;white-space:pre-wrap;font-size:11.5px}`;
const clase = (r) => (r === 'Aprobado' || r === 'passed' ? 'ok' : r === 'Fallido' || r === 'failed' ? 'ko' : 'am');
const leer = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'));
const sinAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');

async function main() {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const foto = async (html, nombre) => {
    fs.writeFileSync(path.join(DIR, `${nombre}.html`), html);
    await page.goto('file:///' + path.join(DIR, `${nombre}.html`).replace(/\\/g, '/'));
    await page.screenshot({ path: path.join(DIR, `${nombre}.png`), fullPage: true });
  };

  const api = leer('EV-CP-331-341_api_ui_r1.json');
  const n = (r) => api.resultados.filter((x) => x.resultado === r).length;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-14 · HU-07 · API real, SQL y pantalla (qa-ss14-api-ui.cjs) · ${COMMIT}</h1>
    <p>${esc(api.fecha)} · API ${esc(api.api)} · Front ${esc(api.front)} · sufijo ${esc(api.sufijo)} · base limpia sigma_qa_ss14 ·
    <span class="ok">${n('Aprobado')} aprobadas</span> · <span class="ko">${n('Fallido')} fallidas</span></p>
    <table><tr><th>CP</th><th>Qué</th><th>Esperado</th><th>Obtenido</th><th>Resultado</th></tr>
    ${api.resultados.map((r) => `<tr><td>${esc(r.cp)}</td><td>${esc(r.que)}${r.extra?.informativo ? ' <i>(informativo)</i>' : ''}</td><td>${esc(r.esperado)}</td><td>${esc(r.obtenido).slice(0, 260)}</td><td class="${clase(r.resultado)}">${esc(r.resultado)}</td></tr>`).join('')}
    </table>`, 'EV-CP-331-341_r1_api');

  // DEF-39: las suites del dev (base limpia) y las 18 fallas de la misma causa en la regresión tipo CI.
  const dev = leer('EV-CP-337-338_jest_dev_r1.json');
  const modulo = leer('EV-RG-117_regresion_analisis_gases_r1.json');
  const PATRON_CI = /(analisis-datos|qa-cp|qa-hu05|qa-ht03|qa-ht07|proyecto-del-programa|modulo-activo|acceso-programa|programa-contexto|medidor-cuota|qa-ht90|archivo-original|detectores|calidad-medicion|flota|retencion|avance-evaluaciones).*\.spec\.ts$/;
  const porSuite = dev.testResults.map((s) => {
    const n = s.name.split(/[\\/]/).pop();
    const a = s.assertionResults;
    return { n, ok: a.filter((x) => x.status === 'passed').length, ko: a.filter((x) => x.status === 'failed').length, ci: PATRON_CI.test(n) };
  });
  const def39 = modulo.testResults
    .filter((s) => /hu03-norma-cliente-sql|qa-hu16-limites/.test(s.name))
    .flatMap((s) => s.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ suite: s.name.split(/[\\/]/).pop(), ...a })));
  const primero = def39[0];
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>DEF-39 · Pruebas de umbrales sin autor · ${COMMIT}</h1>
    <p>d5a41f8e hizo obligatorio el autor en guardarUmbral. La entrega (docs/ss-14-normas-gases.md) reporta 25/25 porque no corrió estas suites, y ninguna entra en el patrón de jest de analisis-datos.yml.</p>
    <h2>Suites del dev para la norma (base limpia, --runInBand): <span class="ok">${dev.numPassedTests} ✓</span> · <span class="ko">${dev.numFailedTests} ✗</span></h2>
    <table><tr><th>Suite</th><th>✓</th><th>✗</th><th>¿En el patrón del CI?</th></tr>
    ${porSuite.map((f) => `<tr><td>${esc(f.n)}</td><td class="ok">${f.ok}</td><td class="${f.ko ? 'ko' : ''}">${f.ko}</td><td class="${f.ci ? 'ok' : 'ko'}">${f.ci ? 'Sí' : 'No'}</td></tr>`).join('')}
    </table>
    <h2>Fallas de la misma causa en la regresión tipo CI: <span class="ko">${def39.length}</span></h2>
    ${primero ? `<pre>${esc(sinAnsi(primero.failureMessages[0]).split('\n').slice(0, 4).join('\n'))}</pre>` : ''}
    <table><tr><th>Suite</th><th>Prueba</th><th>Resultado</th></tr>
    ${def39.map((p) => `<tr><td>${esc(p.suite)}</td><td>${esc(p.fullName).slice(0, 150)}</td><td class="ko">UnauthorizedException</td></tr>`).join('')}
    </table>`, 'EV-DEF-39_r1_jest_dev');

  // Recorte de la captura de Detalles al panel «Norma de gases».
  const det = path.join(DIR, 'EV-CP-334_detalles_tras_recargar_r1.png');
  await page.setViewportSize({ width: 1440, height: 900 });
  const pagina = path.join(DIR, 'EV-CP-334_norma_recorte_r1.html');
  fs.writeFileSync(pagina, `<!doctype html><body style="margin:0"><img src="EV-CP-334_detalles_tras_recargar_r1.png"></body>`);
  await page.goto('file:///' + pagina.replace(/\\/g, '/'));
  await page.waitForFunction(() => document.images[0]?.complete && document.images[0].naturalWidth > 0);
  await page.screenshot({ path: path.join(DIR, 'EV-CP-334_norma_recorte_r1.png'), fullPage: true, clip: { x: 512, y: 954, width: 730, height: 205 } });
  fs.unlinkSync(pagina);
  void det;

  const tabla = (j) => j.testResults.map((s) => {
    const a = s.assertionResults;
    const ko = a.filter((x) => x.status === 'failed');
    return { suite: s.name.split(/[\\/]/).slice(-2).join('/'), ok: a.filter((x) => x.status === 'passed').length, ko: ko.length,
      skip: a.filter((x) => x.status === 'pending').length, err: s.status === 'failed' && !ko.length ? sinAnsi(s.message).split('\n').find((l) => l.trim()) : '',
      fallos: ko.map((x) => x.title).slice(0, 3).join(' · ') };
  }).sort((a, b) => b.ko - a.ko || (b.err ? 1 : 0) - (a.err ? 1 : 0) || a.suite.localeCompare(b.suite));
  const bloque = (titulo, j) => `<h2>${esc(titulo)}</h2>
    <p>Suites ${j.numTotalTestSuites} (${j.numFailedTestSuites} con fallo) · <span class="ok">${j.numPassedTests} ✓</span> · <span class="ko">${j.numFailedTests} ✗</span> · ${j.numPendingTests} omitidas</p>
    <table><tr><th>Suite</th><th>✓</th><th>✗</th><th>Omitidas</th><th>Fallos (primeros)</th></tr>
    ${tabla(j).filter((f) => f.ko || f.err).concat(tabla(j).filter((f) => !f.ko && !f.err).slice(0, 0)).map((f) => `<tr><td>${esc(f.suite)}</td><td class="ok">${f.ok}</td><td class="${f.ko || f.err ? 'ko' : ''}">${f.ko}</td><td>${f.skip}</td><td>${esc(f.fallos || f.err)}</td></tr>`).join('') || '<tr><td colspan="5" class="ok">Todas las suites en verde</td></tr>'}
    </table>`;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>RG-117 · Regresión del módulo de gases · ${COMMIT}</h1>
    <p>En serie (--runInBand) sobre la base limpia sigma_qa_ss14 (155+ migraciones). Se listan solo las suites con fallo.</p>
    ${bloque('Patrón de jest de .github/workflows/analisis-datos.yml', leer('EV-RG-117_regresion_ci_pattern_r1.json'))}
    ${bloque('src/modules/analisis-gases + src/modules/configuracion-espacio', leer('EV-RG-117_regresion_analisis_gases_r1.json'))}`, 'EV-RG-117_r1_regresion');
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
