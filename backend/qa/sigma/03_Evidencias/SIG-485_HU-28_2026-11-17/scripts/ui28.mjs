// SIG-485 · QA HU-28 (T04) · pantalla en Edge sobre develop. Datos sintéticos (QA-T04-UI).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
mkdirSync('capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, esperado, obtenido, ok) => { res.push({ id, ca, prueba, esperado, obtenido: String(obtenido).slice(0, 220), ok: !!ok }); console.log(ok ? 'OK  ' : 'FAIL', id, `[${ca}]`, prueba, '→', String(obtenido).slice(0, 140)); };
async function cdpShot(pg, ruta, clip) { const c = await pg.context().newCDPSession(pg); const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: true }); writeFileSync(ruta, Buffer.from(data, 'base64')); await c.detach(); }
const URL = 'http://localhost:3002/espacios/MINSUR/admin/configuracion';
const T = 'Editor visual de agentes';

const b = await chromium.launch({ channel: 'msedge' });
// Ventana alta: paleta y secciones visibles a la vez (el arrastre real no se mezcla con el scroll).
const ctx = await b.newContext({ viewport: { width: 1440, height: 2600 } });
const p = await ctx.newPage();
const errores = [];
const alertas = [];
p.on('pageerror', (e) => errores.push(e.message));
p.on('dialog', (d) => { alertas.push(d.message()); void d.accept(); });
p.on('console', (m) => { if (m.type() === 'error' && /hydrat|descendant|cannot contain/i.test(m.text())) errores.push(m.text().slice(0, 160)); });
await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', 'minsur.admin@local.test'); await p.fill('input[type="password"]', pass); await p.keyboard.press('Enter');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45000 }).catch(() => {});
await p.goto(URL, { waitUntil: 'load' });
const titulo = p.getByRole('heading', { name: T });
await titulo.waitFor({ timeout: 60000 });
const verArriba = () => titulo.evaluate((h) => h.scrollIntoView({ block: 'start' }));
const foto = async (nombre, alto = 1500, loc = titulo, antes = 140) => {
  await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await p.evaluate(() => { for (const e of document.querySelectorAll('body *')) { const pos = getComputedStyle(e).position; if (pos === 'fixed' || pos === 'sticky') { e.dataset.qaOculto = e.style.visibility; e.style.visibility = 'hidden'; } } });
  const y = await loc.evaluate((h) => h.getBoundingClientRect().top + window.scrollY);
  await cdpShot(p, `capturas/${nombre}.png`, { x: 280, y: Math.max(0, y - antes), width: 1160, height: alto });
  await p.evaluate(() => { for (const e of document.querySelectorAll('[data-qa-oculto]')) { e.style.visibility = e.dataset.qaOculto; delete e.dataset.qaOculto; } });
};
reg('UI-01', 'CA-1', 'El editor aparece en Configuración para el administrador', 'panel visible', 'visible', true);

// CA-4 · clonar desde la biblioteca global
await p.getByRole('button', { name: 'Clonar de la biblioteca global' }).click();
await p.getByRole('heading', { name: /Biblioteca global · 17 agentes/ }).waitFor({ timeout: 20000 });
await p.getByRole('button', { name: 'Ver formulario' }).nth(6).click(); // Radiación UV
reg('UI-02', 'CA-4', 'La biblioteca muestra los 17 agentes y la vista previa de su formulario', '17 y vista previa', `${await p.getByRole('region', { name: 'Biblioteca global de agentes' }).getByRole('button', { name: /^Clonar / }).count()} agentes`, (await p.getByRole('region', { name: 'Biblioteca global de agentes' }).getByRole('button', { name: /^Clonar / }).count()) === 17 && (await p.getByRole('form', { name: /Vista previa de Radiación UV/ }).isVisible()));
await foto('EV-HU28-02_biblioteca_global', 1300, p.getByRole('region', { name: 'Biblioteca global de agentes' }), 40);
await p.getByRole('button', { name: 'Clonar Sonometría' }).click();
const nombre = `QA-T04-UI Sonometría ${Date.now().toString(36).slice(-5)}`;
await p.getByLabel('Nombre de la copia').fill(nombre);
await p.getByRole('button', { name: 'Clonar', exact: true }).click();
await p.getByText(/se clonó de la biblioteca global/).waitFor({ timeout: 20000 });
await p.getByText('Esquema válido: se puede publicar.').waitFor({ timeout: 15000 });
const chips = await p.getByText(/Vigente: v1|Clonado de: sonometria|Inactivo en campo/).count();
reg('UI-03', 'CA-4', 'La copia se abre en el editor con v1, su origen e «Inactivo en campo»', '3 indicadores', chips, chips === 3);

