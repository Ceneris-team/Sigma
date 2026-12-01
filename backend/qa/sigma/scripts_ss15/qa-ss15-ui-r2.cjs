/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-252 · SS-15 (SS HU-08) · Ronda 2 · retest de CP-318 / DEF-38 y regresión de CP-317 en Edge.
 * El menú lateral debe mostrar «Proyecto {nombre del espacio}» (Minsur, Cerro Verde) y en ningún espacio
 * «Proyecto demo». Mantiene las comprobaciones de CP-317 (quién ve el módulo de gases).
 *
 *   QA_NODE_MODULES=<backend> SS15_CLAVE=<clave> node qa-ss15-ui-r2.cjs <url-front> <carpeta-evidencias> [corrida]
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [FRONT, OUT, CORRIDA = '1'] = process.argv.slice(2);
const CLAVE = process.env.SS15_CLAVE;
if (!FRONT || !OUT || !CLAVE) throw new Error('Uso: SS15_CLAVE=… node qa-ss15-ui-r2.cjs <front> <evidencias> [corrida]');
const resultados = [];
const casos = [
  { quien: 'admin-minsur', email: 'qa-ss15-mn-admin@sigma.test', espacio: 'MINSUR', nombre: 'Minsur', ve: true },
  { quien: 'supervisor-minsur', email: 'qa-ss15-mn-supervisor@sigma.test', espacio: 'MINSUR', nombre: 'Minsur', ve: true },
  { quien: 'gabinete-minsur', email: 'qa-ss15-mn-gabinete@sigma.test', espacio: 'MINSUR', nombre: 'Minsur', ve: false },
  { quien: 'admin-cv', email: 'qa-ss15-cv-admin@sigma.test', espacio: 'CV', nombre: 'Cerro Verde', ve: false },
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
    const esperada = `Proyecto ${c.nombre}`;
    const v = { corrida: CORRIDA, quien: c.quien, espacio: c.espacio, etiquetaEsperada: esperada, urlInicio: new URL(page.url()).pathname };
    const etiqueta = page.getByText(esperada, { exact: true }).first();
    v.etiquetaVisible = await etiqueta.isVisible().catch(() => false);
    const textoInicio = await page.locator('body').innerText();
    v.proyectoDemo = textoInicio.includes('Proyecto demo');
    v.marcaDemo = (textoInicio.match(/\bdemo\b|soloDemo|entorno de prueba/gi) ?? []).length;
    v.enlacesMenu = await page.locator('a[href*="/analisis-datos"]').count();
    const pref = `EV-CP-318r2-c${CORRIDA}-${c.quien}`;
    await page.screenshot({ path: path.join(OUT, `${pref}-inicio.png`), fullPage: false });
    if (v.etiquetaVisible) {
      const caja = await etiqueta.boundingBox();
      if (caja) await page.screenshot({ path: path.join(OUT, `${pref}-menu.png`), clip: { x: 0, y: 0, width: 420, height: Math.min(1000, caja.y + 160) } });
    }
    const resp = await page.goto(`${FRONT}/espacios/${c.espacio}/analisis-datos`, { waitUntil: 'networkidle', timeout: 120_000 });
    await page.waitForTimeout(4000);
    v.httpModulo = resp?.status() ?? null;
    v.urlModulo = new URL(page.url()).pathname;
    const texto = await page.locator('body').innerText();
    v.proyectoDemoModulo = texto.includes('Proyecto demo');
    v.detectoresVisibles = ['QA-SS15-001', 'QA-SS15-002', 'QA-SS15-003', 'QA-SS15-004'].filter((s) => texto.includes(s));
    v.avisoBloqueo = /404|no encontrad|no tienes acceso|sin acceso|no está habilitado|403/i.test(texto);
    await page.screenshot({ path: path.join(OUT, `${pref}-modulo.png`), fullPage: true });
    v.okCP318 = v.etiquetaVisible && !v.proyectoDemo && !v.proyectoDemoModulo && v.marcaDemo === 0;
    v.okCP317 = c.ve
      ? v.enlacesMenu > 0 && v.urlModulo.endsWith('/analisis-datos') && !v.avisoBloqueo
      : v.enlacesMenu === 0 && v.detectoresVisibles.length === 0 && (v.avisoBloqueo || !v.urlModulo.endsWith('/analisis-datos'));
    v.ok = v.okCP318 && v.okCP317;
    resultados.push(v);
    console.log(`${v.ok ? 'PASA ' : 'FALLA'} c${CORRIDA} · ${c.quien} · ${JSON.stringify(v)}`);
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, `EV-CP-318r2-c${CORRIDA}_ui.json`), JSON.stringify(resultados, null, 2));
  if (resultados.some((r) => !r.ok)) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(2); });
