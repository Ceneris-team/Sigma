/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-251 · SS-14 (SS HU-07) ronda 2: página de evidencia del retest de DEF-39 (CP-342).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss14-evidencias-r2.cjs <carpeta-ronda2>
 *
 * Lee EV-CP-342_jest_sig276_r2.json y EV-CP-342_ci_patron_r2.log y genera EV-DEF-39_r2_retest.html/.png.
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const [DIR] = process.argv.slice(2);
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const css = `body{font:13px Segoe UI,Arial;margin:18px;color:#1f2933}h1{font-size:17px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 4px}p{color:#52606d;margin:0 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d9e2ec;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f0f4f8}.ok{color:#2f855a;font-weight:600}.ko{color:#c53030;font-weight:600}pre{background:#f7fafc;border:1px solid #d9e2ec;padding:8px;white-space:pre-wrap;font-size:11.5px}`;
(async () => {
  const j = JSON.parse(fs.readFileSync(path.join(DIR, 'EV-CP-342_jest_sig276_r2.json'), 'utf8'));
  const ci = fs.readFileSync(path.join(DIR, 'EV-CP-342_ci_patron_r2.log'), 'utf8');
  const casos = j.testResults.flatMap((s) => s.assertionResults);
  const filas = casos
    .map((c) => `<tr><td>${esc(c.title.slice(0, 70))}</td><td class="${c.status === 'passed' ? 'ok' : c.status === 'failed' ? 'ko' : ''}">${esc(c.status)}</td></tr>`)
    .join('');
  const html = `<!doctype html><meta charset="utf-8"><style>${css}</style>
  <h1>SS-14 · HU-07 · Retest de DEF-39 (CP-342) · develop 08dc59cc (corrección badba07d)</h1>
  <p>Ronda 2 · 03/12/2026 · PostgreSQL local · <span class="ok">${j.numPassedTests} aprobada</span> · <span class="ko">${j.numFailedTests} fallidas</span> · ${j.numPendingTests} omitidas por el filtro -t «SIG-276»</p>
  <h2>1 · hu03-norma-cliente-sql.integration.spec.ts -t "SIG-276"</h2>
  <table><tr><th>Prueba</th><th>Estado</th></tr>${filas}</table>
  <p>En la ronda 1 esta prueba fallaba con UnauthorizedException; ahora pasa un usuarioId y la auditoría conserva su autor.</p>
  <h2>2 · ¿Entra en el CI? Patrón del paso «Pruebas» de analisis-datos.yml</h2><pre>${esc(ci)}</pre>`;
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 360 } });
  fs.writeFileSync(path.join(DIR, 'EV-DEF-39_r2_retest.html'), html);
  await page.goto('file:///' + path.join(DIR, 'EV-DEF-39_r2_retest.html').split(path.sep).join('/'));
  await page.screenshot({ path: path.join(DIR, 'EV-DEF-39_r2_retest.png'), fullPage: true });
  await browser.close();
})();