// CA-1 · arrastrar y soltar con vista previa
const campos = () => p.locator('[data-testid^="campo-"]').count();
const n0 = await campos();
await p.getByRole('button', { name: 'Agregar campo Lista de opciones' }).dragTo(p.getByTestId('soltar-seccion-0'));
await p.waitForTimeout(400);
const ultimoS0 = await p.getByTestId('seccion-0').locator('li').last().innerText();
reg('UI-04', 'CA-1', 'Arrastrar «Lista de opciones» de la paleta al final de la sección 1', 'un campo más, al final', `${n0}→${await campos()} · ${ultimoS0.split('\n')[0]}`, (await campos()) === n0 + 1 && /lista de opciones/i.test(ultimoS0));
const prev = p.getByRole('form', { name: `Vista previa de ${nombre}` });
reg('UI-05', 'CA-1', 'La vista previa muestra el campo nuevo al instante', 'visible', await prev.getByText('Nuevo campo (lista de opciones)').count(), (await prev.getByText('Nuevo campo (lista de opciones)').count()) === 1);
const sec2 = p.getByTestId('seccion-2').locator('li');
const antesMov = await sec2.first().getAttribute('data-testid');
await p.getByTestId('seccion-0').locator('li').first().dragTo(sec2.first());
await p.waitForTimeout(400);
const ahora2 = await p.getByTestId('seccion-2').locator('li').first().getAttribute('data-testid');
reg('UI-06', 'CA-1', 'Arrastrar un campo de la sección 1 a otra sección', 'queda primero en la sección 3', `${antesMov} → ${ahora2}`, ahora2 === 'campo-fecha');
const t0 = await p.getByLabel('Título de la sección 1').inputValue();
const t3 = await p.getByLabel('Título de la sección 3').inputValue();
await p.getByLabel(`Arrastrar sección ${t3}`).dragTo(p.getByTestId('seccion-0').locator('li').nth(1));
await p.waitForTimeout(400);
reg('UI-07', 'CA-1', 'Arrastrar una sección y soltarla sobre otra', `«${t3}» pasa a ser la primera`, `${t0} → ${await p.getByLabel('Título de la sección 1').inputValue()}`, (await p.getByLabel('Título de la sección 1').inputValue()) === t3);
const ordenPrev = await prev.locator('legend').allInnerTexts();
reg('UI-08', 'CA-1', 'La vista previa sigue el nuevo orden de secciones', `primera: ${t3}`, ordenPrev.join(' | '), ordenPrev[0] === t3);
// Sin ratón: clic en la paleta y botones
await p.getByTestId('seccion-1').locator('li').first().locator('button[aria-pressed]').click();
await p.getByRole('button', { name: 'Agregar campo Sí / No' }).click();
const ultS1 = await p.getByTestId('seccion-1').locator('li').last().innerText();
reg('UI-09', 'CA-1', 'Agregar con clic (sin arrastrar) a la sección elegida', 'Sí / No al final de la sección 2', ultS1.split('\n')[0], /sí \/ no/i.test(ultS1));
const nombreUlt = (await p.getByTestId('seccion-1').locator('li').last().getAttribute('data-testid'));
await p.getByTestId('seccion-1').locator('li').last().getByRole('button', { name: /^Subir/ }).click();
const pen = await p.getByTestId('seccion-1').locator('li').nth(-2).getAttribute('data-testid');
reg('UI-10', 'CA-1', 'Mover con el botón ↑', 'sube una posición', pen, pen === nombreUlt);
const anuncio = await p.locator('p[aria-live="polite"].sr-only').innerText();
reg('UI-11', 'CA-1', 'Cada movimiento se anuncia para lectores de pantalla', 'mensaje', anuncio, /ahora es el campo/.test(anuncio));

// CA-2 · validación antes de publicar
await p.getByRole('button', { name: /^Nuevo campo \(lista de opciones\)/ }).click();
await p.getByLabel('Opciones (una por línea)').fill('Única');
await p.getByText(/El esquema tiene \d+ error/).waitFor({ timeout: 10000 });
const msjLista = await p.getByText('Una lista necesita al menos 2 opciones.').first().isVisible();
reg('UI-12', 'CA-2', 'Lista con una opción: error junto al campo y Publicar deshabilitado', 'error visible y botón deshabilitado', `mensaje=${msjLista} deshabilitado=${await p.getByRole('button', { name: /Publicar como versión/ }).isDisabled()}`, msjLista && (await p.getByRole('button', { name: /Publicar como versión/ }).isDisabled()));
await p.getByLabel('Clave del dato').fill('fecha');
await p.getByText(/ya la usa/).first().waitFor({ timeout: 10000 });
reg('UI-13', 'CA-2', 'Clave repetida: se explica con qué campo choca', 'mensaje «ya la usa»', await p.getByText(/ya la usa/).first().innerText(), true);
await foto('EV-HU28-03_validacion_con_errores', 1250, p.getByRole('region', { name: /^Propiedades de/ }), 520);
await p.getByLabel('Opciones (una por línea)').fill('Continuo\nIntermitente\nImpulsivo');
await p.getByLabel('Clave del dato').fill('tipo_ruido');
await p.getByLabel('Etiqueta').fill('Tipo de ruido');
await p.getByRole('region', { name: /^Propiedades de/ }).getByLabel('Obligatorio', { exact: true }).check();
await p.getByText('Esquema válido: se puede publicar.').waitFor({ timeout: 10000 });
const opcPrev = await prev.getByLabel('Tipo de ruido').locator('option').allInnerTexts();
reg('UI-14', 'CA-2', 'Al corregir vuelve a ser válido y la vista previa muestra la lista', 'Continuo, Intermitente, Impulsivo', opcPrev.join(', '), opcPrev.join() === 'Selecciona…,Continuo,Intermitente,Impulsivo');

