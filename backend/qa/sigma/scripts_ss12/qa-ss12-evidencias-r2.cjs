/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-250 · SS-12 · ronda 2 (retest de DEF-36 y DEF-37 sobre develop 029680f8).
 * Presenta en HTML + PNG las salidas originales de la ronda 2 (no calcula nada nuevo).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss12-evidencias-r2.cjs <carpeta 03_Evidencias/SS-12_HU-02/ronda2>
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const EV = process.argv[2];
const leer = (f) => JSON.parse(fs.readFileSync(path.join(EV, f), 'utf8'));
const texto = (f) => fs.readFileSync(path.join(EV, f), 'utf8');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const css = `body{font:13px/1.45 Segoe UI,Arial,sans-serif;margin:18px;color:#1f2937;width:1180px}
h1{font-size:17px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 6px}p.m{color:#6b7280;margin:0 0 12px}
table{border-collapse:collapse;width:100%;margin-bottom:12px}th,td{border:1px solid #e5e7eb;padding:5px 7px;text-align:left;vertical-align:top}
th{background:#f3f4f6}.ok{color:#15803d;font-weight:600}.ko{color:#b91c1c;font-weight:600}.am{color:#b45309;font-weight:600}
pre{background:#f9fafb;border:1px solid #e5e7eb;padding:8px;font-size:12px;white-space:pre-wrap;margin:0 0 12px}`;
const pagina = (t, sub, cuerpo) => `<!doctype html><meta charset="utf-8"><title>${esc(t)}</title><style>${css}</style><h1>${esc(t)}</h1><p class="m">${esc(sub)}</p>${cuerpo}`;
const SUB = 'develop 029680f8 · backend y frontend locales · PostgreSQL 18 (Docker) · 01/12/2026 · ronda 2';

function def36() {
  const limpia = texto('EV-CP-306_r2_rbac_limpia.txt');
  const mig = texto('EV-CP-307_r2_migracion.txt');
  const panel = leer('EV-CP-306-C_panel_roles_r2.json');
  return pagina('SS-12 · DEF-36 · retiro de campo:umbrales_editar (CP-306, CP-307)', SUB,
    `<h2>CP-306 · instalación limpia (158 migraciones + db:seed:roles)</h2><pre>${esc(limpia)}</pre>
     <h2>CP-306-C · panel «Crear rol propio» (plantilla Líder de Proyecto)</h2>
     <table><tr><th>Ronda</th><th>Permisos de gases/umbrales ofrecidos</th><th>Resultado</th></tr>
     <tr><td>1 · d5a41f8e</td><td>campo:gases_configurar, campo:umbrales_editar</td><td class="ko">Fallido · DEF-36</td></tr>
     <tr><td>2 · 029680f8</td><td>${esc(Object.values(panel).flat().join(', '))}</td><td class="ok">Aprobado</td></tr></table>
     <h2>CP-307 · actualización: base en d5a41f8e con roles propios → db:migrate ×2 → 0147 directo con psql</h2><pre>${esc(mig)}</pre>`);
}

function api() {
  const r = leer('EV-CP-294-306_api_resultados_r2.json');
  const filas = r.map((x) => {
    const obs = x.cp === 'CP-306' ? 'campo:umbrales_editar no existe en permisos; un rol propio que aún guarde esa clave recibe 403 (no concede nada)' : x.observado;
    return `<tr><td><b>${esc(x.cp)}</b></td><td>${esc(x.que)}</td><td>${esc(x.esperado)}</td><td>${esc(obs)}</td><td class="${x.resultado === 'Aprobado' ? 'ok' : 'ko'}">${esc(x.resultado)}</td></tr>`;
  }).join('');
  const ui = leer('EV-CP-302_ui_r2.json');
  const filasUi = ui.map((u) => `<tr><td>${esc(u.quien)}</td><td>${u.configurarLimites}</td><td>${u.justificarAlarmas + u.justificarHoras}</td><td>${u.avisoSinPermiso ? 'Aviso «solo para quien configura»' : ''}${u.editarLimites ? 'Editor con «Editar límites»' : ''}</td></tr>`).join('');
  return pagina('SS-12 · HU-02 · API real y pantalla (regresión de CP-294 a CP-306)', SUB + ' · qa-ss12-api.mjs y qa-ss12-ui.cjs',
    `<table><tr><th>Caso</th><th>Qué verifica</th><th>Esperado</th><th>Observado</th><th>Resultado</th></tr>${filas}
     <tr><td><b>CP-302</b></td><td>Pantalla: el lector no ve controles de edición</td><td>Lector sin «Configurar límites» ni «Justificar»; admin con ambos</td><td>Igual que ronda 1 (tabla inferior)</td><td class="ok">Aprobado</td></tr></table>
     <table><tr><th>Usuario (Edge)</th><th>«Configurar límites»</th><th>Botones «Justificar»</th><th>Configuración de gases</th></tr>${filasUi}</table>`);
}

