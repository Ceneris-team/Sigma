import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// SIG-185 · HU-05-T04: permisos para editar umbrales (CA 2), auditoría con IP real (CA 4)
// y controles en pantalla por rol. Cuentas de scripts/seed-minsur-access-local.mjs.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const RUTA = 'monitoreo/analisis-datos';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const PG = ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-At', '-F', '|'];
const sql = (q: string) =>
  execFileSync(PSQL, [...PG, '-c', q], { encoding: 'utf8', env: { ...process.env, PGCLIENTENCODING: 'UTF8' } }).trim();

const MARIO = { email: 'minsur.admin@local.test', ip: '203.0.113.10' }; // administrador: consulta + configuración
const ELENA = { email: 'minsur.higienista@local.test', ip: '198.51.100.20' }; // supervisor: solo consulta
const ORIGINAL = { limiteInferior: null, limiteSuperior: 10, evacuacion: 15, holgura: null, stel: 15, twa: 10, umbralCambio: 1 };

/** Sesión de API que llega «desde otra máquina» a través del proxy (X-Forwarded-For), como en el servidor. */
async function sesion(u: { email: string; ip: string }) {
  const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': u.ip } });
  const r = await ctx.post('auth/login', { data: { email: u.email, password: CLAVE } });
  expect(r.status(), `login de ${u.email}`).toBeLessThan(300);
  return ctx;
}

test.describe.serial('API · permiso de configuración y auditoría (CA 2, CA 3, CA 4)', () => {
  let mario: APIRequestContext;
  let elena: APIRequestContext;
  let inicio: string;

  test.beforeAll(async () => {
    mario = await sesion(MARIO);
    elena = await sesion(ELENA);
    inicio = sql('SELECT now()');
  });
  test.afterAll(async () => {
    await mario.put(`${RUTA}/umbrales/H2S`, { data: { ...ORIGINAL, fuenteNorma: 'SSOst0026 6.1.5.A' } });
    await mario.dispose();
    await elena.dispose();
  });

  test('el supervisor (solo consulta) recibe 403 al editar el umbral y el valor no cambia', async () => {
    const r = await elena.put(`${RUTA}/umbrales/H2S`, { data: { ...ORIGINAL, limiteSuperior: 9 } });
    expect(r.status()).toBe(403);
    expect(sql(`SELECT limite_superior FROM gas_umbrales WHERE gas = 'H2S'`)).toBe('10.0000');
  });

  test('el supervisor recibe 403 al guardar una justificación', async () => {
    const r = await elena.put(`${RUTA}/justificaciones`, { data: { gas: 'H2S', hora: '2026-10-20T07:00:00-05:00', texto: 'QA' } });
    expect(r.status()).toBe(403);
  });

  test('el supervisor sí consulta el historial del umbral (permiso de consulta)', async () => {
    const r = await elena.get(`${RUTA}/umbrales/H2S/historial`);
    expect(r.status()).toBe(200);
  });

  test('el administrador (gases_configurar) edita el umbral: 10 → 9', async () => {
    const r = await mario.put(`${RUTA}/umbrales/H2S`, { data: { ...ORIGINAL, limiteSuperior: 9, fuenteNorma: 'Prueba QA SIG-185 (local)' } });
    expect(r.status()).toBe(200);
    expect(sql(`SELECT limite_superior FROM gas_umbrales WHERE gas = 'H2S'`)).toBe('9.0000');
  });

  test('el historial muestra quién cambió qué', async () => {
    const r = await mario.get(`${RUTA}/umbrales/H2S/historial`);
    const [ultimo] = await r.json();
    expect(ultimo.usuario).toBe('Mario Administrador');
    expect(ultimo.cambios).toContainEqual({ campo: 'limiteSuperior', antes: 10, despues: 9 });
  });

  test('auditoria_acciones guarda la IP real del usuario, no la del proxy', async () => {
    const fila = sql(`SELECT accion, ip_origen, datos_antes->>'limiteSuperior', datos_despues->>'limiteSuperior'
      FROM auditoria_acciones WHERE accion = 'gas_umbral.actualizar' AND created_at >= '${inicio}' ORDER BY created_at LIMIT 1`);
    test.info().annotations.push({ type: 'auditoria_acciones', description: fila });
    expect(fila).toBe('gas_umbral.actualizar|203.0.113.10|10|9');
  });
});

test.describe('Pantalla · controles de límites según el rol (CA 2)', () => {
  async function entrar(page: import('@playwright/test').Page, email: string) {
    await page.goto(`${WEB}/login`);
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
    await page.goto(`${WEB}/espacios/MINSUR/analisis-datos`);
    await page.getByText(/fuera de límite/).first().waitFor({ timeout: 60_000 });
  }

  test('el supervisor no ve «Configurar límites»', async ({ page }) => {
    await entrar(page, ELENA.email);
    await expect(page.getByText('Límites · ppm', { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Configurar límites/ })).toHaveCount(0);
    await test.info().attach('supervisor', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('el administrador ve «Configurar límites» y abre el formulario', async ({ page }) => {
    await entrar(page, MARIO.email);
    const botones = page.getByRole('button', { name: /Configurar límites/ });
    await expect(botones.first()).toBeVisible();
    await botones.first().click();
    await expect(page.getByRole('button', { name: 'Guardar límites' })).toBeVisible();
    await page.getByRole('button', { name: 'Guardar límites' }).scrollIntoViewIfNeeded();
    await test.info().attach('administrador-configurando', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
