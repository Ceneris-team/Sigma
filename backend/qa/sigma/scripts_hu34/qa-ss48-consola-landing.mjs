/** QA · SS-48 / HU-34 · consola y red de la landing sola, sin navegar al login.
 *  Separa los errores propios de la página de los del resto de la app.
 *  Uso: node qa-ss48-consola-landing.mjs [base-url]            */
import { chromium } from 'file:///C:/Proyectos/Plataforma_San_Martin/backend/node_modules/playwright/index.mjs';
const base = process.argv[2] ?? 'http://127.0.0.1:3048/';
const nav = await chromium.launch({ channel: process.env.SS48_BROWSER_CHANNEL || 'msedge' });
const pag = await (await nav.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const consola = [], fallos = [];
pag.on('console', (m) => m.type() === 'error' && consola.push(m.text()));
pag.on('pageerror', (e) => consola.push('pageerror: ' + e));
pag.on('response', (r) => r.status() >= 400 && fallos.push(`${r.status()} ${r.url()}`));
const r = await pag.goto(base, { waitUntil: 'networkidle' });
await pag.waitForTimeout(3000);
console.log(JSON.stringify({ estado: r.status(), consola, fallos, url: pag.url() }, null, 2));
await nav.close();
