/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
// Ejecutar con Next dev en localhost:3000. API simulada; no modifica datos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', {
  paths: [__dirname, ...(process.env.PATH ?? '').split(path.delimiter).map(p => path.resolve(p, '..', '..'))],
}));
const directorio = path.resolve(__dirname, '../app/hu-sa90-test');
const ruta = path.join(directorio, '[codigo]');
assert.ok(directorio.startsWith(path.resolve(__dirname, '../app') + path.sep));
assert.equal(fs.existsSync(directorio), false, 'No sobrescribir rutas existentes.');
const fecha = '2026-10-28';
const desde = `${fecha}T06:00:00`;
const hasta = `${fecha}T08:00:00`;
const umbral = gas => ({ gas, unidad: 'ppm', limiteInferior: null, limiteSuperior: 10,
  evacuacion: 20, holgura: null, stel: 10, twa: 5, umbralCambio: 5, fuenteNorma: null, equipo: null, norma: null });
function serie(equipo, gas) {
  const puntos = Array.from({ length: 25 }, (_, i) => [`${fecha}T${String(6 + Math.floor(i / 12)).padStart(2, '0')}:${String(i % 12 * 5).padStart(2, '0')}:00`, 1]);
  return { equipo, gas, origen: 'blackline', unidad: 'ppm', umbral: umbral(gas), cadenciaMin: 5, puntosPorHora: 12,
    horas: [6, 7].map(h => ({ hora: `${fecha}T0${h}:00:00`, lecturas: 12, intervalos: 12, coberturaMin: 60,
      primeraLectura: `0${h}:00`, ultimaLectura: `0${h}:55`, minimo: 1, promedio: 1, maximo: 1, cambio: null,
      horasDesdeAnterior: null, fueraLimite: false, inflexion: false, justificacion: null })),
    exposicion: { pico: { valor: 1, hora: desde }, minimo: { valor: 1, hora: desde }, stel: null, twa: null,
      aplicaExposicion: true, lecturas: 25, negativas: 0, coberturaMin: 120, periodoMin: 120 },
    intervalos: puntos.map(([t, v]) => ({ t, v, min: v, max: v, tMin: t, tMax: t, lecturas: 1 })),
    puntos, puntosTotales: 25, media15: puntos, acumulado: puntos, tipoAcumulado: 'twa', jornadaMin: 120,
    jornadaHoras: 2, horasReparto: 8, factorJornada: 1, twaNorma: 5, eventos: [], rafagas: [], huecos: [],
    huecosCubiertos: [], fuentes: [], comparacion: null };
}
const disponibles = ['EQ-01', 'EQ-02'].flatMap(equipo => ['H2S', 'CO'].map(gas => ({ equipo, gas,
  origen: 'blackline', usuario: null, unidad: 'ppm', lecturas: 25, desde, hasta, negativas: 0 })));
