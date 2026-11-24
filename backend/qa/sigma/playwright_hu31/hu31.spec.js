// SIG-437 · HU-31: firma y verificación de integridad por HTTP real y pantalla.
// Los datos salen de sembrar.cjs; la clave de prueba, de QA_HU31_CLAVE.
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { PDFDocument, PDFName, PDFArray, PDFDict, PDFString } = require(path.resolve('..', '..', '..', 'node_modules', 'pdf-lib'));

const CLAVE = process.env.QA_HU31_CLAVE;
// `nest start` no reinicia, pero las salidas van fuera de backend/ por orden: se copian al final.
const SALIDA = process.env.QA_HU31_SALIDA;
const CADENAS = '/espacios/QA31A/campo/cadenas-custodia';
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
mkdirSync(SALIDA, { recursive: true });

async function entrar(page, email, destino) {
  await page.goto(`/login?next=${encodeURIComponent(destino)}`);
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120_000 });
  if (destino !== '/') await page.goto(destino);
}

async function enlaceDelPdf(buffer) {
  const doc = await PDFDocument.load(buffer);
  const annots = doc.getPage(doc.getPageCount() - 1).node.lookup(PDFName.of('Annots'), PDFArray);
  const accion = annots.lookup(0, PDFDict).lookup(PDFName.of('A'), PDFDict);
  return accion.lookup(PDFName.of('URI'), PDFString).decodeText();
}

const estado = {};

test.describe.configure({ mode: 'serial' });

test.describe('CP-HU31-19 · seguridad de la firma por HTTP real', () => {
  test('sin sesión firmar responde 401', async ({ request }) => {
    const r = await request.post('/api/cadenas-custodia/00000000-0000-4000-8000-000000000000/firmar');
    expect(r.status()).toBe(401);
  });

  test('un rol sin campo.fichas_revisar recibe 403 y la cadena queda emitida', async ({ page, browser }) => {
    const H = { headers: { 'X-Programa': 'QA31A' } };
    // El supervisor localiza la cadena; el monitorista intenta firmarla.
    const ctx = await browser.newContext();
    const sup = await ctx.newPage();
    await entrar(sup, 'supervisor@qa31.test', '/');
    const proyectos = await (await sup.request.get('/api/monitoreo/proyectos', H)).json();
    const listar = async () => (await (await sup.request.get(`/api/cadenas-custodia/proyecto/${proyectos[0].id}`, H)).json());
    const api = (await listar()).find((c) => c.codigo === 'QA31-CC-API');
    await entrar(page, 'monitor@qa31.test', '/');
    const r = await page.request.post(`/api/cadenas-custodia/${api.id}/firmar`, H);
    expect(r.status()).toBe(403);
    expect((await listar()).find((c) => c.codigo === 'QA31-CC-API').estado).toBe('emitida');
    await ctx.close();
  });
});

test.describe('CP-HU31-20 · CA-01 y CA-02: el supervisor firma y descarga el PDF con el enlace', () => {
  test('firmar desde la pantalla deja la cadena firmada y verificable', async ({ page }) => {
    await entrar(page, 'supervisor@qa31.test', CADENAS);
    await expect(page.getByRole('main').getByRole('heading', { name: 'Cadenas de custodia' })).toBeVisible();
    await page.getByLabel('Proyecto').selectOption({ label: 'Proyecto QA 31' });
    const fila = page.getByRole('row', { name: /QA31-CC-UI/ });
    await expect(fila.getByRole('button', { name: 'Firmar PDF' })).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-HU31-20a_antes-de-firmar.png`, fullPage: true });
    await fila.getByRole('button', { name: 'Firmar PDF' }).click();
    await expect(fila.getByRole('button', { name: 'Descargar PDF firmado' })).toBeVisible({ timeout: 20_000 });
    await expect(fila.getByRole('button', { name: 'Firmar PDF' })).toHaveCount(0);
    await expect(fila.getByText('Firmada')).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-HU31-20b_firmada.png`, fullPage: true });
  });

  test('el PDF descargado trae el enlace y su SHA-256 es el que verifica la página pública', async ({ page }) => {
    await entrar(page, 'supervisor@qa31.test', CADENAS);
    await page.getByLabel('Proyecto').selectOption({ label: 'Proyecto QA 31' });
    const fila = page.getByRole('row', { name: /QA31-CC-UI/ });
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      fila.getByRole('button', { name: 'Descargar PDF firmado' }).click(),
    ]);
    const ruta = `${SALIDA}/QA31-CC-UI_firmado.pdf`;
    await descarga.saveAs(ruta);
    const buffer = readFileSync(ruta);
    expect((await PDFDocument.load(buffer)).getPageCount()).toBe(2);
    estado.enlace = await enlaceDelPdf(buffer);
    estado.hash = sha256(buffer);
    expect(estado.enlace).toMatch(/^http:\/\/localhost:3012\/verificar-documento\/[A-Za-z0-9_-]{43}$/);
    // Una copia alterada (un byte de más) para el caso «no coincide».
    writeFileSync(`${SALIDA}/QA31-CC-UI_alterado.pdf`, Buffer.concat([buffer, Buffer.from('\n%alterado')]));
  });
});

