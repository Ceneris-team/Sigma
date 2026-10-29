/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require(require.resolve('playwright', {
  paths: [__dirname, ...(process.env.PATH ?? '').split(path.delimiter).map((p) => path.resolve(p, '..', '..'))],
}));
const workspace = path.resolve(__dirname, '../..');
const evidencias = path.join(workspace, 'artifacts');
const temporal = path.join(workspace, 'frontend/app/hu05-test/page.tsx');
assert.ok(temporal.startsWith(path.join(workspace, 'frontend/app') + path.sep));
assert.equal(fs.existsSync(temporal), false, 'La página temporal ya existe; no se sobrescribe.');
const bytes = Buffer.from('\ufeffTime,SO2 (ppm)\r\n28/10/2026 06:00:00,1\r\n', 'utf8');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const importar = (id, nombreArchivo, originalDisponible) => ({ id, nombreArchivo, origen: 'crowcon', tipoExport: 'crowcon',
  filasTotal: 1, filasImportadas: 1, filasDuplicadas: 0, filasOmitidas: 0, desde: '2026-10-28T06:00:00',
  hasta: '2026-10-28T06:00:00', createdAt: '2026-10-28T14:00:00Z', originalDisponible,
  originalSha256: originalDisponible ? sha256 : null, originalTamanoBytes: originalDisponible ? bytes.length : null });
const originales = [
  importar('11111111-1111-4111-8111-111111111111', 'Medición mañana.csv', true),
  importar('22222222-2222-4222-8222-222222222222', 'antiguo.csv', false),
  importar('33333333-3333-4333-8333-333333333333', 'segunda-medición.csv', true),
];
const pagina = `"use client";
import { useState } from "react";
import { ListaImportaciones } from "../(espacios)/espacios/[codigo]/(app)/analisis-datos/ListaImportaciones";
import { HistorialImportaciones } from "../(espacios)/espacios/[codigo]/(app)/analisis-datos/HistorialImportaciones";
import { ConfirmarEliminacion } from "../(espacios)/espacios/[codigo]/(app)/analisis-datos/ConfirmarEliminacion";
import { eliminarImportacion, limpiarImportaciones, type Importacion } from "@/modules/monitoreo/analisis-datos.api";
export default function PruebaHu05() {
  const [importaciones, setImportaciones] = useState<Importacion[]>(${JSON.stringify(originales)});
  const [objetivo, setObjetivo] = useState<{ id: string; nombre: string } | { todas: true } | null>(null);
  const [eliminando, setEliminando] = useState(false);
  async function eliminar(id: string) {
    await eliminarImportacion(id);
    setImportaciones((prev) => prev.filter((i) => i.id !== id));
  }
  async function limpiar() {
    await limpiarImportaciones(); setImportaciones([]);
  }
  async function confirmar() {
    if (!objetivo || eliminando) return;
    setEliminando(true);
    try { if ("id" in objetivo) await eliminar(objetivo.id); else await limpiar(); setObjetivo(null); }
    finally { setEliminando(false); }
  }
  return <main className="mx-auto max-w-5xl space-y-4 p-8">
    <h1 className="text-xl">Análisis de datos · HU-05</h1>
    <ListaImportaciones importaciones={importaciones} importando={eliminando} mensaje={null} cobertura={null}
      onElegir={() => {}} onLimpiar={(id, nombre) => setObjetivo({ id, nombre })} onLimpiarTodo={() => setObjetivo({ todas: true })} />
    <HistorialImportaciones revision={importaciones.map((i) => i.id).join("|")} />
    {objetivo && <ConfirmarEliminacion nombreArchivo={"id" in objetivo ? objetivo.nombre : undefined}
      cantidad={"id" in objetivo ? 1 : importaciones.length} eliminando={eliminando} error={null}
      onCerrar={() => { if (!eliminando) setObjetivo(null); }} onConfirmar={() => void confirmar()} />}
  </main>;
}`;

