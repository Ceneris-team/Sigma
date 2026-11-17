const { randomUUID } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const postgres = require('../../../node_modules/postgres');

const claveAdmin = 'InicialHu18qa506!';
const claveElegida = 'ElegidaHu18qa704!';
const panel = '/espacios/QA18UI/admin/usuarios';
const sql = postgres(process.env.HU18_DB || 'postgresql://hu18@127.0.0.1:55478/hu18', { max: 1 });
const destinatarios = [];

function destinatario() {
  const correo = `ui.${randomUUID().slice(0, 8)}@hu18.test`;
  destinatarios.push(correo);
  return correo;
}

async function login(page, correo, clave) {
  const inicio = page.waitForResponse(r => r.url().endsWith('/api/auth/me'), { timeout: 20000 });
  await page.goto('/login', { waitUntil: 'load' });
  await inicio;
  await page.getByPlaceholder('usuario@sigma.pe').fill(correo);
  await page.locator('input[type=password]').fill(clave);
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Ingresar al sistema' }).click();
  expect((await respuesta).status()).toBe(200);
  await page.waitForURL(u => u.pathname.startsWith('/espacios/'), { waitUntil: 'commit' });
}

async function abrirPanel(page) {
  await login(page, 'qa18ui.admin@hu18.test', claveAdmin);
  await page.goto(panel, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Usuarios permitidos' })).toBeVisible();
}

async function emitir(page, correo, estado = 201) {
  await page.getByRole('button', { name: /Invitar usuario/ }).click();
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.getByLabel('Rol', { exact: true }).selectOption('gabinete');
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/usuarios/invitaciones') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Enviar invitación', exact: true }).click();
  expect((await respuesta).status()).toBe(estado);
}

async function enlace(correo, cantidad = 1) {
  const dir = process.env.HU18_BUZON;
  let mensajes;
  await expect.poll(() => {
    mensajes = readdirSync(dir).filter(n => n.endsWith('.json')).sort()
      .map(n => JSON.parse(readFileSync(path.join(dir, n), 'utf8')))
      .filter(m => m.para === correo);
    return mensajes.length;
  }).toBe(cantidad);
  const mensaje = mensajes.at(-1);
  expect(mensaje.tls).toBe(true);
  return mensaje.texto.match(/http[^\s]+#token=[\w-]+/)[0];
}

async function invalido(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert').filter({ hasText: 'El enlace de invitación ya no es válido.' })).toBeVisible();
}

async function captura(page, info, nombre) {
  await info.attach(nombre, { body: await page.screenshot(), contentType: 'image/png' });
}

test.afterEach(async () => {
  if (destinatarios.length) {
    await sql`delete from invitaciones_organizacion where email in ${sql(destinatarios)}`;
    await sql`delete from usuarios where email in ${sql(destinatarios)}`;
    destinatarios.length = 0;
  }
});
test.afterAll(() => sql.end());

test('SIG-378/379 · emitir en el panel, aceptar, iniciar sesión y rechazar el enlace usado', async ({ page, browser }, info) => {
  const correo = destinatario();
  await abrirPanel(page);
  await emitir(page, correo);
  await expect(page.getByText(`Invitación enviada a ${correo}.`)).toBeVisible();
  const url = await enlace(correo);
  const context = await browser.newContext();
  const invitada = await context.newPage();
  try {
    await invitada.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(invitada.getByText(`Correo de la cuenta: ${correo}`)).toBeVisible();
    await invitada.getByLabel('Nombres', { exact: true }).fill('Prueba');
    await invitada.getByLabel('Apellidos').fill('HU18');
    await invitada.getByLabel('Contraseña', { exact: true }).fill(claveElegida);
    await invitada.getByLabel('Repite la contraseña').fill(claveElegida);
    await invitada.getByRole('button', { name: 'Aceptar invitación' }).click();
    await expect(invitada.getByRole('heading', { name: 'Invitación aceptada' })).toBeVisible();
    await captura(invitada, info, 'Invitación aceptada');
    await login(invitada, correo, claveElegida);
    const respuesta = await context.request.get('/api/auth/me');
    expect(respuesta.status()).toBe(200);
    const { usuario } = await respuesta.json();
    expect(usuario.rol.nombre).toBe('gabinete');
    expect(usuario.programa.codigo).toBe('QA18UI');
    expect((await context.request.get('/api/usuarios/invitaciones?programa=QA18UI')).status()).toBe(403);
    await invalido(invitada, url);
    await captura(invitada, info, 'Enlace usado rechazado');
  } finally {
    await context.close();
  }
});

test('SIG-380 · reenviar y revocar desde el panel', async ({ page, browser }, info) => {
  const correo = destinatario();
  await abrirPanel(page);
  await emitir(page, correo);
  const anterior = await enlace(correo);
  await page.getByRole('button', { name: `Reenviar invitación a ${correo}` }).click();
  await expect(page.getByText(`Invitación reenviada a ${correo}.`)).toBeVisible();
  const nuevo = await enlace(correo, 2);
  expect(nuevo).not.toBe(anterior);
  const invitada = await browser.newPage();
  try {
    await invalido(invitada, anterior);
    await invitada.goto('about:blank');
    await invitada.goto(nuevo, { waitUntil: 'domcontentloaded' });
    await expect(invitada.getByText(`Correo de la cuenta: ${correo}`)).toBeVisible();
    await page.getByRole('button', { name: `Revocar invitación de ${correo}` }).click();
    await page.getByRole('button', { name: 'Revocar invitación', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: correo })).toContainText('Revocada');
    await captura(page, info, 'Invitación revocada en el panel');
    await invitada.goto('about:blank');
    await invalido(invitada, nuevo);
  } finally {
    await invitada.close();
  }
});

test('SIG-380 · cupo agotado, rechazo del enlace vencido y liberación de la reserva', async ({ page, browser }, info) => {
  const pendiente = destinatario();
  const siguiente = destinatario();
  const cuentas = Array.from({ length: 23 }, () => destinatario());
  await sql`insert into usuarios(rol_id,nombres,apellidos,email,password_hash,programa_id)
    select r.id,'Prueba','HU18',cuenta,crypt(${claveAdmin},gen_salt('bf',4)),p.id
    from roles r, programas p, unnest(${cuentas}::text[]) as cuenta
    where r.nombre='gabinete' and p.codigo='QA18UI'`;
  await abrirPanel(page);
  await emitir(page, pendiente);
  const url = await enlace(pendiente);
  await emitir(page, siguiente, 409);
  await expect(page.getByRole('alert').filter({ hasText: 'Se alcanzó el límite de usuarios' })).toBeVisible();
  await captura(page, info, 'Cupo agotado');
  await sql`update invitaciones_organizacion set expira_en=clock_timestamp() where email=${pendiente}`;
  const invitada = await browser.newPage();
  try {
    await invalido(invitada, url);
  } finally {
    await invitada.close();
  }
  const reintento = page.waitForResponse(r => r.url().endsWith('/api/usuarios/invitaciones') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Enviar invitación', exact: true }).click();
  expect((await reintento).status()).toBe(201);
  await expect(page.getByText(`Invitación enviada a ${siguiente}.`)).toBeVisible();
});

test('SIG-380 · un administrador no puede abrir el panel de otra organización', async ({ page }) => {
  await login(page, 'qa18ui.admin@hu18.test', claveAdmin);
  await page.goto('/espacios/QA18OTRA/admin/usuarios', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/espacios\/QA18UI\/inicio/i);
  await expect(page.getByRole('button', { name: /Invitar usuario/ })).toHaveCount(0);
});
