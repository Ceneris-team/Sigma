import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// SIG-209 · HU-10-T04: guardar la jornada por partes y cerrarla solo con datos completos (ADR 0115),
// contra la API real de SIGMA local. Jornada sintética de MINSUR: equipo QA-EQ-001, 20/10/2026, H2S con pico 11 ppm.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const RUTA = 'monitoreo/analisis-datos';
const EQUIPO = 'QA-EQ-001';
const FECHA = '2026-10-20';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const PG = ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1'];
const sql = (q: string) =>
  execFileSync(PSQL, [...PG, '-c', q], { encoding: 'utf8', env: { ...process.env, PGCLIENTENCODING: 'UTF8' }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const fila = () =>
  sql(`SELECT estado, coalesce(monitorista,'-'), coalesce(hora_inicio::text,'-'), coalesce(observaciones,'-'), cerrado_en IS NOT NULL
       FROM gas_registro_seguridad WHERE equipo = '${EQUIPO}' AND fecha = '${FECHA}'`);

let elena: APIRequestContext; // supervisor: registra y cierra la jornada
let mario: APIRequestContext; // administrador: justifica alarmas y configura umbrales

async function sesion(email: string) {
  const ctx = await request.newContext({ baseURL: API });
  expect((await ctx.post('auth/login', { data: { email, password: CLAVE } })).status()).toBeLessThan(300);
  return ctx;
}
async function jornada() {
  const r = await elena.get(`${RUTA}/seguridad`, { params: { equipo: EQUIPO, desde: FECHA, hasta: FECHA } });
  expect(r.status()).toBe(200);
  const lista = await r.json();
  return lista.find((j: { fecha: string }) => j.fecha === FECHA);
}
async function guardar(cambios: Record<string, unknown>) {
  const j = await jornada();
  return elena.put(`${RUTA}/seguridad`, { data: { equipo: EQUIPO, fecha: FECHA, version: j?.registro?.version ?? null, ...cambios } });
}
async function verJornada(page: Page) {
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill('minsur.higienista@local.test');
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  await page.goto(`${WEB}/espacios/MINSUR/analisis-datos`);
  const boton = page.getByRole('button', { name: /Cerrar jornada|Jornada cerrada/ }).first();
  await boton.waitFor({ timeout: 60_000 });
  await boton.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 250);
  await page.waitForTimeout(800);
  return boton;
}

test.describe.serial('HU-10 · borrador y cierre de la jornada', () => {
  test.beforeAll(async () => {
    sql(`DELETE FROM gas_registro_seguridad WHERE equipo = '${EQUIPO}'`);
    sql(`DELETE FROM gas_alarma_justificaciones WHERE equipo = '${EQUIPO}'`);
    elena = await sesion('minsur.higienista@local.test');
    mario = await sesion('minsur.admin@local.test');
  });
  test.afterAll(async () => {
    await elena?.dispose();
    await mario?.dispose();
  });

  test('la jornada tiene alarmas y todavía no tiene registro', async () => {
    const j = await jornada();
    expect(j.registro).toBeNull();
    expect(j.alarmas.length).toBeGreaterThan(0);
    test.info().annotations.push({ type: 'alarmas', description: j.alarmas.map((a: { gas: string; nivel: string; inicio: string }) => `${a.gas} ${a.nivel} ${a.inicio}`).join(' · ') });
  });

  test('CA 3: se guarda un borrador sin el trabajador (avance de campo)', async () => {
    const r = await guardar({ estado: 'borrador', horaInicio: '07:00', observaciones: 'Avance de campo QA' });
    expect(r.status()).toBeLessThan(300);
    expect(fila()).toBe('borrador|-|07:00:00|Avance de campo QA|f');
  });

  test('pantalla: con el borrador, «Cerrar jornada» está deshabilitado y dice qué falta', async ({ page }) => {
    const boton = await verJornada(page);
    await expect(boton).toBeDisabled();
    await expect(page.getByText(/Indica la hora de inicio y fin|Indica el trabajador/).first()).toBeVisible();
    await test.info().attach('borrador', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('CA 3: cerrar sin el trabajador se rechaza y el borrador no pierde nada', async () => {
    const r = await guardar({ estado: 'cerrada', horaFin: '09:00' });
    test.info().annotations.push({ type: 'respuesta', description: `${r.status()} ${await r.text()}` });
    expect(r.status()).toBe(400);
    expect(fila()).toBe('borrador|-|07:00:00|Avance de campo QA|f');
  });

  test('CA 3: con trabajador y horas, cerrar se rechaza mientras haya alarmas sin justificar', async () => {
    const r = await guardar({ estado: 'cerrada', monitorista: 'Juan Pérez (QA)', horaFin: '09:00' });
    test.info().annotations.push({ type: 'respuesta', description: `${r.status()} ${await r.text()}` });
    expect(r.status()).toBe(400);
    expect(fila().startsWith('borrador|')).toBe(true);
  });

  test('CA 2 y 3: justificadas las alarmas, la jornada se cierra y queda «cerrada» en la base', async () => {
    const j = await jornada();
    for (const a of j.alarmas) {
      const r = await mario.put(`${RUTA}/alarmas/justificaciones`, {
        data: { equipo: EQUIPO, gas: a.gas, nivel: a.nivel, sentido: a.sentido, inicio: a.inicio, texto: 'Prueba QA SIG-209: purga de la línea' },
      });
      expect(r.status()).toBeLessThan(300);
    }
    const r = await guardar({ estado: 'cerrada', monitorista: 'Juan Pérez (QA)', horaFin: '09:00' });
    expect(r.status()).toBeLessThan(300);
    expect(fila()).toBe('cerrada|Juan Pérez (QA)|07:00:00|Avance de campo QA|t');
  });

  test('pantalla: la jornada cerrada se muestra como «Cerrada»', async ({ page }) => {
    const boton = await verJornada(page);
    await expect(page.getByRole('button', { name: 'Jornada cerrada' }).first()).toBeVisible();
    await expect(page.getByText('Cerrada', { exact: true }).first()).toBeVisible();
    await test.info().attach('cerrada', { body: await page.screenshot(), contentType: 'image/png' });
    expect(boton).toBeTruthy();
  });

  test('una jornada cerrada rechaza nuevos cambios (409)', async () => {
    const r = await guardar({ estado: 'borrador', observaciones: 'cambio tardío' });
    test.info().annotations.push({ type: 'respuesta', description: `${r.status()} ${await r.text()}` });
    expect(r.status()).toBe(409);
    expect(fila()).toBe('cerrada|Juan Pérez (QA)|07:00:00|Avance de campo QA|t');
  });

  test('cambiar un umbral reabre el cierre (vuelve a borrador) sin perder los datos', async () => {
    const base = { limiteInferior: null, evacuacion: 15, holgura: null, stel: 15, twa: 10, umbralCambio: 1 };
    expect((await mario.put(`${RUTA}/umbrales/H2S`, { data: { ...base, limiteSuperior: 10.5, fuenteNorma: 'Prueba QA SIG-209' } })).status()).toBe(200);
    expect(fila()).toBe('borrador|Juan Pérez (QA)|07:00:00|Avance de campo QA|f');
    expect((await mario.put(`${RUTA}/umbrales/H2S`, { data: { ...base, limiteSuperior: 10, fuenteNorma: 'SSOst0026 6.1.5.A' } })).status()).toBe(200);
  });

  test('CA 2: la base rechaza por SQL directo una jornada «cerrada» sin trabajador', async () => {
    let error = '';
    try {
      sql(`UPDATE gas_registro_seguridad SET estado = 'cerrada', cerrado_en = now(), monitorista = NULL WHERE equipo = '${EQUIPO}' AND fecha = '${FECHA}'`);
    } catch (e) {
      error = String((e as { stderr?: string }).stderr ?? e);
    }
    test.info().annotations.push({ type: 'PostgreSQL', description: error.trim().split('\n')[0] });
    expect(error).toContain('gas_jornada_cierre_check');
    expect(fila().startsWith('borrador|Juan Pérez (QA)|')).toBe(true);
  });
});
