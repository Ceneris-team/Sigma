import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire('C:/Proyectos/CERVEMANT/apps/client/')('playwright');
const CLAVE = readFileSync('clave.txt', 'utf8').trim();
const b = await chromium.launch({ channel: 'msedge', headless: true });
async function ver(ancho, alto, archivo, sel) {
  const p = await (await b.newContext({ viewport: { width: ancho, height: alto } })).newPage();
  await p.goto('http://localhost:3003/login');
  await p.fill('input[type="email"]', 'owner@sigma.pe'); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 });
  await p.goto('http://localhost:3003/organizaciones', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: archivo });
}
await ver(390, 844, 'capturas/despues_390_tarjetas.png', 'div.relative.overflow-x-auto');
await ver(1440, 900, 'capturas/despues_1440_tabla.png', 'div.relative.overflow-x-auto');
await b.close();
