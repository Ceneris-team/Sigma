import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { readFileSync } from 'node:fs';

// SIG-821 · HU-20: recomendación de comunicación del asistente, contra la API real de SIGMA local SIN clave de IA
// (el caso del CA 2). Series sintéticas de MINSUR: QA-EQ-001 (H2S, 20/10) y QA-EQ-002 (O2 con alarma del detector, 21/10).
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const RUTA = 'monitoreo/analisis-datos';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];
const H2S = { equipo: 'QA-EQ-001', gas: 'H2S', desde: '2026-10-20T00:00', hasta: '2026-10-21T00:00' };
const O2 = { equipo: 'QA-EQ-002', gas: 'O2', desde: '2026-10-21T00:00', hasta: '2026-10-22T00:00' };
const RIESGOS = ['bajo', 'moderado', 'alto', 'critico'];

let elena: APIRequestContext; // supervisor
let mario: APIRequestContext; // administrador (justifica horas)

async function sesion(email: string, ip: string) {
  const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  expect((await ctx.post('auth/login', { data: { email, password: CLAVE } })).status()).toBeLessThan(300);
  return ctx;
}
async function analizar(serie: object, extra: object = {}) {
  const r = await elena.post(`${RUTA}/asistente`, { data: { ...serie, ...extra } });
  expect(r.status()).toBe(200);
  return r.json();
}

test.describe.serial('HU-20 · recomendación de comunicación', () => {
  test.beforeAll(async () => {
    elena = await sesion('minsur.higienista@local.test', '203.0.113.81');
    mario = await sesion('minsur.admin@local.test', '203.0.113.82');
  });
  test.afterAll(async () => {
    await elena?.dispose();
    await mario?.dispose();
  });

  test('CA 1 y CA 2: sin IA configurada responde con reglas locales, lo indica, y trae riesgo, hallazgos, qué hacer y decisión', async () => {
    const a = await analizar(H2S, { refrescar: true });
    test.info().annotations.push({ type: 'respuesta', description: `motor=${a.motor} · riesgo=${a.riesgo} · aviso=${a.aviso} · decisión=${a.decision}` });
    expect(a.motor).toBe('reglas');
    expect(a.aviso).toMatch(/IA no configurada.*reglas/);
    expect(RIESGOS).toContain(a.riesgo);
    expect(a.hallazgos.length).toBeGreaterThan(0);
    expect(a.recomendaciones.length).toBeGreaterThan(0);
    expect(a.decision).toMatch(/Comunicar/);
    expect(a.cacheado).toBe(false);
  });

  test('alcance (Ing. Jenny): las recomendaciones solo dicen cómo comunicar, no ventilación ni respiradores', async () => {
    const a = await analizar(H2S);
    const texto = JSON.stringify([a.recomendaciones, a.decision]);
    expect(texto).not.toMatch(/ventila|respirador|EPP|mascarilla/i);
  });

  test('CA 3: volver a abrir la misma serie la muestra desde caché, con la fecha en que se guardó', async () => {
    const primera = await analizar(H2S, { refrescar: true });
    const otra = await analizar(H2S);
    expect(otra.cacheado).toBe(true);
    expect(otra.generadoEn).toBeTruthy();
    expect(otra.decision).toBe(primera.decision);
    const alAbrir = await analizar(H2S, { soloCache: true });
    expect(alAbrir.cacheado).toBe(true);
    test.info().annotations.push({ type: 'caché', description: `guardado ${otra.generadoEn}` });
  });

  test('CA 3: «Volver a analizar» ignora la caché', async () => {
    const a = await analizar(H2S, { refrescar: true });
    expect(a.cacheado).toBe(false);
  });

  test('CA 3: si cambian los datos (una justificación nueva) la caché deja de valer', async () => {
    expect((await analizar(H2S)).cacheado).toBe(true);
    const r = await mario.put(`${RUTA}/justificaciones`, { data: { equipo: 'QA-EQ-001', gas: 'H2S', hora: '2026-10-20T08:00:00', texto: 'Prueba QA SIG-821' } });
    test.info().annotations.push({ type: 'justificación', description: `${r.status()}` });
    expect(r.status()).toBeLessThan(300);
    expect((await analizar(H2S)).cacheado).toBe(false);
    await mario.put(`${RUTA}/justificaciones`, { data: { equipo: 'QA-EQ-001', gas: 'H2S', hora: '2026-10-20T08:00:00', texto: '' } });
  });

  test('CA 4: las alarmas del detector se cuentan en los hallazgos (una por episodio, sin la prueba de equipo)', async () => {
    const a = await analizar(O2, { refrescar: true });
    const hallazgo = a.hallazgos.find((h: string) => /alarma/i.test(h));
    test.info().annotations.push({ type: 'hallazgo', description: hallazgo ?? '(ninguno)' });
    expect(hallazgo).toMatch(/1 alarma propia/);
    expect(hallazgo).toMatch(/1 evento de prueba/);
    expect(['alto', 'critico']).toContain(a.riesgo);
  });

  test('pantalla: «Analizar con IA» muestra el aviso de reglas, qué se encontró, qué hacer y la decisión; al volver, «Guardado»', async ({ page }) => {
    await page.goto(`${WEB}/login`);
    await page.locator('input[type="email"]').fill('minsur.higienista@local.test');
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
    await page.goto(`${WEB}/espacios/MINSUR/analisis-datos`);
    const boton = page.getByRole('button', { name: /Analizar con IA/ });
    await boton.waitFor({ timeout: 60_000 });
    await boton.scrollIntoViewIfNeeded();
    await boton.click();
    await expect(page.getByText('Decisión sugerida', { exact: false }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Qué se encontró', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('Qué hacer', { exact: false }).first()).toBeVisible();
    await expect(page.getByText(/análisis por reglas|Reglas locales/).first()).toBeVisible();
    await page.getByText('Decisión sugerida', { exact: false }).first().scrollIntoViewIfNeeded();
    await test.info().attach('analisis', { body: await page.screenshot(), contentType: 'image/png' });
    await page.reload();
    await expect(page.getByText(/Guardado ·/).first()).toBeVisible({ timeout: 60_000 });
    await page.getByText(/Guardado ·/).first().scrollIntoViewIfNeeded();
    await test.info().attach('desde-cache', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