const nombres = ['Resumen', 'Gráficos', 'Alarmas por rango', 'Registro de la jornada'];
const ids = ['resumen', 'graficos', 'alarmas', 'registro'];

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.QA_BROWSER ? { channel: process.env.QA_BROWSER } : {}) });
  let page;
  const errores = [];
  try {
    fs.mkdirSync(ruta, { recursive: true });
    fs.writeFileSync(path.join(ruta, 'page.tsx'), `'use client';
import Pagina from '@/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/page';
import { ThemeProvider } from '@/modules/theme/ThemeContext';
export default function QA(){return <ThemeProvider><main className="lumina-glass mx-auto max-w-6xl p-4"><Pagina /></main></ThemeProvider>;}`);
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{ name: 'sigma_token', value: 'qa-sa90', url: 'http://localhost:3000', httpOnly: true }]);
    await context.addInitScript(() => localStorage.setItem('sigma_permisos', JSON.stringify({ campo: ['gases_configurar'] })));
    page = await context.newPage();
    const consultas = [];
    page.on('pageerror', e => errores.push(e.message));
    await context.route('**/configuracion-espacio/qa/navegacion', route => route.fulfill({ json: {
      codigo: 'qa', nombre: 'Espacio QA', icono: 'dashboard', colorRgb: '240, 244, 248',
      motorExport: null, firmaFinal: false, modulosActivos: ['analisis_datos'], modulos: [{ clave: 'analisis_datos' }],
    } }));
    await context.route('**/monitoreo/analisis-datos/**', route => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname.split('/analisis-datos/')[1];
      const equipo = url.searchParams.get('equipo');
      const gas = url.searchParams.get('gas');
      consultas.push({ endpoint, equipo, gas, desde: url.searchParams.get('desde'), hasta: url.searchParams.get('hasta') });
      const json = endpoint === 'resumen' ? { importaciones: [], series: disponibles, umbrales: ['H2S', 'CO'].map(umbral) }
        : endpoint === 'serie' ? serie(equipo, gas)
        : endpoint === 'seguridad' ? [{ fecha, gases: ['H2S', 'CO'], lecturas: 25, primeraLectura: '06:00', ultimaLectura: '08:00', registro: null, alarmas: [] }]
        : endpoint === 'alarmas' ? { equipo, desde, hasta, limites: ['H2S', 'CO'].map(umbral), alarmas: [], truncado: false }
        : endpoint === 'asistente/estado' ? null
        : endpoint.startsWith('asistente') ? null : [];
      return route.fulfill({ json });
    });
    const filtros = { equipo: 'EQ-02', gas: 'CO', desde: `${fecha}T06:15:00`, hasta: `${fecha}T07:45:00` };
    const inicial = `http://localhost:3000/hu-sa90-test/qa?${new URLSearchParams({ ...filtros, tab: 'alarmas', conservar: 'si' })}#detalle`;
    await page.goto(inicial);
    const tabs = page.getByRole('tablist', { name: 'Detalle de la jornada' });
    await tabs.waitFor();
    const verificar = async id => {
      await page.locator(`#jornada-panel-${id}`).waitFor({ state: 'visible' });
      assert.equal(await page.getByRole('tabpanel').count(), 1, 'Una sola sección visible.');
      assert.equal(await tabs.getByRole('tab', { selected: true }).getAttribute('id'), `jornada-tab-${id}`);
      const url = new URL(page.url());
      assert.equal(url.searchParams.get('tab'), id);
      for (const [clave, valor] of Object.entries(filtros)) assert.equal(url.searchParams.get(clave), valor);
      assert.equal(url.searchParams.get('conservar'), 'si');
      assert.equal(url.hash, '#detalle');
      assert.equal(await page.getByLabel(/^Equipo/).inputValue(), filtros.equipo);
      assert.equal(await page.getByLabel(/^Gas/).inputValue(), filtros.gas);
      assert.equal(await page.getByLabel('Desde', { exact: true }).inputValue(), filtros.desde.replace(/:00$/, ''));
      assert.equal(await page.getByLabel('Hasta', { exact: true }).inputValue(), filtros.hasta.replace(/:00$/, ''));
    };
    assert.deepEqual(await tabs.getByRole('tab').allTextContents(), nombres);
    await verificar('alarmas');
    assert.equal(await page.locator('#jornada-panel-registro').isVisible(), false);
    console.log('PASS CA1/CA2: cuatro pestañas; entrada directa a Alarmas sin mostrar Registro.');
    for (let i = 0; i < ids.length; i++) {
      await tabs.getByRole('tab', { name: nombres[i], exact: true }).click();
      await verificar(ids[i]);
    }
    await page.getByPlaceholder('Nombre de quien lo llevó puesto').fill('Borrador de prueba');
    const consultasAntes = consultas.filter(c => c.endpoint === 'serie').length;
    await tabs.getByRole('tab', { name: 'Alarmas por rango', exact: true }).click();
    await verificar('alarmas');
    await page.locator('#jornada-panel-alarmas').getByLabel(/^Bloque/).selectOption('30');
    await tabs.getByRole('tab', { name: 'Registro de la jornada', exact: true }).click();
    assert.equal(await page.getByPlaceholder('Nombre de quien lo llevó puesto').inputValue(), 'Borrador de prueba');
    await page.goBack();
    await verificar('alarmas');
    assert.equal(await page.locator('#jornada-panel-alarmas').getByLabel(/^Bloque/).inputValue(), '30');
    await page.goForward();
    await verificar('registro');
    assert.equal(consultas.filter(c => c.endpoint === 'serie').length, consultasAntes, 'Cambiar pestaña no vuelve a solicitar la serie.');
    console.log('PASS CA3/CA4: filtros persistentes, URL, atrás/adelante y borradores de Registro/rango preservados.');
    await page.reload();
    await verificar('registro');
    for (const id of ids) {
      const url = new URL(inicial); url.searchParams.set('tab', id);
      await page.goto(url.href);
      await verificar(id);
    }
    console.log('PASS enlaces: recarga y acceso directo a cada pestaña con equipo, gas y fechas.');
    await page.getByLabel(/^Equipo/).selectOption('EQ-01'); filtros.equipo = 'EQ-01';
    await page.getByLabel(/^Gas/).selectOption('H2S'); filtros.gas = 'H2S';
    await page.getByLabel('Desde', { exact: true }).fill(`${fecha}T06:30`); filtros.desde = `${fecha}T06:30`;
    await page.getByLabel('Hasta', { exact: true }).fill(`${fecha}T07:30`); filtros.hasta = `${fecha}T07:30`;
    await tabs.getByRole('tab', { name: 'Gráficos', exact: true }).click();
    await verificar('graficos');
    await page.reload(); await verificar('graficos');
    await tabs.getByRole('tab', { name: 'Gráficos', exact: true }).focus();
    await page.keyboard.press('ArrowRight'); await verificar('alarmas');
    await page.keyboard.press('End'); await verificar('registro');
    await page.keyboard.press('Home'); await verificar('resumen');
    await page.keyboard.press('ArrowLeft'); await verificar('registro');
    console.log('PASS filtros editados y teclado: flechas, Inicio y Fin activan la pestaña y su URL.');
    await page.getByRole('button', { name: 'Quitar fechas', exact: true }).click();
    assert.equal(new URL(page.url()).searchParams.has('desde'), false);
    assert.equal(new URL(page.url()).searchParams.has('hasta'), false);
    await page.goto('http://localhost:3000/hu-sa90-test/qa?tab=inexistente');
    await page.locator('#jornada-panel-resumen').waitFor({ state: 'visible' });
    await tabs.getByRole('tab', { name: 'Alarmas por rango', exact: true }).click();
    assert.equal(new URL(page.url()).searchParams.get('equipo'), 'EQ-01');
    assert.equal(new URL(page.url()).searchParams.get('gas'), 'H2S');
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth), true, 'Pestañas sin desbordamiento en móvil.');
    assert.deepEqual(errores, []);
    console.log('PASS bordes: quitar ambas fechas, pestaña inválida, selección predeterminada compartible y pestañas móviles. Sin errores de navegador.');
  } catch (error) {
    if (page) console.error({ url: page.url(), errores, contenido: (await page.locator('body').innerText()).slice(0, 5000) });
    throw error;
  } finally {
    await browser.close();
    const archivo = path.join(ruta, 'page.tsx');
    if (fs.existsSync(archivo)) fs.unlinkSync(archivo);
    if (fs.existsSync(ruta)) fs.rmdirSync(ruta);
    if (fs.existsSync(directorio)) fs.rmdirSync(directorio);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
