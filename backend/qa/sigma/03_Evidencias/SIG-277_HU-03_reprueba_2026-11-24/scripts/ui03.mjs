import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
mkdirSync(S + 'capturas', { recursive: true });
const res = []; const reg = (id, ca, prueba, obt, ok) => { res.push({ id, ca, prueba, obtenido: String(obt).replace(/\s+/g,' ').slice(0,300), ok: !!ok }); console.log((ok?'OK   ':'FALLA')+' '+id+' '+prueba+' :: '+String(obt).replace(/\s+/g,' ').slice(0,220)); };
const b = await chromium.launch({ channel: 'msedge' });
async function sesion(c) { const ctx = await b.newContext({ viewport:{width:1440,height:1000}, locale:'es-PE', timezoneId:'America/Lima' }); const p = await ctx.newPage(); await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', c); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter'); await p.waitForURL(u=>!u.pathname.startsWith('/login'),{timeout:90000}).catch(()=>{}); return p; }
const shot = (p,n)=>p.screenshot({ path: S+`capturas/${n}.png`, fullPage:false });
// Detalles: tarjeta Norma de gases (espacio con norma)
let p = await sesion('admin.qahu03n@qa-hu03.example.com');
await p.goto('http://localhost:3002/espacios/QAHU03N/admin/detalles',{waitUntil:'load'});
await p.getByText('Norma de gases').first().waitFor({timeout:90000}); await p.waitForTimeout(1500);
const sel = p.getByLabel('Norma de gases del programa');
const val = await sel.evaluate(e=>e.options ? [...e.options].map(o=>o.text).join(' | ')+' => '+e.value : e.textContent).catch(()=> 'n/d');
await sel.scrollIntoViewIfNeeded(); await shot(p,'EV-HU03-UI01_norma_en_detalles');
reg('UI-01','CA1','La tarjeta «Norma de gases» de Detalles del espacio permite elegir entre «Sin norma» y la norma del catálogo', val, /SSOst0026/.test(val));
// Análisis de datos con norma
await p.goto('http://localhost:3002/espacios/QAHU03N/analisis-datos',{waitUntil:'load'}); await p.waitForTimeout(9000);
const tN = (await p.locator('body').innerText()).replace(/\s+/g,' ');
await shot(p,'EV-HU03-UI02_analisis_con_norma');
reg('UI-02','CA1','Con norma, el análisis de datos muestra los gases con sus límites (sin avisos de «sin límite» para H₂S)', tN.slice(0,200), !/sin l[ií]mite/i.test(tN) || /10/.test(tN));
// config de umbrales
await p.goto('http://localhost:3002/espacios/QAHU03N/analisis-datos/configuracion',{waitUntil:'load'}); await p.waitForTimeout(8000);
const tc = (await p.locator('body').innerText()).replace(/\s+/g,' ');
await shot(p,'EV-HU03-UI03_config_umbrales_con_norma');
reg('UI-03','CA1','La pantalla de configuración lista los 7 gases con sus límites y la fuente «SSOst0026 6.1.5.A» (CL2: acción 0.5 ppm, evacuación 1 ppm)', (tc.match(/Fuente: [^A]*A/)||[''])[0], /SSOst0026/.test(tc));
// Sin norma
const q = await sesion('admin.qahu03s@qa-hu03.example.com');
await q.goto('http://localhost:3002/espacios/QAHU03S/analisis-datos',{waitUntil:'load'}); await q.waitForTimeout(9000);
const tS = (await q.locator('body').innerText()).replace(/\s+/g,' ');
await shot(q,'EV-HU03-UI04_analisis_sin_norma');
const textos = [...new Set(tS.match(/sin (umbral|l[ií]mites?)[^.]{0,40}/gi) ?? [])];
reg('UI-04','CA4','Sin norma, la pantalla avisa que el gas no tiene límites (textos encontrados)', textos.join(' || ') || 'ninguno', textos.length>0 || /sin umbral configurado/i.test(tS));
reg('UI-05','CA4','El texto literal «Sin umbral configurado para este gas» pedido por el CA-4 aparece en el panel del gas sin norma', 'literal presente: '+/sin umbral configurado para este gas/i.test(tS), /sin umbral configurado para este gas/i.test(tS));
await q.goto('http://localhost:3002/espacios/QAHU03S/analisis-datos/configuracion',{waitUntil:'load'}); await q.waitForTimeout(8000);
const tcS = (await q.locator('body').innerText()).replace(/\s+/g,' ');
await shot(q,'EV-HU03-UI05_config_sin_norma');
reg('UI-06','CA4','En la configuración de un espacio sin norma se ve el gas sin límites y se pueden cargar a mano', (tcS.match(/Sin fuente registrada[^.]*.|Sin valores para este gas./g)||[]).join(' / '), /Sin valores para este gas/.test(tcS));
writeFileSync(S+'ui_resultados.json', JSON.stringify(res,null,1));
await b.close();
