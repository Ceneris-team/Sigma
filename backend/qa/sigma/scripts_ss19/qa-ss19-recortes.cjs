/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/** QA · SS-254 · SS-19 (SS HU-15): recortes legibles de las capturas de página completa (sin alterar las originales). */
const path = require('node:path');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const [DIR] = process.argv.slice(2);
const RECORTES = [
  ['EV-CP-366_panel_E3_corte_1440_r1.png', 1440, 2734, 'EV-CP-366_avisos_E3_recorte_r1.png', { x: 267, y: 1262, width: 750, height: 420 }],
  ['EV-DEF-45_panel_E2_registro_corto_r1.png', 1440, 2414, 'EV-DEF-45_panel_E2_recorte_r1.png', { x: 272, y: 520, width: 740, height: 935 }],
  ['EV-DEF-46_panel_E1_dos_dias_r1.png', 1440, 3038, 'EV-DEF-46_panel_E1_recorte_r1.png', { x: 266, y: 1255, width: 750, height: 710 }],
  ['EV-CP-367_jornadas_E1_PID_r1.png', 1440, 2963, 'EV-CP-367_jornadas_E1_recorte_r1.png', { x: 280, y: 1895, width: 1120, height: 180 }],
];
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  for (const [o, w, h, d, clip] of RECORTES) {
    const v = await browser.newPage({ viewport: { width: w, height: h } });
    await v.goto('file:///' + path.join(DIR, o).split(path.sep).join('/'));
    await v.waitForTimeout(300);
    await v.screenshot({ path: path.join(DIR, d), clip });
    await v.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