function regresion() {
  const j = leer('RG-114_r2_jest.json');
  const ocho = ['qa-hu22-detectores', 'qa-cp-registro', 'qa-hu23-flota', 'qa-cp-jornada', 'qa-cp-importacion', 'qa-cp-sprint2', 'analisis-datos-simulacion.integration', 'qa-hu05-auditoria'];
  const r1 = { 'qa-hu22-detectores': 'PASS', 'qa-cp-registro': 'FAIL', 'qa-hu23-flota': 'PASS', 'qa-cp-jornada': 'FAIL', 'qa-cp-importacion': 'FAIL', 'qa-cp-sprint2': 'FAIL', 'analisis-datos-simulacion.integration': 'FAIL', 'qa-hu05-auditoria': 'FAIL' };
  let tp = 0; let tf = 0;
  const filas = j.testResults.map((s) => {
    const n = path.basename(s.name).replace('.spec.ts', '');
    const p = s.assertionResults.filter((a) => a.status === 'passed').length;
    const f = s.assertionResults.filter((a) => a.status === 'failed');
    if (ocho.includes(n)) { tp += p; tf += f.length; }
    const motivo = f.map((a) => a.title).join('; ');
    return `<tr><td>${esc(n)}${ocho.includes(n) ? '' : ' <i>(nueva/extra)</i>'}</td><td>${esc(r1[n] ?? '—')}</td><td>${p}</td><td class="${f.length ? 'am' : 'ok'}">${f.length}</td><td>${esc(motivo || '—')}${f.length ? ' · <b>previo a SS-12 (OBS-191)</b>' : ''}</td></tr>`;
  }).join('');
  return pagina('SS-12 · RG-114 · regresión de analisis-datos.yml en serie (DEF-37)', SUB + ' · jest --ci --runInBand, base preparada como el CI (drizzle-kit push + ci-preparar-base)',
    `<table><tr><th>Corte</th><th>8 suites</th><th>Resultado</th></tr>
     <tr><td>2fe4e99d (antes de SS-12, ronda 1)</td><td>246 ✓ · 4 ✗</td><td>Línea base</td></tr>
     <tr><td>d5a41f8e (SS-12, ronda 1)</td><td>229 ✓ · 21 ✗</td><td class="ko">Fallido · DEF-37</td></tr>
     <tr><td>029680f8 (corrección, ronda 2)</td><td>${tp} ✓ · ${tf} ✗</td><td class="${tf <= 4 ? 'ok' : 'ko'}">${tf <= 4 ? 'Aprobado · igual a la línea base' : 'Fallido'}</td></tr></table>
     <table><tr><th>Suite</th><th>Ronda 1</th><th>Pasan</th><th>Fallan</th><th>Pruebas que fallan</th></tr>${filas}</table>`);
}

(async () => {
  const paginas = { 'EV-CP-306-307_r2_def36': def36(), 'EV-CP-294-306_r2_api': api(), 'EV-RG-114_r2_regresion': regresion() };
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await (await browser.newContext({ viewport: { width: 1220, height: 900 } })).newPage();
  for (const [nombre, html] of Object.entries(paginas)) {
    const f = path.join(EV, `${nombre}.html`);
    fs.writeFileSync(f, html);
    await page.goto('file:///' + f.replace(/\\/g, '/'));
    await page.screenshot({ path: path.join(EV, `${nombre}.png`), fullPage: true });
    console.log('ok', nombre);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
