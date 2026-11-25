// SIG-657 · HU-40: notificaciones de la organización por la interfaz real, el API real y SMTP local.
// Datos: sembrar.cjs (QA40A con Ana Admin, Mario Monitor y Rita Rebote; QA40B con Bruno Admin).
// Entorno: buzon-smtp.mjs (rechaza rebota@qa40.test con 550) y arrancar-backend.mjs (sin FCM).
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const postgres = require(path.resolve('..', '..', '..', 'node_modules', 'postgres'));

const CLAVE = process.env.QA_HU40_CLAVE;
const SALIDA = process.env.QA_HU40_SALIDA;
const BUZON = path.join(SALIDA, 'buzon');
const secretos = JSON.parse(readFileSync(path.join(SALIDA, '.secretos.json'), 'utf8'));
const sql = postgres(process.env.QA_HU40_DB, { max: 1, onnotice() {} });
const API = '/api/notificaciones-organizacion';
const ADMIN = '/espacios/QA40A/admin/notificaciones';
const PREFS = '/espacios/QA40A/preferencias-notificaciones';
const captura = (page, nombre) => page.screenshot({ path: `${SALIDA}/capturas/${nombre}.png`, fullPage: true });
mkdirSync(`${SALIDA}/capturas`, { recursive: true });

async function entrar(page, email, destino) {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120_000 });
  if (destino) await page.goto(destino);
}

async function tenant(codigo) {
  const [p] = await sql`SELECT coalesce(tenant_id, id) t FROM programas WHERE codigo = ${codigo}`;
  return p.t;
}

async function envios(codigo) {
  return sql`SELECT e.canal, e.estado, e.detalle, e.titulo, e.mensaje, e.id, u.email
    FROM notificacion_envios e JOIN usuarios u ON u.id = e.usuario_id
    WHERE e.tenant_id = ${await tenant(codigo)} ORDER BY u.email, e.canal`;
}

