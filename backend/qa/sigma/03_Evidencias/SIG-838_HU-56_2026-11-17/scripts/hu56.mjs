// SIG-838 · HU-56 · vista «Análisis de datos»: reorganización (SIG-834), carrusel de gráficos (SIG-835) y asistente lateral (SIG-836). Edge, supervisor, datos sintéticos QA-EQ-008.
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium, pass } from './uilib.mjs';
mkdirSync('img', { recursive: true });
const res = [];
const reg = (id, prueba, esperado, obtenido, ok) => res.push({ id, prueba, esperado: String(esperado), obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 280), ok: !!ok });
const b = await chromium.launch({ channel: 'msedge', headless: true });

async function abrir(ancho = 1440, alto = 1000, query = '') {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', 'minsur.higienista@local.test'); await p.fill('input[type="password"]', pass); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45000 }).catch(() => {});
  await p.goto('http://localhost:3002/espacios/MINSUR/analisis-datos?equipo=QA-EQ-008&gas=H2S' + query, { waitUntil: 'load' });
  await p.waitForFunction(() => document.body.innerText.includes('fuera de límite') || document.body.innerText.includes('Selecciona'), null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(2500);
  return { ctx, p };
}
const panel = (p) => p.getByLabel('Asistente de análisis de datos');
const mensajes = async (p) => (await panel(p).innerText()).replace(/\s+/g, ' ');
const pestana = async (p, n) => { await p.getByRole('tab', { name: n, exact: true }).first().click(); await p.waitForTimeout(1500); };

// ---------- Escritorio 1440 ----------
let { ctx, p } = await abrir();
await p.screenshot({ path: 'img/EV-HU56-01_escritorio_1440.png' });
const caja = await panel(p).boundingBox();
const tabs = await p.getByRole('tab', { name: 'Resumen', exact: true }).first().boundingBox();
const pestanas = await p.locator('[role="tablist"]').first().boundingBox();
reg('A1', 'SIG-836 · a 1440 px el asistente está fijo a la derecha, visible sin desplazar, y no tapa el contenido', 'panel visible en la mitad derecha y dentro de la pantalla; el contenido termina antes del panel',
  `panel x=${caja && Math.round(caja.x)} y=${caja && Math.round(caja.y)} ancho=${caja && Math.round(caja.width)} alto=${caja && Math.round(caja.height)}; pestañas terminan en x=${pestanas && Math.round(pestanas.x + pestanas.width)}`,
  caja && caja.x > 720 && caja.y >= 0 && caja.y + 40 < 1000 && pestanas && pestanas.x + pestanas.width <= caja.x + 2);
// SIG-834 orden de la página
const y = async (texto) => { const l = p.getByText(texto, { exact: true }).first(); return (await l.count()) ? (await l.boundingBox())?.y ?? null : null; };
const yEquipo = (await p.locator('select', { has: p.locator('option', { hasText: 'QA-EQ-008 · QA SIG-373' }) }).first().boundingBox())?.y ?? null, yTabs = tabs?.y ?? null, yFaq = await y('Preguntas frecuentes'), yHist = await y('Historial de eliminaciones');
reg('O1', 'SIG-834 · orden: medición y filtros primero; preguntas frecuentes e historial al final', 'EQUIPO < pestañas < Preguntas frecuentes e Historial', `y: equipo=${yEquipo && Math.round(yEquipo)} pestañas=${yTabs && Math.round(yTabs)} preguntas=${yFaq && Math.round(yFaq)} historial=${yHist && Math.round(yHist)}`, yEquipo != null && yTabs != null && yFaq != null && yHist != null && yEquipo < yTabs && yTabs < yFaq && yTabs < yHist);
const cuerpo = (await p.locator('main').first().innerText().catch(async () => p.locator('body').innerText())).replace(/\s+/g, ' ');
reg('O2', 'SIG-834 · se conservan los avisos de riesgo', 'aviso de horas fuera de límite y de jornada incompleta', `fuera de límite: ${/fuera de límite/.test(cuerpo)}; jornada a medias: ${/jornada está a medias|falta un export obligatorio/i.test(cuerpo)}`, /fuera de límite/.test(cuerpo));
// Asistente: resumen sin IA
const antes = await mensajes(p);
const bResumir = panel(p).getByRole('button', { name: /^(Resumir jornada|Volver a analizar)$/ }).first();
const etiquetaResumir = await bResumir.innerText();
await bResumir.click(); await p.waitForTimeout(4000);
const tras = await mensajes(p);
reg('A2', 'SIG-836 · «Resumir jornada» (o «Volver a analizar» si ya había un resumen guardado) sin IA externa responde con el motor automático', 'aparece una respuesta del motor automático', `botón: ${etiquetaResumir}; aviso sin IA: ${/IA no está disponible|resumen automático/.test(tras)}; texto: ${tras.slice(-160)}`, /IA no está disponible|resumen automático/.test(tras));
// Enviar con Enter, Shift+Enter, vacío
const caja2 = panel(p).locator('textarea, input[type="text"]').first();
await caja2.fill(''); await caja2.press('Enter'); await p.waitForTimeout(800);
const vacio = await mensajes(p);
reg('A3', 'SIG-836 · Enter con la caja vacía no envía nada', 'la conversación no cambia', vacio === tras ? 'no cambió' : 'cambió', vacio === tras);
await caja2.fill('¿Cuál fue el pico'); await caja2.press('Shift+Enter'); await caja2.type('del H2S?');
const valor = await caja2.inputValue();
reg('A4', 'SIG-836 · Shift+Enter hace otra línea y no envía', 'el texto queda con salto de línea en la caja', JSON.stringify(valor), valor.includes('\n'));
await caja2.press('Enter'); await p.waitForTimeout(4500);
const tras2 = await mensajes(p);
reg('A5', 'SIG-836 · Enter envía la pregunta y llega respuesta', 'la pregunta y una respuesta aparecen en la conversación', `pregunta visible: ${/pico/.test(tras2)}; creció: ${tras2.length > tras.length}`, /pico/.test(tras2) && tras2.length > tras.length);
// conservar al cambiar de pestaña y al plegar
const hilo = await mensajes(p);
for (const n of ['Gráficos', 'Alarmas por rango', 'Registro de la jornada', 'Resumen']) await pestana(p, n);
const hilo2 = await mensajes(p);
reg('A6', 'SIG-836 · la conversación se conserva al cambiar de pestaña', 'mismo contenido', hilo2.includes('pico') ? 'se conserva' : 'se perdió', hilo2.includes('pico'));
await panel(p).getByRole('button', { name: 'Cerrar asistente' }).click(); await p.waitForTimeout(800);
const visibleCerrado = await panel(p).isVisible();
const boton = p.getByRole('button', { name: /Asistente IA/ });
await boton.click(); await p.waitForTimeout(800);
const hilo3 = await mensajes(p);
reg('A7', 'SIG-836 · plegar y volver a abrir conserva la conversación', 'se oculta y vuelve con el mismo hilo', `oculto al cerrar: ${!visibleCerrado}; hilo al reabrir: ${hilo3.includes('pico')}`, !visibleCerrado && hilo3.includes('pico'));
await p.screenshot({ path: 'img/EV-HU56-02_asistente_con_conversacion.png' });
// cambiar de gas reinicia el hilo
const selGas = p.locator('select', { has: p.locator('option', { hasText: /lecturas/ }) }).last();
await selGas.selectOption({ index: 2 }, { force: true }); await p.waitForTimeout(3500);
const hilo4 = await mensajes(p);
reg('A8', 'SIG-836 · cambiar de gas inicia otro hilo (no mezcla la conversación del H₂S)', 'la pregunta del H₂S ya no está', hilo4.includes('pico del H2S') ? 'sigue el hilo anterior' : 'hilo nuevo', !hilo4.includes('pico del H2S'));
await selGas.selectOption({ index: 0 }, { force: true }); await p.waitForTimeout(3000);

// ---------- Carrusel ----------
await pestana(p, 'Gráficos');
const car = p.getByRole('region', { name: 'Gráficos de la jornada' });
const lista = car.getByRole('tablist', { name: 'Seleccionar gráfico' });
const nombres = await lista.getByRole('tab').evaluateAll((e) => e.map((x) => x.textContent.trim()));
const contador = async () => (await car.locator('[aria-live="polite"]').first().innerText()).replace(/\s+/g, ' ');
const seleccionado = async () => lista.getByRole('tab', { selected: true }).first().innerText();
const visibles = async () => car.getByRole('tabpanel').evaluateAll((e) => e.filter((x) => x.offsetParent !== null && !x.hidden).length);
const lienzos = async () => car.locator('canvas, svg[role="img"], .echarts-for-react, [_echarts_instance_]').count();
reg('C1', 'SIG-835 · el carrusel muestra un gráfico a la vez, con contador y selector', 'contador «1 de N», 1 panel visible', `vistas=${JSON.stringify(nombres)}; contador=«${await contador()}»; paneles visibles=${await visibles()}; seleccionado=${await seleccionado()}`, nombres.length >= 3 && (await visibles()) === 1);
await p.screenshot({ path: 'img/EV-HU56-03_carrusel_1.png' });
const url1 = p.url();
await car.getByRole('button', { name: 'Gráfico siguiente' }).click(); await p.waitForTimeout(1500);
const sel2 = await seleccionado(); const url2 = p.url();
reg('C2', 'SIG-835 · «siguiente» pasa al segundo gráfico y la URL lo recuerda (?grafico=)', 'segundo seleccionado; grafico= cambia en la URL', `seleccionado=${sel2}; contador=«${await contador()}»; grafico antes=${new URL(url1).searchParams.get('grafico')} después=${new URL(url2).searchParams.get('grafico')}`, sel2 === nombres[1] && new URL(url2).searchParams.get('grafico') && new URL(url2).searchParams.get('grafico') !== new URL(url1).searchParams.get('grafico'));
await car.getByRole('button', { name: 'Gráfico anterior' }).click(); await p.waitForTimeout(1200);
reg('C3', 'SIG-835 · «anterior» vuelve al primero', `primero (${nombres[0]})`, await seleccionado(), (await seleccionado()) === nombres[0]);
await lista.getByRole('tab', { selected: true }).first().focus(); await p.keyboard.press('End'); await p.waitForTimeout(1000);
const ultimo = await seleccionado();
await p.keyboard.press('Home'); await p.waitForTimeout(1000); const primero = await seleccionado();
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1000); const derecha = await seleccionado();
reg('C4', 'SIG-835 · teclado: End, Home y flecha derecha', `End → ${nombres.at(-1)}; Home → ${nombres[0]}; → → ${nombres[1]}`, `End → ${ultimo}; Home → ${primero}; → → ${derecha}`, ultimo === nombres.at(-1) && primero === nombres[0] && derecha === nombres[1]);
await p.keyboard.press('End'); await p.waitForTimeout(800);
const sigUltimo = car.getByRole('button', { name: 'Gráfico siguiente' });
const deshab = await sigUltimo.isDisabled();
if (!deshab) { await sigUltimo.click(); await p.waitForTimeout(1000); }
reg('C5', 'SIG-835 · en el último gráfico, «siguiente» no se sale del carrusel', 'deshabilitado o vuelve al primero, sin quedar en blanco', `siguiente deshabilitado: ${deshab}; seleccionado tras pulsar: ${await seleccionado()}; paneles visibles=${await visibles()}`, (await visibles()) === 1);
const fijo = await seleccionado(); await p.waitForTimeout(8000);
reg('C6', 'SIG-835 · no avanza solo', 'el mismo gráfico tras 8 s', `${fijo} → ${await seleccionado()}`, fijo === (await seleccionado()));
await p.screenshot({ path: 'img/EV-HU56-04_carrusel_ultimo.png' });

