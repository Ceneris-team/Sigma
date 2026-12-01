/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-255 · SS-22 (SS HU-21): páginas de evidencia a partir de las salidas originales de la ronda.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss22-evidencias.cjs <carpeta-ronda> [regresion.json]
 *
 * Genera EV-CP-321-330_r1_api.html/.png (tabla de qa-ss22-api-ui), EV-CP-321-326_r1_jest.png
 * (reporte-qa.html de Jest) y, si se pasa, EV-RG-116_r1_regresion.html/.png.
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR, REG] = process.argv.slice(2);
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const css = `body{font:13px Segoe UI,Arial;margin:18px;color:#1f2933}h1{font-size:17px;margin:0 0 4px}p{color:#52606d;margin:0 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d9e2ec;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f0f4f8}.ok{color:#2f855a;font-weight:600}.ko{color:#c53030;font-weight:600}.am{color:#b7791f;font-weight:600}`;
const clase = (r) => (r === 'Aprobado' ? 'ok' : r === 'Fallido' ? 'ko' : 'am');

async function main() {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const foto = async (html, nombre) => {
    fs.writeFileSync(path.join(DIR, `${nombre}.html`), html);
    await page.goto('file:///' + path.join(DIR, `${nombre}.html`).replace(/\\/g, '/'));
    await page.screenshot({ path: path.join(DIR, `${nombre}.png`), fullPage: true });
  };

  const api = JSON.parse(fs.readFileSync(path.join(DIR, 'EV-CP-321-330_api_ui_r1.json'), 'utf8'));
  const n = (r) => api.resultados.filter((x) => x.resultado === r).length;
  await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <h1>SS-22 · HU-21 · API real y pantalla (qa-ss22-api-ui.cjs) · develop 029680f8</h1>
    <p>${esc(api.fecha)} · API ${esc(api.api)} · Front ${esc(api.front)} · sufijo ${esc(api.sufijo)} ·
    <span class="ok">${n('Aprobado')} aprobadas</span> · <span class="ko">${n('Fallido')} fallidas</span> · <span class="am">${n('Observación')} observación</span></p>
    <table><tr><th>CP</th><th>Qué</th><th>Esperado</th><th>Obtenido</th><th>Resultado</th></tr>
    ${api.resultados.map((r) => `<tr><td>${esc(r.cp)}</td><td>${esc(r.que)}</td><td>${esc(r.esperado)}</td><td>${esc(r.obtenido).slice(0, 220)}</td><td class="${clase(r.resultado)}">${esc(r.resultado)}</td></tr>`).join('')}
    </table>`, 'EV-CP-321-330_r1_api');

  await page.goto('file:///' + path.join(DIR, 'EV-CP-321-326_reporte-qa_r1.html').replace(/\\/g, '/'));
  await page.screenshot({ path: path.join(DIR, 'EV-CP-321-326_r1_jest.png'), fullPage: true });

  if (REG) {
    const j = JSON.parse(fs.readFileSync(REG, 'utf8'));
    const filas = j.testResults.map((s) => {
      const a = s.assertionResults;
      const ko = a.filter((x) => x.status === 'failed');
      return { suite: s.name.split(/[\\/]/).slice(-2).join('/'), ok: a.filter((x) => x.status === 'passed').length, ko: ko.length,
        skip: a.filter((x) => x.status === 'pending').length, det: /detector|ss22|hu22|hu03|flota/.test(s.name), fallos: ko.map((x) => x.title).slice(0, 3).join(' · ') };
    }).sort((a, b) => b.ko - a.ko || Number(b.det) - Number(a.det) || a.suite.localeCompare(b.suite));
    await foto(`<!doctype html><meta charset="utf-8"><style>${css}</style>
      <h1>RG-116 · Regresión con el patrón de analisis-datos.yml (+ qa-hu03) · ${esc(path.basename(REG))}</h1>
      <p>Suites ${j.numTotalTestSuites} · <span class="ok">${j.numPassedTests} ✓</span> · <span class="ko">${j.numFailedTests} ✗</span> · ${j.numPendingTests} omitidas · en serie (--runInBand)</p>
      <table><tr><th>Suite</th><th>Catálogo</th><th>✓</th><th>✗</th><th>Omitidas</th><th>Fallos (primeros)</th></tr>
      ${filas.map((f) => `<tr><td>${esc(f.suite)}</td><td>${f.det ? 'Sí' : ''}</td><td class="ok">${f.ok}</td><td class="${f.ko ? 'ko' : ''}">${f.ko}</td><td>${f.skip}</td><td>${esc(f.fallos)}</td></tr>`).join('')}
      </table>`, 'EV-RG-116_r1_regresion');
  }
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
