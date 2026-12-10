/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/** QA · SS-254 · SS-19 ronda 2: recortes legibles de las capturas de página completa (sin alterar las originales). */
const path = require('node:path');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const [DIR] = process.argv.slice(2);
const AVISOS = { x: 262, y: 1105, width: 750, height: 505 };
const RECORTES = [
  ['EV-DEF-45_panel_E2_registro_corto_r2.png', 'EV-DEF-45_panel_E2_recorte_r2.png', AVISOS],
  ['EV-DEF-45_panel_E5_corte_3h_r2.png', 'EV-DEF-45_panel_E5_recorte_r2.png', AVISOS],
  ['EV-CP-366_panel_E3_corte_1440_r2.png', 'EV-CP-366_avisos_E3_recorte_r2.png', AVISOS],
  ['EV-DEF-46_panel_E1_dos_dias_r2.png', 'EV-DEF-46_panel_E1_recorte_r2.png', { x: 262, y: 1315, width: 750, height: 640 }],
  ['EV-CP-367_panel_lista_jornadas_E2_r2.png', 'EV-CP-367_lista_jornadas_recorte_r2.png', { x: 272, y: 368, width: 730, height: 610 }],
  ['EV-CP-366_panel_E3_corte_375_r2.png', 'EV-CP-366_375_primera_pantalla_r2.png', { x: 0, y: 0, width: 562, height: 812 }],
  ['EV-CP-366_panel_E3_corte_375_r2.png', 'EV-CP-366_375_aviso_recorte_r2.png', { x: 0, y: 4150, width: 562, height: 700 }],
];
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  for (const [o, d, clip] of RECORTES) {
    const p = path.join(DIR, o);
    const b = require('node:fs').readFileSync(p);
    const v = await browser.newPage({ viewport: { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } });
    await v.goto('file:///' + p.split(path.sep).join('/'));
    await v.waitForTimeout(300);
    await v.screenshot({ path: path.join(DIR, d), clip });
    await v.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