await ctx.close();

// enlace directo y valor inválido
({ ctx, p } = await abrir(1440, 1000, '&tab=graficos&grafico=grafico-media15'));
let car2 = p.getByRole('region', { name: 'Gráficos de la jornada' });
const directo = await car2.getByRole('tablist', { name: 'Seleccionar gráfico' }).getByRole('tab', { selected: true }).first().innerText().catch(() => '(sin carrusel)');
await ctx.close();
({ ctx, p } = await abrir(1440, 1000, '&tab=graficos&grafico=no-existe'));
car2 = p.getByRole('region', { name: 'Gráficos de la jornada' });
const invalido = await car2.getByRole('tablist', { name: 'Seleccionar gráfico' }).getByRole('tab', { selected: true }).first().innerText().catch(() => '(sin carrusel)');
const vis2 = await car2.getByRole('tabpanel').evaluateAll((e) => e.filter((x) => x.offsetParent !== null && !x.hidden).length).catch(() => 0);
reg('C7', 'SIG-835 · enlace directo ?grafico=grafico-media15 abre ese gráfico; un valor inexistente cae en el primero', `media móvil; con valor inválido: ${nombres[0]} y 1 panel`, `directo=${directo}; inválido=${invalido} (paneles visibles=${vis2})`, /media/i.test(directo) && invalido === nombres[0] && vis2 === 1);
// rango de fechas invertido
const fechas = p.locator('input[type="datetime-local"]');
let a9 = 'sin campos de fecha';
if ((await fechas.count()) >= 2) {
  await fechas.nth(0).fill('2026-10-30T14:00'); await fechas.nth(1).fill('2026-10-30T06:00'); await p.keyboard.press('Tab'); await p.waitForTimeout(2500);
  const txt = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const activos = await panel(p).getByRole('button', { name: /Enviar pregunta|Resumir jornada/ }).evaluateAll((e) => e.filter((x) => !x.disabled && x.offsetParent !== null).length);
  const panelTxt = (await panel(p).innerText()).replace(/\s+/g, ' ');
  a9 = { aviso: (txt.match(/La fecha Desde no puede ser posterior a Hasta[^.]*\./) || ['(sin aviso)'])[0], botonesActivosDelAsistente: activos, asistenteDice: panelTxt.slice(-110) };
  await p.screenshot({ path: 'img/EV-HU56-05_rango_invertido.png' });
}
reg('A9', 'SIG-836 · rango de fechas invertido: aviso antes de pedir datos y asistente inhabilitado', 'mensaje de rango inválido; botones del asistente deshabilitados', JSON.stringify(a9), typeof a9 === 'object' && a9.aviso !== '(sin aviso)' && a9.botonesActivosDelAsistente === 0);
await ctx.close();

