// SIG-229 · HU-19 en el navegador: recuperación por correo, renovación del
// acceso (temporizador y proxy) y cierre en todos los dispositivos.
// Backend con la configuración backend-qa-sig229 (acceso de 1 minuto, SMTP al
// buzón local). Cuentas de sembrar.cjs; clave en QA_SIG229_CLAVE.
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const CLAVE = process.env.QA_SIG229_CLAVE;
const BUZON = process.env.QA_SIG229_BUZON;
// Las capturas se toman explícitamente en pantallas sin tokens ni contraseñas.
test.use({ trace: 'off', screenshot: 'off' });

async function entrar(page, email, clave = CLAVE) {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(clave);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => u.pathname.startsWith('/espacios/'), {
    waitUntil: 'commit',
    timeout: 45_000,
  });
}

function ultimoCorreo(email, asunto, desde) {
  if (!existsSync(BUZON)) return null;
  const m = readdirSync(BUZON)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(BUZON, f), 'utf8')))
    .filter((x) => Date.parse(x.recibido) >= desde && String(x.para).includes(email) && asunto.test(x.asunto));
  return m.at(-1) ?? null;
}

test.describe('CA-04 · recuperar la contraseña desde la pantalla', () => {
  test('CP-SIG229-23 · login → «¿Olvidaste tu contraseña?» → correo → enlace → contraseña nueva → entra', async ({ page }) => {
    const email = 'pw.recupera@sig229.test';
    await page.goto('/login');
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
    await expect(page).toHaveURL(/\/login\/recuperar$/);
    await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
    await page.getByPlaceholder('usuario@sigma.pe').fill(email);
    const solicitadoDesde = Date.now();
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByRole('status')).toContainText('Si el correo está registrado');
    await page.screenshot({ path: `${process.env.QA_SIG229_SALIDA}/EV-SIG229_recuperar-enviado.png` });

    const correo = () => ultimoCorreo(email, /Restablecer/, solicitadoDesde);
    await expect.poll(correo, { timeout: 10_000 }).not.toBeNull();
    expect(correo().tls).toBe(true);
    const enlace = /(http:\/\/localhost:3000\/login\/restablecer\?token=[A-Za-z0-9_%-]+)/.exec(correo().texto)[1];

    await page.goto(enlace);
    await expect(page.getByRole('heading', { name: 'Elige una contraseña nueva' })).toBeVisible();
    // El token sale de la barra de direcciones y no viaja en el Referer.
    await expect(page).toHaveURL(/\/login\/restablecer$/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');

    const formulario = page.locator('form');
    const nueva = formulario.getByLabel('CONTRASEÑA NUEVA', { exact: true });
    const repetida = formulario.getByLabel('REPITE LA CONTRASEÑA', { exact: true });
    await nueva.fill('solamenteletras');
    await repetida.fill('solamenteletras');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(formulario.getByRole('alert')).toHaveText('La contraseña debe combinar letras y números.');
    await nueva.fill('Pantalla2026x');
    await repetida.fill('Pantalla2026y');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(formulario.getByRole('alert')).toHaveText('Las contraseñas no coinciden.');
    await repetida.fill('Pantalla2026x');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByRole('heading', { name: 'Contraseña actualizada' })).toBeVisible();
    await page.screenshot({ path: `${process.env.QA_SIG229_SALIDA}/EV-SIG229_restablecida.png` });

    await page.getByRole('link', { name: 'Iniciar sesión', exact: true }).click();
    await entrar(page, email, 'Pantalla2026x');
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);
  });

  test('CP-SIG229-24 · un enlace sin token muestra el error y ofrece pedir otro', async ({ page }) => {
    await page.goto('/login/restablecer');
    await expect(page.getByRole('alert').filter({ hasText: 'El enlace no es válido' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: 'Solicitar un enlace nuevo' })).toHaveAttribute('href', '/login/recuperar');
  });
});

test.describe('CA-02 · el acceso corto se renueva sin que el usuario lo note', () => {
  test('CP-SIG229-25 · con la pestaña abierta el temporizador renueva antes de que venza el acceso de 1 minuto', async ({ page }) => {
    await entrar(page, 'pw.refresco@sig229.test');
    const refresco = page.waitForResponse((r) => r.url().endsWith('/api/auth/refresh') && r.request().method() === 'POST', { timeout: 75_000 });
    const r = await refresco;
    expect(r.status()).toBe(200);
    // Ya pasó el minuto del primer acceso: la app sigue con sesión.
    await page.waitForTimeout(Math.max(0, 62_000 - 0));
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);
    await page.reload();
    await expect(page).toHaveURL(/\/espacios\//);
  });

  test('CP-SIG229-26 · sin cookie de acceso, el proxy la renueva al navegar y la página abre sin pasar por el login', async ({ page, context }) => {
    await entrar(page, 'pw.proxy@sig229.test');
    const destino = new URL(page.url()).pathname;
    await context.clearCookies({ name: 'sigma_token' });
    expect((await context.cookies()).some((c) => c.name === 'sigma_token')).toBe(false);
    await page.goto(destino);
    await expect(page).toHaveURL(new RegExp(destino.replace(/\//g, '\\/')));
    expect((await context.cookies()).some((c) => c.name === 'sigma_token')).toBe(true);
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);
  });
});

test.describe('CA-03 · cerrar la sesión en todos los dispositivos', () => {
  test('CP-SIG229-27 · el botón de la barra lateral cierra este navegador y deja fuera al otro', async ({ browser }) => {
    const email = 'pw.todas@sig229.test';
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    await entrar(a, email);
    await entrar(b, email);
    const destinoB = new URL(b.url()).pathname;

    const boton = a.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' });
    await expect(boton).toBeVisible();
    await a.screenshot({ path: `${process.env.QA_SIG229_SALIDA}/EV-SIG229_boton-cerrar-todas.png` });
    a.once('dialog', (d) => d.accept());
    await boton.click();
    await a.waitForURL(/\/login/, { timeout: 15_000 });

    await b.goto(destinoB);
    await b.waitForURL(/\/login/, { timeout: 15_000 });
    expect((await b.request.get('/api/auth/me')).status()).toBe(401);
    await ctxA.close();
    await ctxB.close();
  });

  test('CP-SIG229-28 · si el usuario cancela la confirmación, la sesión sigue abierta', async ({ page }) => {
    await entrar(page, 'pw.todas@sig229.test');
    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' }).click();
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/espacios\//);
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);
  });
});