// El despacho lo dispara el cron de cada minuto (HT-34, en línea sin Redis).
async function esperarDespacho(codigo, total) {
  for (let i = 0; i < 60; i++) {
    const filas = await envios(codigo);
    if (filas.length >= total && filas.every((f) => !['pendiente', 'en_proceso'].includes(f.estado))) return filas;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('El despacho no terminó en 3 minutos.');
}

test.describe.configure({ mode: 'serial' });
test.afterAll(() => sql.end());

test.describe('CP-198 · CA-1: el administrador configura destinatarios, canales y plantillas de su organización', () => {
  test('guarda la alerta EMO con correo y push, tres destinatarios y plantillas propias por canal', async ({ page }) => {
    await entrar(page, 'admin@qa40.test', ADMIN);
    await expect(page.getByRole('heading', { name: 'Alertas de la organización' })).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Vencimiento de EMO' }).click();
    const form = page.locator('form');
    for (const canal of ['Correo', 'Push']) {
      const c = form.getByRole('checkbox', { name: canal, exact: true });
      if (!(await c.isChecked())) await c.check();
    }
    for (const m of ['Ana Admin QA40', 'Mario Monitor QA40', 'Rita Rebote QA40']) await form.getByRole('checkbox', { name: m }).check();
    const correo = form.getByRole('group', { name: 'Plantilla de correo' });
    await correo.getByLabel('Título').fill('EMO QA40 · {{organizacion}}');
    await correo.getByLabel('Mensaje').fill('Tu EMO vence el {{fecha}}. Agenda tu cita.');
    const push = form.getByRole('group', { name: 'Plantilla de push' });
    await push.getByLabel('Título').fill('EMO por vencer');
    await push.getByLabel('Mensaje').fill('Vence el {{fecha}}.');
    await page.getByRole('button', { name: 'Guardar alerta' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Configuración guardada.' })).toBeVisible();
    await captura(page, 'EV-HU40-CP198_configuracion-guardada');

    await page.reload();
    await page.getByRole('button', { name: 'Vencimiento de EMO' }).click();
    await expect(form.getByRole('checkbox', { name: 'Correo', exact: true })).toBeChecked();
    await expect(form.getByRole('checkbox', { name: 'Rita Rebote QA40' })).toBeChecked();
    await expect(correo.getByLabel('Título')).toHaveValue('EMO QA40 · {{organizacion}}');
    await expect(push.getByLabel('Título')).toHaveValue('EMO por vencer');
  });

  test('la plantilla es por tenant: la organización QA40B conserva la regla inicial de EMO', async ({ page }) => {
    await entrar(page, 'admin-b@qa40.test');
    const r = await page.request.get(`${API}/QA40B/configuracion`, { headers: { 'X-Programa': 'QA40B' } });
    expect(r.status()).toBe(200);
    const b = await r.json();
    expect(b.reglas.emo.canales).toEqual([]);
    expect(b.reglas.emo.plantillas.correo.titulo).toBe('Vencimiento de EMO');
    expect(b.miembros.map((m) => m.nombre)).toEqual(['Bruno Admin QA40B']);
  });
});

test.describe('CP-199 · CA-1: solo el administrador de la organización configura y ve el historial', () => {
  test('sin sesión 401; monitorista 403; administrador de otra organización 403', async ({ page, browser }) => {
    expect((await page.request.get(`${API}/QA40A/configuracion`)).status()).toBe(401);
    await entrar(page, 'monitor@qa40.test');
    const H = { headers: { 'X-Programa': 'QA40A' } };
    expect((await page.request.get(`${API}/QA40A/configuracion`, H)).status()).toBe(403);
    expect((await page.request.get(`${API}/QA40A/historial`, H)).status()).toBe(403);
    const ctx = await browser.newContext();
    const b = await ctx.newPage();
    await entrar(b, 'admin-b@qa40.test');
    const HB = { headers: { 'X-Programa': 'QA40B' } };
    expect((await b.request.get(`${API}/QA40A/configuracion`, HB)).status()).toBe(403);
    expect((await b.request.put(`${API}/QA40A/configuracion/emo`, { ...HB, data: { canales: [] } })).status()).toBeGreaterThanOrEqual(400);
    await ctx.close();
  });
});

test.describe('CP-200 · CA-2: cada usuario guarda sus propias preferencias', () => {
  test('Mario desactiva el correo de EMO desde Mis notificaciones y la preferencia persiste', async ({ page }) => {
    await entrar(page, 'monitor@qa40.test', PREFS);
    await expect(page.getByRole('heading', { name: 'Mis notificaciones' })).toBeVisible({ timeout: 60_000 });
    const emo = page.getByRole('group', { name: 'Vencimiento de EMO' });
    await expect(emo.getByRole('checkbox', { name: 'Correo' })).toBeChecked();
    // Casilla controlada: cambia cuando el API confirma, por eso click() y no uncheck().
    await emo.getByRole('checkbox', { name: 'Correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Preferencia guardada.' })).toBeVisible();
    await expect(emo.getByRole('checkbox', { name: 'Correo' })).not.toBeChecked();
    await page.reload();
    await expect(emo.getByRole('checkbox', { name: 'Correo' })).not.toBeChecked();
    await expect(emo.getByRole('checkbox', { name: 'Push' })).toBeChecked();
    await captura(page, 'EV-HU40-CP200_mis-notificaciones');
  });

  test('la preferencia de Mario no cambia la de Rita', async ({ page }) => {
    await entrar(page, 'rebota@qa40.test');
    const r = await (await page.request.get(`${API}/mis-preferencias`, { headers: { 'X-Programa': 'QA40A' } })).json();
    expect(r.emo).toEqual(['correo', 'push']);
  });
});

test.describe('CP-201 · CA-3: un evento EMO deja registrado cada envío con su resultado', () => {
  test('la integración EMO exige su clave y el despacho registra aceptado, omitido y rebote inmediato', async ({ page, request }) => {
    const cuerpo = { tenantId: await tenant('QA40A'), eventoId: randomUUID(), fecha: '2026-12-01' };
    expect((await request.post(`${API}/integracion/emo`, { data: cuerpo })).status()).toBe(401);
    const r = await request.post(`${API}/integracion/emo`, {
      data: cuerpo, headers: { Authorization: `Bearer ${secretos.NOTIFICACIONES_EMO_SECRET}` },
    });
    expect(r.status()).toBe(202);
    const [{ nombre: org }] = await sql`SELECT nombre FROM organizaciones WHERE id = ${cuerpo.tenantId}`;
    const filas = await esperarDespacho('QA40A', 6);
    const de = (email, canal) => filas.find((f) => f.email === email && f.canal === canal);
    expect(filas).toHaveLength(6);
    expect(de('admin@qa40.test', 'correo')).toMatchObject({ estado: 'aceptado', titulo: `EMO QA40 · ${org}` });
    expect(de('admin@qa40.test', 'correo').mensaje).toBe('Tu EMO vence el 2026-12-01. Agenda tu cita.');
    expect(de('monitor@qa40.test', 'correo')).toMatchObject({ estado: 'omitido', detalle: 'preferencia_del_usuario' });
    expect(de('rebota@qa40.test', 'correo')).toMatchObject({ estado: 'rebotado', detalle: 'smtp_destinatario_rechazado' });
    for (const email of ['admin@qa40.test', 'monitor@qa40.test', 'rebota@qa40.test'])
      expect(de(email, 'push')).toMatchObject({ estado: 'omitido', detalle: 'fcm_sin_configurar', titulo: 'EMO por vencer' });
    const correos = readdirSync(BUZON).map((f) => JSON.parse(readFileSync(path.join(BUZON, f), 'utf8')));
    const recibido = correos.find((c) => c.xSigma === de('admin@qa40.test', 'correo').id);
    expect(recibido).toMatchObject({ para: 'admin@qa40.test', asunto: `EMO QA40 · ${org}`, tls: true });
    expect(correos.filter((c) => /monitor@|rebota@/.test(c.para ?? ''))).toHaveLength(0);

    await entrar(page, 'admin@qa40.test', ADMIN);
    const tabla = page.getByRole('table');
    await expect(tabla.getByRole('row')).toHaveCount(7, { timeout: 60_000 });
    await expect(tabla.getByRole('row', { name: /Mario Monitor QA40 Correo Omitido/ })).toContainText('Canal desactivado por el usuario');
    await expect(tabla.getByRole('row', { name: /Rita Rebote QA40 Correo Rebotado/ })).toContainText('El servidor de correo rechazó al destinatario');
    await expect(tabla.getByRole('row', { name: /Ana Admin QA40 Correo Aceptado por el proveedor/ })).toBeVisible();
    await tabla.scrollIntoViewIfNeeded();
    await captura(page, 'EV-HU40-CP201_historial-envios');
  });
});

test.describe('CP-202 · CA-3: un rebote posterior queda registrado y el historial no cruza organizaciones', () => {
  test('el receptor de rebotes exige su propia clave y marca el envío como rebotado', async ({ page, request }) => {
    const [ana] = (await envios('QA40A')).filter((f) => f.email === 'admin@qa40.test' && f.canal === 'correo');
    const url = `${API}/integracion/rebote`;
    expect((await request.post(url, { data: { envioId: ana.id } })).status()).toBe(401);
    expect((await request.post(url, { data: { envioId: ana.id }, headers: { Authorization: `Bearer ${secretos.NOTIFICACIONES_EMO_SECRET}` } })).status()).toBe(401);
    expect((await request.post(url, { data: { envioId: ana.id }, headers: { Authorization: `Bearer ${secretos.NOTIFICACIONES_REBOTE_SECRET}` } })).status()).toBe(204);
    const [despues] = (await envios('QA40A')).filter((f) => f.id === ana.id);
    expect(despues).toMatchObject({ estado: 'rebotado', detalle: 'smtp_rebote_posterior' });

    await entrar(page, 'admin@qa40.test', ADMIN);
    await expect(page.getByRole('table').getByRole('row', { name: /Ana Admin QA40 Correo Rebotado/ }))
      .toContainText('El proveedor informó un rebote posterior', { timeout: 60_000 });
    await page.getByRole('table').scrollIntoViewIfNeeded();
    await captura(page, 'EV-HU40-CP202_rebote-posterior');
  });

  test('el administrador de QA40B ve su historial vacío y no el de QA40A', async ({ page }) => {
    await entrar(page, 'admin-b@qa40.test');
    const HB = { headers: { 'X-Programa': 'QA40B' } };
    const propio = await page.request.get(`${API}/QA40B/historial`, HB);
    expect(propio.status()).toBe(200);
    expect(await propio.json()).toEqual([]);
    expect((await page.request.get(`${API}/QA40A/historial`, HB)).status()).toBe(403);
  });
});