// ---------- 1280 y móvil ----------
({ ctx, p } = await abrir(1280, 900));
const c1280 = await panel(p).boundingBox();
reg('M1', 'SIG-836 · a 1280 px (límite) el asistente sigue fijo a la derecha', 'panel visible en la mitad derecha', c1280 ? `x=${Math.round(c1280.x)} ancho=${Math.round(c1280.width)}` : 'no visible', c1280 && c1280.x > 640);
await ctx.close();
({ ctx, p } = await abrir(390, 844));
const btn = p.getByRole('button', { name: /Asistente IA/ });
const bb = await btn.boundingBox();
const panelOculto = !(await panel(p).isVisible());
await p.screenshot({ path: 'img/EV-HU56-06_movil_cerrado.png' });
reg('M2', 'SIG-836 · en móvil (390×844) el asistente empieza cerrado, con botón abajo a la derecha', 'panel oculto; botón visible en la esquina inferior derecha', `panel oculto: ${panelOculto}; botón x=${bb && Math.round(bb.x)} y=${bb && Math.round(bb.y)}`, panelOculto && bb && bb.x > 195 && bb.y > 422);
await btn.click(); await p.waitForTimeout(1000);
const pm = await panel(p).boundingBox();
await p.screenshot({ path: 'img/EV-HU56-07_movil_abierto.png' });
reg('M3', 'SIG-836 · abierto en móvil, el panel cabe en la pantalla', 'dentro de 390×844', pm ? `x=${Math.round(pm.x)} y=${Math.round(pm.y)} ancho=${Math.round(pm.width)} alto=${Math.round(pm.height)}` : 'no visible', pm && pm.x >= 0 && pm.x + pm.width <= 390 && pm.y >= 0 && pm.y + pm.height <= 844);
await panel(p).locator('textarea, input[type="text"]').first().focus(); await p.keyboard.press('Escape'); await p.waitForTimeout(800);
const cerrado = !(await panel(p).isVisible());
const foco = await p.evaluate(() => (document.activeElement?.textContent || '').trim());
reg('M4', 'SIG-836 · Escape con el foco en el chat lo cierra y devuelve el foco al botón', 'panel cerrado; foco en «Asistente IA»', `cerrado: ${cerrado}; foco en: «${foco.slice(0, 40)}»`, cerrado && /Asistente IA/.test(foco));
const desborde = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: document.documentElement.clientWidth }));
reg('M5', 'móvil: la página entera ¿se desborda en horizontal? (límite que declara el desarrollo: la barra lateral global)', 'informativo', `ancho del contenido=${desborde.ancho} px en una ventana de ${desborde.ventana} px`, true);
await ctx.close();
await b.close();
writeFileSync('EV-HU56-08_resultados.json', JSON.stringify(res, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado: ${r.esperado} | obtenido: ${r.obtenido}`);
