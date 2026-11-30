/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-252 · SS-15 (SS HU-08) · CP-317: en el navegador, MINSUR opera el módulo de gases con sus
 * datos migrados y sin marca demo; gabinete (vetado) no lo ve; CV ya no lo tiene.
 *
 *   QA_NODE_MODULES=<backend> SS15_CLAVE=<clave> node qa-ss15-ui.cjs <url-front> <carpeta-evidencias>
 *
 * Usa los usuarios *@sigma.test de qa-ss15-sembrar.mjs sobre la base sigma_ss15 ya migrada (escenario B).
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [FRONT, OUT] = process.argv.slice(2);
const CLAVE = process.env.SS15_CLAVE;
if (!FRONT || !OUT || !CLAVE) throw new Error('Uso: SS15_CLAVE=… node qa-ss15-ui.cjs <front> <evidencias>');
const resultados = [];
const casos = [
  { quien: 'admin-minsur', email: 'qa-ss15-mn-admin@sigma.test', espacio: 'MINSUR', ve: true },
  { quien: 'supervisor-minsur', email: 'qa-ss15-mn-supervisor@sigma.test', espacio: 'MINSUR', ve: true },
  { quien: 'gabinete-minsur', email: 'qa-ss15-mn-gabinete@sigma.test', espacio: 'MINSUR', ve: false },
  { quien: 'admin-cv', email: 'qa-ss15-cv-admin@sigma.test', espacio: 'CV', ve: false },
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge' });
  for (const c of casos) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await ctx.newPage();
    await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle', timeout: 120_000 });
    await page.locator('input[type="email"]').fill(c.email);
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(2500);
    const v = { quien: c.quien, espacio: c.espacio, esperado: c.ve ? 've el módulo' : 'no ve el módulo', urlInicio: new URL(page.url()).pathname };
    const enlaces = page.locator(`a[href*="/analisis-datos"]`);
    v.enlacesMenu = await enlaces.count();
    // «Proyecto demo» es la etiqueta global del AppShell (NOMBRE_PROYECTO_PUBLICO, 00224225), igual en
    // todos los espacios: se registra aparte (OBS) y no cuenta como marca demo del espacio.
    const textoInicio = await page.locator('body').innerText();
    v.etiquetaShellProyectoDemo = textoInicio.includes('Proyecto demo');
    v.marcaDemo = (textoInicio.replaceAll('Proyecto demo', '').match(/\bdemo\b|soloDemo|entorno de prueba/gi) ?? []).length;
    await page.screenshot({ path: path.join(OUT, `EV-CP-317-${c.quien}-inicio.png`), fullPage: false });
    const modulo = `${FRONT}/espacios/${c.espacio}/analisis-datos`;
    const resp = await page.goto(modulo, { waitUntil: 'networkidle', timeout: 120_000 });
    await page.waitForTimeout(4000);
    v.httpModulo = resp?.status() ?? null;
    v.urlModulo = new URL(page.url()).pathname;
    const texto = await page.locator('body').innerText();
    v.detectoresVisibles = ['QA-SS15-001', 'QA-SS15-002', 'QA-SS15-003', 'QA-SS15-004'].filter((s) => texto.includes(s));
    v.avisoBloqueo = /404|no encontrad|no tienes acceso|sin acceso|no está habilitado|403/i.test(texto);
    v.marcaDemoModulo = /\bdemo\b|soloDemo/i.test(texto.replaceAll('Proyecto demo', ''));
    await page.screenshot({ path: path.join(OUT, `EV-CP-317-${c.quien}-modulo.png`), fullPage: true });
    v.ok = c.ve
      ? v.enlacesMenu > 0 && v.marcaDemo === 0 && !v.marcaDemoModulo && v.urlModulo.endsWith('/analisis-datos') && !v.avisoBloqueo
      : v.enlacesMenu === 0 && v.detectoresVisibles.length === 0 && (v.avisoBloqueo || !v.urlModulo.endsWith('/analisis-datos'));
    resultados.push(v);
    console.log(`${v.ok ? 'PASA ' : 'FALLA'} CP-317 · ${c.quien} · ${JSON.stringify(v)}`);
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'EV-CP-317_ui.json'), JSON.stringify(resultados, null, 2));
  if (resultados.some((r) => !r.ok)) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(2); });