// Seguridad visual: HTML en la etiqueta se muestra como texto
await p.getByRole('button', { name: /^Tipo de ruido/ }).click();
await p.getByRole('button', { name: 'Agregar campo Texto corto' }).click();
await p.getByLabel('Etiqueta').fill('<img src=x onerror=alert(1)>');
await p.waitForTimeout(800);
reg('UI-15', 'Seguridad', 'Una etiqueta con HTML se muestra como texto, sin ejecutarse', 'texto literal, sin alerta', `texto=${await prev.getByText('<img src=x onerror=alert(1)>').count()} alertas=${alertas.filter((a) => a === '1').length}`, (await prev.getByText('<img src=x onerror=alert(1)>').count()) === 1 && !alertas.includes('1'));
await p.getByRole('button', { name: /^Eliminar <img/ }).click();

// Borrador: recargar sin publicar
await p.reload({ waitUntil: 'load' });
await titulo.waitFor({ timeout: 60000 });
await p.getByLabel('Agente para editar').selectOption({ label: `${nombre} · v1` });
await p.getByText(/Borrador recuperado/).waitFor({ timeout: 15000 });
reg('UI-16', 'CA-1', 'Al recargar sin publicar se recupera el borrador del navegador', 'borrador con «Tipo de ruido»', `aviso=${await p.getByText(/Borrador recuperado/).isVisible()} campo=${await p.getByRole('button', { name: /^Tipo de ruido/ }).count()}`, (await p.getByRole('button', { name: /^Tipo de ruido/ }).count()) === 1);

// CA-3 · publicar
await p.getByText('Esquema válido: se puede publicar.').waitFor({ timeout: 15000 });
await p.getByLabel('Motivo de la versión').fill('Agrega tipo de ruido y reordena secciones');
await p.getByRole('button', { name: 'Publicar como versión 2' }).click();
await p.getByText(/Versión 2 publicada/).waitFor({ timeout: 20000 });
reg('UI-17', 'CA-3', 'Publicar como versión 2', 'aviso y «Vigente: v2»', await p.getByText(/Versión 2 publicada/).innerText(), await p.getByText('Vigente: v2').isVisible());
reg('UI-18', 'CA-3', 'Tras publicar ya no hay cambios pendientes ni borrador', 'botón deshabilitado y sin borrador', `sinCambios=${await p.getByText('Sin cambios respecto a la versión vigente.').isVisible()} borrador=${await p.getByText(/Borrador recuperado/).count()}`, (await p.getByText('Sin cambios respecto a la versión vigente.').isVisible()) && (await p.getByText(/Borrador recuperado/).count()) === 0);
await foto('EV-HU28-04_publicado_v2', 1500, p.getByText(/Versión 2 publicada/), 60);

