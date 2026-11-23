import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { PASS_MINSUR, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const res = [];
const reg = (id, ca, prueba, obtenido, ok) => { res.push({ id, ca, prueba, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 420), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obtenido).replace(/\s+/g, ' ').slice(0, 260)); };
const b = await chromium.launch({ channel: 'msedge' });
const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE' })).newPage();
await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', 'minsur.admin@local.test'); await p.fill('input[type="password"]', PASS_MINSUR); await p.keyboard.press('Enter');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 });
await p.goto('http://localhost:3002/espacios/MINSUR/analisis-datos', { waitUntil: 'load' });
await p.locator('select').first().waitFor({ timeout: 60000 });
async function abrir(eq, g) { await p.locator('select').first().selectOption({ label: eq }); await p.waitForTimeout(1500); const gs = p.locator('select').nth(1); const op = await gs.locator('option').allInnerTexts(); await gs.selectOption({ label: op.find((o) => o.startsWith(g)) }); await p.waitForTimeout(6000); }
await abrir('QA-H11-K', 'H₂S');
await p.getByRole('tab', { name: 'Por hora' }).first().click(); await p.waitForTimeout(2500);
const como = p.getByText(/¿Cómo leer este gráfico\?/).first();
if (await como.count()) { await como.click().catch(() => {}); await p.waitForTimeout(800); }
const tx = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const i = tx.indexOf('Cada punto es el promedio de una hora'); const clave = tx.slice(i, tx.indexOf('Asistente de análisis', i));
reg('UI-28', 'CA3', 'H₂S con una lectura de 22 ppm, por hora: la clave del gráfico principal lista «Acción (norma)» y «Evacuación (norma)» y nada más como límite (sin margen, STEL, TWA ni límites del equipo)', clave, /Acci[oó]n \(norma\)/.test(clave) && /Evacuaci[oó]n \(norma\)/.test(clave) && !/margen|aviso previo|del equipo|Low Limit|High Limit/i.test(clave) && !/(l[ií]mite|raya) (del |de )?(STEL|TWA)/i.test(clave));
reg('UI-29', 'CA1', 'EPP: la clave de «Evacuación (norma)» dice «se retira a quien no lleve equipo de protección personal (EPP)»', clave.match(/.{0,30}equipo de protección personal.{0,12}/)?.[0] ?? 'sin EPP', /equipo de protección personal \(EPP\)/.test(clave));
const eppBtn = p.getByText(/^equipo de protección personal \(EPP\)$/).first();
let def = false; if (await eppBtn.count()) { await eppBtn.hover(); await p.waitForTimeout(500); def = await p.getByText(/Lo que lleva puesto el trabajador para protegerse del gas/).isVisible().catch(() => false); }
reg('UI-30', 'CA1', 'Al pasar el mouse sobre «equipo de protección personal (EPP)» se abre su definición', def, def);
const c = await p.context().newCDPSession(p);
await p.mouse.move(5, 5);
const caja = await p.getByText('Evacuación (norma)').first().evaluate((el) => { const s = el.closest('section') ?? el.parentElement; const r = s.getBoundingClientRect(); return { x: Math.max(0, r.left - 12), y: Math.max(0, r.top + window.scrollY - 12), width: r.width + 24, height: Math.min(r.height + 24, 900) }; }).catch(() => ({ x: 0, y: 0, width: 1440, height: 900 }));
const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...caja, scale: 1 }, captureBeyondViewport: true });
writeFileSync(S + 'capturas/EV-HU11-UI09_clave_norma_h2s.png', Buffer.from(data, 'base64'));
// LEL como nombre de gas
await abrir('QA-H11-L', 'LEL');
const t2 = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
const lel = [...t2.matchAll(/\bLEL\b/g)].map((m) => t2.slice(Math.max(0, m.index - 30), m.index + 20));
reg('UI-31', 'CA1', 'OBSERVADO: LEL solo aparece como nombre del gas (selector «LEL · 97 lecturas» y listas), sin nombre simple ni definición en pantalla', lel.slice(0, 3).join(' | '), lel.length > 0);
writeFileSync(S + 'ui_resultados_b.json', JSON.stringify({ res }, null, 1));
await b.close();
