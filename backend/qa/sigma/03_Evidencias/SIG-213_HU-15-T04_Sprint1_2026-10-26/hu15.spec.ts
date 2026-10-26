import { expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// SIG-213 · HU-15-T04: bloqueo temporal tras intentos fallidos y límite por IP, contra la API real de SIGMA local.
// Cada prueba usa su propia IP (X-Forwarded-For, como detrás de nginx) para no mezclarse con el límite por IP.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const PG = ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-At', '-F', '|'];
const sql = (q: string) =>
  execFileSync(PSQL, [...PG, '-c', q], { encoding: 'utf8', env: { ...process.env, PGCLIENTENCODING: 'UTF8' } }).trim();
const estado = (email: string) =>
  sql(`SELECT intentos_fallidos, round(extract(epoch FROM bloqueado_hasta - now()) / 60) FROM usuarios WHERE email = '${email}'`);

test.beforeAll(() => {
  sql(`UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE email LIKE 'qa.bloqueo.%@local.test'`);
});
test.afterAll(() => {
  sql(`UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE email LIKE 'qa.bloqueo.%@local.test'`);
});

async function api(ip: string) {
  return request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
}
const login = (ctx: Awaited<ReturnType<typeof api>>, email: string, password: string) =>
  ctx.post('auth/login', { data: { email, password }, failOnStatusCode: false });

test.describe.serial('Bloqueo de la cuenta (CA 1, CA 2, CA 3)', () => {
  test('CA 1: 4 fallos solo cuentan; el 5º bloquea 15 minutos y ni la contraseña correcta entra', async () => {
    const u = 'qa.bloqueo.a@local.test';
    const ctx = await api('203.0.113.21');
    const codigos: number[] = [];
    for (let i = 0; i < 4; i++) codigos.push((await login(ctx, u, 'Equivocada!1')).status());
    expect(codigos).toEqual([401, 401, 401, 401]);
    expect(estado(u)).toBe('4|');
    const quinto = await login(ctx, u, 'Equivocada!1');
    test.info().annotations.push({ type: '5º intento', description: `${quinto.status()} ${await quinto.text()}` });
    expect(quinto.status()).toBe(403);
    expect(estado(u)).toBe('5|15');
    const correcta = await login(ctx, u, CLAVE);
    test.info().annotations.push({ type: 'contraseña correcta durante el bloqueo', description: `${correcta.status()} ${await correcta.text()}` });
    expect(correcta.status()).toBe(403);
    await ctx.dispose();
  });

  test('CA 2: 4 fallos a la vez se cuentan los 4 (contador atómico)', async () => {
    const u = 'qa.bloqueo.b@local.test';
    const ctx = await api('203.0.113.22');
    const r = await Promise.all([1, 2, 3, 4].map(() => login(ctx, u, 'Equivocada!1')));
    expect(r.map((x) => x.status())).toEqual([401, 401, 401, 401]);
    expect(estado(u)).toBe('4|');
    await ctx.dispose();
  });

  test('CA 3: un login correcto deja el contador en 0 y quita el bloqueo', async () => {
    const u = 'qa.bloqueo.b@local.test'; // viene con 4 fallos de la prueba anterior
    const ctx = await api('203.0.113.23');
    expect((await login(ctx, u, CLAVE)).status()).toBeLessThan(300);
    expect(estado(u)).toBe('0|');
    expect((await login(ctx, u, 'Equivocada!1')).status()).toBe(401);
    expect(estado(u)).toBe('1|'); // la serie vuelve a empezar desde 1
    await ctx.dispose();
  });

  test('CA 3: vencido el bloqueo, la cuenta vuelve a entrar y el contador se reinicia', async () => {
    const u = 'qa.bloqueo.c@local.test';
    sql(`UPDATE usuarios SET intentos_fallidos = 5, bloqueado_hasta = now() - interval '1 minute' WHERE email = '${u}'`);
    const ctx = await api('203.0.113.24');
    expect((await login(ctx, u, CLAVE)).status()).toBeLessThan(300);
    expect(estado(u)).toBe('0|');
    await ctx.dispose();
  });
});

test.describe('Límite de solicitudes por IP en /auth/login (CA 4)', () => {
  test('desde una misma IP, el intento 31 dentro del minuto responde 429; otra IP sigue entrando', async () => {
    const ctx = await api('198.51.100.40');
    const codigos: number[] = [];
    for (let i = 0; i < 31; i++) codigos.push((await login(ctx, 'no.existe@local.test', 'x')).status());
    test.info().annotations.push({ type: 'códigos', description: codigos.join(',') });
    expect(codigos.slice(0, 30).every((c) => c === 401)).toBe(true);
    expect(codigos[30]).toBe(429);
    const otra = await api('198.51.100.41');
    expect((await login(otra, 'minsur.admin@local.test', CLAVE)).status()).toBeLessThan(300);
    await ctx.dispose();
    await otra.dispose();
  });
});

test.describe('Pantalla de login (CA 1)', () => {
  test('la cuenta bloqueada ve el aviso con los minutos que faltan', async ({ page }) => {
    const u = 'qa.bloqueo.c@local.test';
    sql(`UPDATE usuarios SET intentos_fallidos = 5, bloqueado_hasta = now() + interval '15 minutes' WHERE email = '${u}'`);
    await page.goto(`${WEB}/login`);
    await page.locator('input[type="email"]').fill(u);
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
    await expect(page.getByText(/bloquead/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/login/);
    await test.info().attach('cuenta-bloqueada', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
