// Verifica el PDF del informe en esta maquina, donde no hay pdftoppm: abre el HTML
// intermedio con Chrome real, comprueba que ninguna imagen quedo rota y deja una captura.
// Uso: node verificar.mjs <informe.html> <salida.png>
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const html = process.argv[2], salida = process.argv[3];
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const p = await b.newPage({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 1.5 });
const rotas = [];
p.on('requestfailed', r => rotas.push(r.url()));
await p.goto(pathToFileURL(html).href, { waitUntil: 'networkidle' });
const img = await p.evaluate(() => Array.from(document.images).map(i => ({ src: i.currentSrc.slice(-70), ok: i.complete && i.naturalWidth > 0 })));
console.log('imagenes:', img.length, '| rotas:', img.filter(i => !i.ok).length);
img.filter(i => !i.ok).forEach(i => console.log('   ROTA', i.src));
console.log('peticiones fallidas:', rotas.length);
await p.screenshot({ path: salida, fullPage: true });
await b.close();
