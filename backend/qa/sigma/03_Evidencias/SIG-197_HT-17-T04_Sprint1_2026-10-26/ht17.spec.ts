import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { readFileSync } from 'node:fs';

// SIG-197 · HT-17-T04: las descargas de /uploads exigen sesión, permiso y entidad del mismo programa.
// SIGMA local: API :3001, web :3002 (rewrite /api → API). Cuentas: seed-minsur-access-local.mjs + datos.sql.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const FIRMA = 'uploads/firmas/qa-sig197-firma-mario.png'; // de Mario (MINSUR)
const HUERFANO = 'uploads/firmas/qa-sig197-huerfano.png'; // en disco, sin entidad
const BYTES = readFileSync('C:/Proyectos/Sigma/backend/' + FIRMA);
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];

const CUENTAS = {
  mario: 'minsur.admin@local.test', // administrador · MINSUR · dueño de la firma
  elena: 'minsur.higienista@local.test', // supervisor · MINSUR · campo:fichas_ver
  sofia: 'minsur.soporte@local.test', // soporte técnico · MINSUR · sin campo:fichas_ver
  pablo: 'sm.admin@local.test', // administrador · otro programa (SM)
};

async function sesion(email: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: API });
  const r = await ctx.post('auth/login', { data: { email, password: CLAVE } });
  expect(r.status(), `login de ${email}`).toBeLessThan(300);
  return ctx;
}

test.describe('Sin sesión (CA 1 y CA 4)', () => {
  test('GET /uploads/... sin token responde 401 y no entrega el archivo', async () => {
    const ctx = await request.newContext({ baseURL: API });
    const r = await ctx.get(FIRMA);
    expect(r.status()).toBe(401);
    expect(Buffer.compare(await r.body(), BYTES)).not.toBe(0);
    await ctx.dispose();
  });

  test('por el frontend (/api/uploads/...) sin token también responde 401', async () => {
    const ctx = await request.newContext({ baseURL: WEB });
    const r = await ctx.get(`api/${FIRMA}`);
    expect(r.status()).toBe(401);
    await ctx.dispose();
  });

  test('con un token inválido responde 401', async () => {
    const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { Cookie: 'access_token=token-falso; token=token-falso', Authorization: 'Bearer token-falso' } });
    const r = await ctx.get(FIRMA);
    expect(r.status()).toBe(401);
    await ctx.dispose();
  });
});

test.describe('Con sesión: permiso y programa (CA 2)', () => {
  test('Mario (administrador, MINSUR) descarga la firma: 200, mismos bytes, sin caché compartida', async () => {
    const ctx = await sesion(CUENTAS.mario);
    const r = await ctx.get(FIRMA);
    expect(r.status()).toBe(200);
    expect(Buffer.compare(await r.body(), BYTES)).toBe(0);
    test.info().annotations.push({ type: 'cabeceras', description: `content-type: ${r.headers()['content-type']} · cache-control: ${r.headers()['cache-control']}` });
    expect(r.headers()['cache-control'] ?? '').toMatch(/private|no-store/);
    await ctx.dispose();
  });

  test('Elena (supervisor, MINSUR, puede ver fichas) también la descarga: 200', async () => {
    const ctx = await sesion(CUENTAS.elena);
    expect((await ctx.get(FIRMA)).status()).toBe(200);
    await ctx.dispose();
  });

  test('Sofía (soporte técnico, MINSUR, sin permiso de fichas) recibe 404 aunque conozca la URL', async () => {
    const ctx = await sesion(CUENTAS.sofia);
    expect((await ctx.get(FIRMA)).status()).toBe(404);
    await ctx.dispose();
  });

  test('Pablo (administrador de otro programa) recibe 404', async () => {
    const ctx = await sesion(CUENTAS.pablo);
    expect((await ctx.get(FIRMA)).status()).toBe(404);
    await ctx.dispose();
  });

  test('un archivo que está en disco pero no pertenece a ninguna entidad responde 404', async () => {
    const ctx = await sesion(CUENTAS.mario);
    expect((await ctx.get(HUERFANO)).status()).toBe(404);
    await ctx.dispose();
  });

  test('una ruta que intenta salir de uploads no entrega nada', async () => {
    const ctx = await sesion(CUENTAS.mario);
    const r = await ctx.get('uploads/%2e%2e/package.json');
    expect([400, 404]).toContain(r.status());
    expect((await r.text()).includes('"dependencies"')).toBe(false);
    await ctx.dispose();
  });
});

test.describe('En el navegador (CA 4)', () => {
  test('abrir la URL de la firma sin sesión no muestra la imagen (401)', async ({ page }) => {
    const r = await page.goto(`${WEB}/api/${FIRMA}`);
    expect(r?.status()).toBe(401);
    await test.info().attach('sin-sesion', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('con sesión de Mario la misma URL sí muestra la firma (200)', async ({ page }) => {
    await page.goto(`${WEB}/login`);
    await page.locator('input[type="email"]').fill(CUENTAS.mario);
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
    const r = await page.goto(`${WEB}/api/${FIRMA}`);
    expect(r?.status()).toBe(200);
    expect(r?.headers()['content-type']).toContain('image/png');
    await test.info().attach('con-sesion', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
