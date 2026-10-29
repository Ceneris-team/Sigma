/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', {
  paths: [__dirname, ...(process.env.PATH ?? '').split(path.delimiter).map((p) => path.resolve(p, '..', '..'))],
}));
const ExcelJS = require('../../backend/node_modules/exceljs');
const workspace = path.resolve(__dirname, '../..');
const evidencias = path.join(workspace, 'artifacts');
const temporal = path.join(workspace, 'frontend/app/hu03-test/page.tsx');
assert.ok(temporal.startsWith(path.join(workspace, 'frontend/app') + path.sep));
assert.equal(fs.existsSync(temporal), false, 'La ruta temporal de prueba ya existe; no se sobrescribe.');
const pagina = `"use client";
import { useState } from "react";
import { ModalSubirArchivos } from "../(espacios)/espacios/[codigo]/(app)/analisis-datos/ModalSubirArchivos";
import type { OrigenLecturas } from "@/modules/monitoreo/analisis-datos.api";
export default function PruebaHu03() {
  const [origen, setOrigen] = useState<OrigenLecturas | null>(null);
  const [resultado, setResultado] = useState("");
  return <main>
    <button onClick={() => setOrigen("crowcon")}>Abrir Crowcon</button>
    <button onClick={() => setOrigen("blackline")}>Abrir Blackline</button>
    <pre data-testid="resultado">{resultado}</pre>
    {origen && <ModalSubirArchivos importando={false} origenInicial={origen} onCerrar={() => setOrigen(null)}
      onImportar={(archivos, confirmarCadencia, detectores) => {
        setResultado(JSON.stringify({ archivos: archivos.map((f) => f.name), confirmarCadencia, detectores }));
        setOrigen(null);
      }} />}
  </main>;
}`;

(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.HU03_BROWSER ? { channel: process.env.HU03_BROWSER } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'sigma_token', value: 'hu03-ui-test', url: 'http://localhost:3000', httpOnly: true }]);
  const page = await context.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  let revision = {};
  let demora = 0;
  let eleccionesCadencia = '';
  const catalogo = [{ id: '11111111-1111-4111-8111-111111111111', numeroSerie: 'CW-001', marca: 'Crowcon', nombreModelo: 'Gas-Pro', activo: true }];
  await page.route('**/monitoreo/analisis-datos/**', async (route) => {
    if (route.request().url().endsWith('revisar-detectores')) return route.fulfill({ json: revision });
    eleccionesCadencia = route.request().postDataBuffer().toString('utf8');
    if (demora) await new Promise((resolve) => setTimeout(resolve, demora));
    await route.fulfill({ json: { requiereConfirmacion: false, advertencias: [] } });
  });
  const csv = { name: 'turno.csv', mimeType: 'text/csv', buffer: Buffer.from('Time,SO2 (ppm)\n23/10/2026 06:00:00,1') };
  async function abrir(marca) {
    await page.goto('http://localhost:3000/hu03-test');
    await page.getByRole('button', { name: `Abrir ${marca}` }).click();
  }
  async function resultado() {
    await page.waitForFunction(() => document.querySelector('[data-testid=resultado]')?.textContent);
    return JSON.parse(await page.getByTestId('resultado').textContent());
  }
  const pendientesCrowcon = [{ clave: 'archivo:0', origen: 'crowcon', numeroSerie: null, archivos: ['turno.csv'] }];
  try {
    fs.mkdirSync(path.dirname(temporal), { recursive: true });
    fs.mkdirSync(evidencias, { recursive: true });
    fs.writeFileSync(temporal, pagina, 'utf8');
    revision = { catalogo, pendientes: pendientesCrowcon };
    await abrir('Crowcon');
    await page.locator('input[type=file]').setInputFiles(csv);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await page.getByRole('heading', { name: 'Identifica los detectores' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Enviar', exact: true }).isDisabled(), true);
    await page.getByRole('combobox').selectOption(catalogo[0].id);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    assert.deepEqual((await resultado()).detectores, [{ clave: 'archivo:0', equipoId: catalogo[0].id }]);
    assert.match(eleccionesCadencia, /CW-|11111111/);
    console.log('PASS Crowcon: selección de catálogo y envío multipart');

    revision = { catalogo: [], pendientes: pendientesCrowcon };
    await abrir('Crowcon');
    await page.locator('input[type=file]').setInputFiles(csv);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await page.getByRole('combobox').selectOption('nuevo');
    assert.equal(await page.getByRole('button', { name: 'Enviar', exact: true }).isDisabled(), true);
    await page.getByRole('textbox', { name: 'Número de serie del detector Crowcon' }).fill('CW-NUEVO');
    await page.screenshot({ path: path.join(evidencias, 'hu03-identificar-crowcon.png'), fullPage: true });
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    assert.deepEqual((await resultado()).detectores, [{ clave: 'archivo:0', registrar: true, numeroSerie: 'CW-NUEVO' }]);
    console.log('PASS Crowcon: registro de serie nueva');

    const archivos = [];
    for (const [name, encabezado] of [
      ['STEL.xlsx', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'STEL Reading', 'Sensor Units']],
      ['DeviceLog.xlsx', ['Date/Time', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit']],
      ['DATA.xlsx', ['User_DateTime', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit']],
    ]) {
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Export'); ws.addRow(encabezado);
      ws.addRow(encabezado.map((c) => c.includes('Time') || c.includes('Date') ? '2026-10-23 06:00:00' : c.includes('ID') ? 'BL-UI' : 1));
      archivos.push({ name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await wb.xlsx.writeBuffer()) });
    }
    revision = { catalogo: [], pendientes: [{ clave: 'blackline:BL-UI', origen: 'blackline', numeroSerie: 'BL-UI', archivos: archivos.map((a) => a.name) }] };
    await abrir('Blackline');
    await page.locator('input[type=file]').setInputFiles(archivos);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await page.getByRole('checkbox').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Enviar', exact: true }).isDisabled(), true);
    await page.getByRole('checkbox').check();
    await page.screenshot({ path: path.join(evidencias, 'hu03-registrar-blackline.png'), fullPage: true });
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    assert.deepEqual((await resultado()).detectores, [{ clave: 'blackline:BL-UI', registrar: true }]);
    console.log('PASS Blackline: registro confirmado una vez para tres exports');

    revision = { catalogo: [], pendientes: [] };
    await abrir('Blackline');
    await page.locator('input[type=file]').setInputFiles(archivos);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    assert.deepEqual((await resultado()).detectores, []);
    console.log('PASS Blackline: identificación automática sin formulario adicional');

    demora = 1500;
    await abrir('Blackline');
    await page.locator('input[type=file]').setInputFiles(archivos);
    const solicitud = page.waitForRequest((r) => r.url().endsWith('importar-lote'));
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await solicitud;
    // Escape permite cerrar durante una revisión que todavía no escribe datos.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1800);
    assert.equal(await page.getByTestId('resultado').textContent(), '');
    console.log('PASS Cancelar: cerrar durante la revisión no inicia una importación');
    assert.deepEqual(errores, []);
    console.log('PASS Interfaz sin errores de ejecución');
  } finally {
    await browser.close();
    // Se elimina exclusivamente el archivo temporal de la prueba, dentro del workspace.
    if (fs.existsSync(temporal)) fs.unlinkSync(temporal);
    fs.rmdirSync(path.dirname(temporal));
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
