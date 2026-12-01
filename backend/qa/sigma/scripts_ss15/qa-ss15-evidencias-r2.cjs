/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-252 · SS-15 (SS HU-08) · Ronda 2 · Convierte las salidas originales de la ronda 2 (UI, API,
 * migración B, test:ht22, inspección y verificador) en páginas HTML y su captura PNG. Solo presenta.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss15-evidencias-r2.cjs <carpeta SS-15_HU-08>
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const BASE = process.argv[2];
const R2 = path.join(BASE, 'ronda2');
const leer = (f) => fs.readFileSync(f, 'utf8');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const css = `body{font:13px/1.45 Segoe UI,Arial,sans-serif;margin:18px;color:#1f2937;width:1180px}
h1{font-size:17px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 6px}p.m{color:#6b7280;margin:0 0 12px}table{border-collapse:collapse;width:100%;margin-bottom:14px}
th,td{border:1px solid #e5e7eb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f3f4f6}
.ok{color:#15803d;font-weight:600}.ko{color:#b91c1c;font-weight:600}code,pre{font-size:12px}pre{background:#f9fafb;border:1px solid #e5e7eb;padding:8px;white-space:pre-wrap;margin:0 0 12px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:10px}.g figure{margin:0;border:1px solid #e5e7eb;padding:6px}.g img{width:100%}.g figcaption{font-size:12px;color:#374151;margin-top:4px}`;
const pagina = (t, sub, cuerpo) => `<!doctype html><meta charset="utf-8"><title>${esc(t)}</title><style>${css}</style><h1>${esc(t)}</h1><p class="m">${esc(sub)}</p>${cuerpo}`;
const r = (ok) => (ok ? '<span class="ok">Pasa</span>' : '<span class="ko">Falla</span>');
const lineas = (f) => leer(f).split(/\r?\n/).filter((l) => /^(PASA|FALLA)/.test(l));

async function main() {
  const paginas = [];
  // 1 · CP-318 retest DEF-38
  const ui = [1, 2, 3, 4].flatMap((c) => JSON.parse(leer(path.join(R2, `EV-CP-318r2-c${c}_ui.json`))));
  const figs = ['admin-minsur', 'supervisor-minsur', 'gabinete-minsur', 'admin-cv']
    .map((q) => `<figure><img src="ronda2/EV-CP-318r2-c4-${q}-menu.png"><figcaption>${esc(q)} · corrida 4</figcaption></figure>`).join('');
  const filas = ui.map((v) => `<tr><td>${v.corrida}</td><td>${esc(v.quien)}</td><td>${esc(v.etiquetaEsperada)}</td><td>${v.etiquetaVisible ? 'sí' : 'no'}</td><td>${v.proyectoDemo || v.proyectoDemoModulo ? 'sí' : 'no'}</td><td>${v.detectoresVisibles.length}</td><td>${r(v.okCP318)}</td><td>${r(v.okCP317)}</td></tr>`).join('');
  paginas.push(['EV-CP-318r2_DEF-38_cerrado', pagina('CP-318 · retest de DEF-38 · Edge · develop eb49e132',
    `Menú lateral por espacio y rol · 4 usuarios × 4 corridas (c1–c3 con la base revertida, c4 tras aplicar el traslado) · ${new Date().toLocaleString('es-PE')}`,
    `<div class="g">${figs}</div><h2>Resultado por corrida</h2><table><tr><th>Corrida</th><th>Usuario</th><th>Etiqueta esperada</th><th>Visible</th><th>«Proyecto demo»</th><th>Detectores QA</th><th>CP-318</th><th>CP-317</th></tr>${filas}</table>`)]);
  // 2 · Regresión
  const pre = (t, f) => `<h2>${esc(t)}</h2><pre>${esc(leer(f).trim())}</pre>`;
  const tabla = (t, f) => `<h2>${esc(t)}</h2><table><tr><th>Resultado</th><th>Caso</th></tr>${lineas(f).map((l) => `<tr><td>${r(l.startsWith('PASA'))}</td><td>${esc(l.replace(/^(PASA|FALLA)\s+/, '').slice(0, 230))}</td></tr>`).join('')}</table>`;
  const ht = leer(path.join(R2, 'EV-RG-118_ht22.log')).split(/\r?\n/).filter((l) => /^SIG-2\d\d|Fugas|endpoints/.test(l)).join('\n');
  paginas.push(['EV-RG-118_regresion', pagina('RG-118 · regresión de SS-15 · develop eb49e132',
    'Migración B con el comando de develop, API real con RLS, test:ht22, typecheck/ESLint, inspección (CP-343) y verificador con PG_BIN (CP-344)',
    tabla('Migración B (qa-ss15-migracion.mjs b)', path.join(R2, 'EV-RG-118_migracion_b_consola.log')) +
    tabla('API real (qa-ss15-api.mjs)', path.join(R2, 'EV-RG-118_api_consola.log')) +
    `<h2>test:ht22 (aislamiento entre tenants)</h2><pre>${esc(ht)}</pre>` +
    pre('Typecheck y ESLint del frontend', path.join(BASE, 'EV-RG-118_typecheck.log')))]);
  paginas.push(['EV-CP-343-344_inspeccion_verificador', pagina('CP-343 y CP-344 · inspección de DEF-38 y verificador con PG_BIN · develop eb49e132', '',
    pre('CP-343 · inspección', path.join(BASE, 'EV-CP-343_inspeccion_r2.txt')) + pre('CP-344 · OBS-192', path.join(BASE, 'EV-CP-344_verificador_pgbin.log')))]);

  const browser = await chromium.launch({ channel: 'msedge' });
  for (const [nombre, html] of paginas) {
    const f = path.join(BASE, `${nombre}.html`);
    fs.writeFileSync(f, html);
    const page = await browser.newPage({ viewport: { width: 1220, height: 800 } });
    await page.goto('file:///' + f.replace(/\\/g, '/'));
    await page.screenshot({ path: path.join(BASE, `${nombre}.png`), fullPage: true });
    await page.close();
    console.log('ok', nombre);
  }
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(2); });