test.describe('CP-HU31-21 · CA-03: la página pública indica si el documento es íntegro', () => {
  test('sin sesión, el PDF firmado da «Documento íntegro» y no redirige al login', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(estado.enlace);
    expect(new URL(page.url()).pathname).toBe(new URL(estado.enlace).pathname);
    await expect(page.getByRole('heading', { name: 'Verificar integridad del PDF' })).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-HU31-21a_pagina-publica.png`, fullPage: true });
    await page.getByLabel('Documento PDF').setInputFiles(`${SALIDA}/QA31-CC-UI_firmado.pdf`);
    await page.getByRole('button', { name: 'Verificar PDF' }).click();
    await expect(page.getByRole('status').getByText('Documento íntegro')).toBeVisible();
    await expect(page.getByText(/Firma registrada el/)).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-HU31-21b_integro.png`, fullPage: true });
    await ctx.close();
  });

  test('un PDF alterado da «El archivo no coincide»', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(estado.enlace);
    await page.getByLabel('Documento PDF').setInputFiles(`${SALIDA}/QA31-CC-UI_alterado.pdf`);
    await page.getByRole('button', { name: 'Verificar PDF' }).click();
    await expect(page.getByRole('status').getByText('El archivo no coincide')).toBeVisible();
    await expect(page.getByText(/Firma registrada el/)).toHaveCount(0);
    await page.screenshot({ path: `${SALIDA}/EV-CP-HU31-21c_no-coincide.png`, fullPage: true });
    await ctx.close();
  });

  test('el botón queda deshabilitado sin archivo y un código inexistente muestra el error', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(estado.enlace);
    await expect(page.getByRole('button', { name: 'Verificar PDF' })).toBeDisabled();
    await page.goto(`/verificar-documento/${'A'.repeat(43)}`);
    await page.getByLabel('Documento PDF').setInputFiles(`${SALIDA}/QA31-CC-UI_firmado.pdf`);
    await page.getByRole('button', { name: 'Verificar PDF' }).click();
    await expect(page.getByText('Este código de verificación no está disponible')).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-HU31-21d_codigo-inexistente.png`, fullPage: true });
    await ctx.close();
  });

  test('un código mal formado no abre la página pública (exige sesión)', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/verificar-documento/corto');
    await page.waitForURL(/\/login/);
    await ctx.close();
  });

  test('la API pública verifica sin sesión y el PDF firmado no se puede firmar otra vez', async ({ request, page }) => {
    const token = estado.enlace.split('/').pop();
    const ok = await request.post(`/api/verificar-documento/${token}`, { data: { sha256: estado.hash } });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).integro).toBe(true);
    expect((await request.post(`/api/verificar-documento/${token}`, { data: { sha256: 'x' } })).status()).toBe(400);
    await entrar(page, 'supervisor@qa31.test', '/');
    const idUi = await (async () => {
      const ps = await (await page.request.get('/api/monitoreo/proyectos', { headers: { 'X-Programa': 'QA31A' } })).json();
      const cs = await (await page.request.get(`/api/cadenas-custodia/proyecto/${ps[0].id}`, { headers: { 'X-Programa': 'QA31A' } })).json();
      return cs.find((c) => c.codigo === 'QA31-CC-UI').id;
    })();
    expect((await page.request.post(`/api/cadenas-custodia/${idUi}/firmar`, { headers: { 'X-Programa': 'QA31A' } })).status()).toBe(400);
  });
});