(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.HU05_BROWSER ? { channel: process.env.HU05_BROWSER } : {}) });
  let creada = false;
  try {
    fs.mkdirSync(path.dirname(temporal), { recursive: true });
    fs.mkdirSync(evidencias, { recursive: true });
    fs.writeFileSync(temporal, pagina, 'utf8'); creada = true;
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{ name: 'sigma_token', value: 'hu05-ui-test', url: 'http://localhost:3000', httpOnly: true }]);
    const page = await context.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));
    let activos = [...originales];
    const historial = [];
    let eliminaciones = 0;
    let descargarConError = false;
    function auditar(i) {
      historial.unshift({ id: i.id, importacionId: i.id, nombreArchivo: i.nombreArchivo,
        usuarioId: '44444444-4444-4444-8444-444444444444', usuario: 'Líder HU05', fecha: '2026-10-28T15:00:00Z',
        originalDisponible: i.originalDisponible, originalSha256: i.originalSha256, originalTamanoBytes: i.originalTamanoBytes });
    }
    await page.route('**/monitoreo/analisis-datos/importaciones**', async (route) => {
      const req = route.request(); const pathname = new URL(req.url()).pathname;
      if (pathname.endsWith('/historial')) return route.fulfill({ json: historial });
      if (pathname.endsWith('/original')) {
        if (descargarConError) return route.fulfill({ status: 409, json: { message: 'No se pudo verificar la integridad del archivo original.' } });
        const id = pathname.split('/').at(-2); const original = originales.find((i) => i.id === id);
        return route.fulfill({ body: bytes, headers: { 'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="medicion.csv"; filename*=UTF-8''${encodeURIComponent(original.nombreArchivo)}` } });
      }
      if (req.method() === 'DELETE') {
        eliminaciones++;
        if (pathname.endsWith('/importaciones')) {
          activos.forEach(auditar); activos = [];
          return route.fulfill({ json: { eliminadas: historial.length } });
        }
        const id = pathname.split('/').at(-1); const i = activos.find((a) => a.id === id);
        auditar(i); activos = activos.filter((a) => a.id !== id);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ status: 404 });
    });
    await page.goto('http://localhost:3000/hu05-test');
    const descargar = page.getByRole('button', { name: 'Descargar original de Medición mañana.csv', exact: true });
    const evento = page.waitForEvent('download');
    await descargar.click();
    const descarga = await evento;
    assert.equal(descarga.suggestedFilename(), 'Medición mañana.csv');
    assert.equal(createHash('sha256').update(fs.readFileSync(await descarga.path())).digest('hex'), sha256);
    console.log('PASS Descargar original: bytes y nombre con tildes idénticos');
    assert.equal(await page.getByRole('button', { name: 'Descargar original de antiguo.csv', exact: true }).isDisabled(), true);
    await page.screenshot({ path: path.join(evidencias, 'hu05-descargar-original.png'), fullPage: true });
    console.log('PASS Importación histórica: indica que el original no está disponible');

    const fila = page.getByRole('listitem').filter({ hasText: 'Medición mañana.csv' });
    await fila.getByRole('button', { name: 'Quitar', exact: true }).click();
    const modal = page.getByRole('alertdialog');
    await modal.waitFor();
    assert.match(await modal.textContent(), /Medición mañana.csv/);
    const claro = await modal.evaluate((el) => ({ fondo: getComputedStyle(el).backgroundColor, texto: getComputedStyle(el).color }));
    assert.match(claro.fondo, /^rgb\(/, 'El fondo claro debe ser opaco');
    assert.notEqual(claro.fondo, claro.texto);
    await page.screenshot({ path: path.join(evidencias, 'hu05-confirmar-eliminacion.png'), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    const oscuro = await modal.evaluate((el) => ({ fondo: getComputedStyle(el).backgroundColor, texto: getComputedStyle(el).color }));
    assert.match(oscuro.fondo, /^rgb\(/, 'El fondo oscuro debe ser opaco');
    assert.notEqual(oscuro.fondo, oscuro.texto);
    assert.notEqual(oscuro.fondo, claro.fondo);
    await page.screenshot({ path: path.join(evidencias, 'hu05-confirmar-eliminacion-oscuro.png'), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    console.log('PASS Alertas: fondos opacos y texto visible en modo claro y oscuro');
    await modal.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await modal.waitFor({ state: 'detached' });
    assert.equal(eliminaciones, 0);
    console.log('PASS Cancelar eliminación: no envía DELETE');
    await fila.getByRole('button', { name: 'Quitar', exact: true }).click();
    await modal.getByRole('button', { name: 'Sí, quitar importación', exact: true }).click();
    await fila.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Historial de eliminaciones', exact: true }).click();
    const registro = page.getByRole('row').filter({ hasText: 'Medición mañana.csv' });
    await registro.waitFor();
    assert.match(await registro.textContent(), /Líder HU05/);
    assert.match(await registro.textContent(), /28\/10\/26/);
    assert.match(await registro.textContent(), /10:00:00/);
    const conservado = page.waitForEvent('download');
    await registro.getByRole('button', { name: 'Descargar original de Medición mañana.csv', exact: true }).click();
    assert.equal(fs.readFileSync(await (await conservado).path()).equals(bytes), true);
    await page.screenshot({ path: path.join(evidencias, 'hu05-historial-eliminacion.png'), fullPage: true });
    console.log('PASS Historial: usuario, fecha en Lima y descarga del original después de eliminar');

    await page.getByRole('button', { name: 'Limpiar todo', exact: true }).click();
    await modal.getByRole('button', { name: 'Sí, limpiar todo', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 3);
    assert.equal(activos.length, 0);
    assert.equal(historial.length, 3);
    console.log('PASS Limpiar todo: el historial conserva una entrada por importación');
    descargarConError = true;
    await page.getByRole('row').filter({ hasText: 'Medición mañana.csv' }).getByRole('button', { name: 'Descargar original de Medición mañana.csv', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'No se pudo verificar la integridad' }).waitFor();
    console.log('PASS Error de integridad: mensaje visible y sin descarga del archivo alterado');
    assert.deepEqual(errores, []);
    console.log('PASS Interfaz sin errores JavaScript');
  } finally {
    await browser.close();
    if (creada && fs.existsSync(temporal)) fs.unlinkSync(temporal);
    if (creada) fs.rmdirSync(path.dirname(temporal));
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
