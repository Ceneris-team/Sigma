/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
// Evidencia textual exclusivamente: no genera imágenes, capturas ni trazas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', {
  paths: [__dirname, ...(process.env.PATH ?? '').split(path.delimiter).map(p => path.resolve(p, '..', '..'))],
}));
const directorio = path.resolve(__dirname, '../app/hu-sa65-test');
const temporal = path.join(directorio, 'page.tsx');
assert.ok(directorio.startsWith(path.resolve(__dirname, '../app') + path.sep));
assert.equal(fs.existsSync(directorio), false, 'No sobrescribir rutas existentes.');
const id = '11111111-1111-4111-8111-111111111111';
const estado = { politicas: ['fichas','fotos','documentos'].map(tipo => ({ tipo, dias: null, activa: false, version: 0 })),
  proyectos: [{ id, nombre: 'Proyecto QA' }], bloqueos: [], ejecuciones: [], archivos: [], vistaPrevia: [] };
const solicitudes = [];
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.QA_BROWSER ? { channel: process.env.QA_BROWSER } : {}) });
  try {
    fs.mkdirSync(directorio);
    fs.writeFileSync(temporal, `'use client';
import { RetencionPanel } from '@/components/espacios/panel/RetencionPanel';
export default function QA(){return <main className="lumina-glass mx-auto max-w-3xl p-6"><RetencionPanel codigo="qa-retencion" /></main>;}`);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies([{ name: 'sigma_token', value: 'qa-retencion', url: 'http://localhost:3000', httpOnly: true }]);
    const page = await context.newPage();
    const errores = [];
    page.on('pageerror', e => errores.push(e.message));
    await page.route('**/configuracion-espacio/qa-retencion/retencion**', async route => {
      const req = route.request(); const p = new URL(req.url()).pathname;
      if (req.method() === 'GET') return route.fulfill({ json: p.endsWith('/recursos') ? [{ id, recurso_id: id, tipo: 'fotos', fuente: 'ficha_fotos', nombre: 'Foto de campo QA' }] : estado });
      const body = req.postDataJSON(); solicitudes.push({ p, body });
      if (p.includes('/politicas/')) {
        const tipo = p.split('/').at(-1);
        Object.assign(estado.politicas.find(r => r.tipo === tipo), body, { version: 1 });
      } else if (p.endsWith('/bloqueos')) {
        estado.bloqueos = [{ id, tipo: body.tipo ?? null, recurso_id: body.recursoRegistroId ?? null, proyecto_id: body.proyectoId ?? null,
          motivo: body.motivo, creado_en: new Date().toISOString(), creado_por: id, liberado_en: null, motivo_liberacion: null }];
      } else if (p.endsWith('/liberar')) {
        estado.bloqueos[0].liberado_en = new Date().toISOString(); estado.bloqueos[0].motivo_liberacion = body.motivo;
      } else if (p.endsWith('/ejecutar')) {
        estado.ejecuciones = [{ id, origen: 'manual', inicio: new Date().toISOString(), fin: new Date().toISOString(), candidatos: 1,
          eliminados: 0, bloqueados: 1, errores: 0, detalle_error: null }];
      }
      return route.fulfill({ json: p.endsWith('/ejecutar') ? estado.ejecuciones[0] : {} });
    });
    await page.goto('http://localhost:3000/hu-sa65-test');
    await page.getByRole('heading', { name: 'Conservación y eliminación de datos' }).waitFor();
    await page.getByRole('button', { name: 'Guardar regla de fotos', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Aplicar reglas ahora', exact: true }).isDisabled(), true);
    await page.getByRole('heading', { name: 'Define cuánto tiempo conservar los datos' }).waitFor();
    await page.getByRole('heading', { name: 'Protege lo que necesites conservar' }).waitFor();
    await page.getByRole('heading', { name: 'Revisa qué se eliminará' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Proteger datos', exact: true }).isVisible(), false);
    console.log('PASS UI: tres pasos claros; sin reglas activas no se permite aplicar eliminaciones; protección opcional plegada.');
    const foto = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Fotos', exact: true }) });
    await foto.getByLabel('Conservar durante (días)').fill('90');
    await foto.getByLabel('Eliminar automáticamente al cumplir este plazo').check();
    await foto.getByRole('button', { name: 'Guardar regla de fotos', exact: true }).click();
    const modal = page.getByRole('dialog');
    await modal.waitFor();
    const color = await modal.evaluate(el => getComputedStyle(el).backgroundColor);
    assert.match(color, /^rgb\(/, 'El diálogo debe tener fondo opaco');
    assert.match(await modal.textContent(), /90 días/);
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByText('Regla guardada.', { exact: true }).waitFor();
    assert.equal(solicitudes[0].body.dias, 90);
    assert.equal(solicitudes[0].body.activa, true);
    console.log('PASS UI: regla por tipo, activación y confirmación con fondo opaco.');
    await page.getByText('Añadir protección contra eliminación', { exact: true }).click();
    await page.getByLabel('¿Qué necesitas proteger?', { exact: true }).selectOption('proyecto');
    await page.getByLabel('Proyecto', { exact: true }).selectOption(id);
    await page.getByLabel('¿Por qué deben conservarse?', { exact: true }).fill('Expediente judicial QA');
    await page.getByRole('button', { name: 'Proteger datos', exact: true }).click();
    await page.getByText('Protección registrada. Estos datos no podrán eliminarse.', { exact: true }).waitFor();
    assert.equal(solicitudes.at(-1).body.proyectoId, id);
    console.log('PASS UI: selección de proyecto y creación de bloqueo con motivo.');
    await page.getByRole('heading', { name: 'Proyecto QA', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Aplicar reglas ahora' }).click();
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByText('Revisión finalizada. Consulta el historial de eliminaciones.', { exact: true }).waitFor();
    await page.getByText(/Ver historial de eliminaciones \(1 revisiones recientes\)/).click();
    await page.getByText('0 eliminados · 1 protegidos · 0 errores', { exact: true }).waitFor();
    console.log('PASS UI: ejecución manual e historial de recursos bloqueados.');
    await page.getByRole('button', { name: 'Retirar protección' }).click();
    await modal.getByLabel('Motivo para retirar la protección').fill('Proceso concluido QA');
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByText('Protección retirada. Los datos vencidos podrán eliminarse según las reglas activas.', { exact: true }).waitFor();
    await page.getByText('Ver registro de protecciones recientes', { exact: true }).click();
    assert.match(await page.locator('body').textContent(), /Proceso concluido QA/);
    await page.getByLabel('¿Qué necesitas proteger?', { exact: true }).selectOption('organizacion');
    await page.getByLabel('¿Por qué deben conservarse?', { exact: true }).fill('Auditoría general QA');
    await page.getByRole('button', { name: 'Proteger datos', exact: true }).click();
    await page.getByText('Toda la organización está protegida contra eliminación', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'La vista móvil no debe desbordar horizontalmente.');
    assert.deepEqual(errores, []);
    console.log('PASS UI: liberación auditada con motivo. Sin errores de navegador ni imágenes.');
  } finally {
    await browser.close();
    if (fs.existsSync(temporal)) fs.unlinkSync(temporal);
    if (fs.existsSync(directorio)) fs.rmdirSync(directorio);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