// 409 entre dos pestañas
const p2 = await ctx.newPage();
await p2.goto(URL, { waitUntil: 'load' });
await p2.getByRole('heading', { name: T }).waitFor({ timeout: 60000 });
await p2.getByLabel('Agente para editar').selectOption({ label: `${nombre} · v2` });
await p2.getByText('Vigente: v2').waitFor({ timeout: 15000 });
await p2.getByRole('button', { name: 'Agregar campo Hora' }).click();
await p2.getByLabel('Motivo de la versión').fill('Pestaña 2');
await p2.getByText('Esquema válido: se puede publicar.').waitFor({ timeout: 15000 });
await p.getByRole('button', { name: 'Agregar campo Fecha' }).click();
await p.getByLabel('Motivo de la versión').fill('Pestaña 1');
await p.getByText('Esquema válido: se puede publicar.').waitFor({ timeout: 15000 });
await p.getByRole('button', { name: 'Publicar como versión 3' }).click();
await p.getByText(/Versión 3 publicada/).waitFor({ timeout: 20000 });
await p2.getByRole('button', { name: 'Publicar como versión 3' }).click();
await p2.getByText(/Se publicó otra versión/).waitFor({ timeout: 20000 });
reg('UI-19', 'CA-3', 'Dos pestañas publican sobre v2: la segunda recibe el aviso y puede recargar', 'aviso y botón «Recargar el agente»', `${await p2.getByText(/Se publicó otra versión/).innerText()} · recargar=${await p2.getByRole('button', { name: 'Recargar el agente' }).isVisible()}`, await p2.getByRole('button', { name: 'Recargar el agente' }).isVisible());
await p2.getByRole('button', { name: 'Recargar el agente' }).click();
await p2.getByText('Vigente: v3').waitFor({ timeout: 15000 });
reg('UI-20', 'CA-3', 'Al recargar, la segunda pestaña ve la versión 3', 'Vigente: v3', 'Vigente: v3', true);
await p2.close();

// Historial en «Versiones de agentes»
await p.getByLabel('Agente para versionar').selectOption({ label: nombre });
await p.getByText('Versión 3 · Vigente').waitFor({ timeout: 15000 });
const hist = await p.locator('ol li strong').allInnerTexts();
reg('UI-21', 'CA-3', 'El historial de versiones muestra v3, v2 y v1 con autor', 'v3 · Vigente, v2, v1', hist.slice(0, 3).join(' | '), hist[0] === 'Versión 3 · Vigente' && hist[1] === 'Versión 2' && hist[2] === 'Versión 1');
await p.getByText('Versión 3 · Vigente').scrollIntoViewIfNeeded();
await cdpShot(p, 'capturas/EV-HU28-05_historial_versiones.png', await p.getByRole('heading', { name: 'Historial de versiones', exact: true }).evaluate((h) => { const r = h.parentElement.getBoundingClientRect(); return { x: r.x - 20, y: r.y + window.scrollY - 20, width: r.width + 40, height: Math.min(r.height, 700) + 40 }; }));

// Agente de código: solo lectura
const sel = p.getByLabel('Agente para editar');
const optCodigo = await sel.locator('optgroup[label^="Formulario en código"] option').first().getAttribute('value');
await sel.selectOption(optCodigo);
await p.getByText(/usa un formulario programado en código/).waitFor({ timeout: 15000 });
reg('UI-22', 'No regresión', 'Un agente de formulario en código se muestra en solo lectura', 'aviso, sin paleta ni Publicar', `paleta=${await p.getByRole('button', { name: 'Agregar campo Número' }).count()} publicar=${await p.getByRole('button', { name: /Publicar como versión/ }).count()}`, (await p.getByRole('button', { name: 'Agregar campo Número' }).count()) === 0 && (await p.getByRole('button', { name: /Publicar como versión/ }).count()) === 0);
await foto('EV-HU28-06_agente_de_codigo', 420, p.getByText(/usa un formulario programado en código/), 160);

// Crear desde cero
await p.getByRole('button', { name: 'Nuevo agente' }).click();
const nombre2 = `QA-T04-UI Calor ${Date.now().toString(36).slice(-5)}`;
await p.getByRole('form', { name: 'Nuevo agente' }).getByLabel('Nombre').fill(nombre2);
await p.getByRole('form', { name: 'Nuevo agente' }).getByLabel('Referencia').selectOption('area');
await p.getByRole('button', { name: 'Crear agente' }).click();
await p.getByText(/se creó/).waitFor({ timeout: 20000 });
reg('UI-23', 'CA-1', 'Crear un agente desde cero desde la pantalla', 'abre en el editor con v1', await p.getByText(/se creó/).innerText(), await p.getByText('Vigente: v1').isVisible());
await foto('EV-HU28-01_editor_arrastrar_y_vista_previa', 1900);
reg('UI-24', 'Calidad', 'Sin errores de JavaScript ni de hidratación en la página', 'ninguno', errores.join(' | ') || 'ninguno', errores.length === 0);

await b.close();
const ok = res.filter((x) => x.ok).length;
console.log(`\n${ok}/${res.length} OK`);
writeFileSync('EV-HU28-07_pantalla.json', JSON.stringify({ fecha: new Date().toISOString(), navegador: 'Microsoft Edge (Playwright)', agentes: [nombre, nombre2], ok, total: res.length, res }, null, 2));
writeFileSync('EV-HU28-07_pantalla.txt', res.map((x) => `${x.ok ? 'OK  ' : 'FALLA'} ${x.id} [${x.ca}] ${x.prueba}\n      esperado: ${x.esperado}\n      obtenido: ${x.obtenido}`).join('\n') + `\n\n${ok}/${res.length} OK\n`);
