import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

// SIG-413 · HU-23: retención y eliminación de datos contra la API y la pantalla reales de SIGMA local.
// Datos sintéticos QA-HU23 de datos.sql. Proyecto A protegido; Proyecto B sin protección.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const OUT = __dirname + '/out';
const RUTA = 'configuracion-espacio/MINSUR/retencion';
const PROY_A = '782dc79e-8daf-4fb4-939b-ea270d596640';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];
const PSQL = '"C:/Program Files/PostgreSQL/18/bin/psql.exe" -h localhost -p 5435 -U qa -d sigma_qa_local -At';
const sql = (q: string) => execSync(`${PSQL} -c "${q.replace(/"/g, '\\"')}"`, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const sqlFalla = (q: string) => { try { return `PERMITIDO: ${sql(q)}`; } catch (e) { return String((e as { stderr: Buffer }).stderr).split('\n')[0]; } };
const vivos = () => sql("SELECT string_agg(nombre, ', ' ORDER BY nombre) FROM retencion_recursos WHERE nombre LIKE 'QA-HU23%' AND eliminado_en IS NULL");
const evidencia: Record<string, unknown> = {};
const foto = (p: Page, n: string) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });

let ip = 40;
async function sesion(email: string) {
  ip += 1;
  const c = await request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': `203.0.113.${ip}` } });
  expect((await c.post('auth/login', { data: { email, password: CLAVE } })).status()).toBeLessThan(300);
  return c;
}
async function entrar(page: Page) {
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill('minsur.admin@local.test');
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  await page.goto(`${WEB}/espacios/MINSUR/admin/configuracion`);
  await expect(page.getByRole('heading', { name: 'Conservación y eliminación de datos' })).toBeVisible({ timeout: 60_000 });
}
async function guardarRegla(page: Page, tipo: string, dias: string) {
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: `Guardar regla de ${tipo}` }) });
  await form.locator('input[name="dias"]').fill(dias);
  await form.locator('input[name="activa"]').check();
  await form.getByRole('button', { name: `Guardar regla de ${tipo}` }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Regla guardada.')).toBeVisible({ timeout: 20_000 });
}

test.describe.configure({ mode: 'serial' });
let mario: APIRequestContext;
test.beforeAll(async () => { mario = await sesion('minsur.admin@local.test'); });
test.afterAll(async () => { writeFileSync(`${OUT}/EV-HU23_resultados.json`, JSON.stringify(evidencia, null, 2)); await mario.dispose(); });

test('CA1: se define la retención por tipo de dato', async ({ page }) => {
  evidencia.inicial = await (await mario.get(RUTA)).json();
  await entrar(page);
  await foto(page, 'EV-HU23-01_reglas-iniciales');
  await guardarRegla(page, 'fichas', '30');
  await guardarRegla(page, 'fotos', '90');
  const e = await (await mario.get(RUTA)).json();
  evidencia.politicas = e.politicas;
  const p = (t: string) => e.politicas.find((x: { tipo: string }) => x.tipo === t);
  expect(p('fichas')).toMatchObject({ dias: 30, activa: true });
  expect(p('fotos')).toMatchObject({ dias: 90, activa: true });
  expect(p('documentos').activa).toBe(false);
  await page.reload();
  await expect(page.getByText('2 de 3 reglas de eliminación activas')).toBeVisible({ timeout: 30_000 });
  await foto(page, 'EV-HU23-02_reglas-guardadas');
  // Validaciones y versión.
  const put = (tipo: string, data: object) => mario.put(`${RUTA}/politicas/${tipo}`, { data });
  evidencia.validaciones = {
    dias0: (await put('fichas', { dias: 0, activa: true, version: 1 })).status(),
    dias36501: (await put('fichas', { dias: 36501, activa: true, version: 1 })).status(),
    tipoInvalido: (await put('videos', { dias: 30, activa: true, version: 0 })).status(),
    versionVieja: await (await put('fichas', { dias: 40, activa: true, version: 0 })).json(),
  };
});

test('CA3: la protección legal bloquea el borrado y CA2: el borrado queda registrado', async ({ page }) => {
  await entrar(page);
  // Protección por pantalla sobre el Proyecto A.
  await page.getByText('Añadir protección contra eliminación').click();
  await page.getByLabel('Proyecto', { exact: true }).selectOption(PROY_A);
  await page.getByLabel('¿Por qué deben conservarse?').fill('QA HU-23: auditoría del proyecto pendiente de cierre');
  await page.getByRole('button', { name: 'Proteger datos' }).click();
  await expect(page.getByText(/QA HU-23: auditoría del proyecto/).first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  await foto(page, 'EV-HU23-03_proteccion-activa');
  evidencia.vivosAntes = vivos();
  evidencia.previo = (await (await mario.get(RUTA)).json()).resumen ?? null;

  await page.getByRole('button', { name: 'Aplicar reglas ahora' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Revisión finalizada/)).toBeVisible({ timeout: 30_000 });
  await page.getByText(/Ver historial de eliminaciones/).click();
  await page.waitForTimeout(800);
  await foto(page, 'EV-HU23-04_historial-tras-aplicar');
  evidencia.vivosDespues = vivos();
  expect(evidencia.vivosDespues).toBe('QA-HU23-FICHA-A-VIEJA, QA-HU23-FICHA-B-RECIENTE, QA-HU23-FOTO-A-VIEJA');
  expect(sql("SELECT count(*) FROM fichas_monitoreo WHERE codigo_cadena='QA-HU23-FICHA-B-VIEJA'")).toBe('0');

  evidencia.ejecucion = sql("SELECT row_to_json(e) FROM (SELECT origen, candidatos, bloqueados, eliminados, errores, usuario_id IS NOT NULL actor FROM retencion_ejecuciones ORDER BY inicio DESC LIMIT 1) e");
  evidencia.auditoria = sql("SELECT json_agg(a) FROM (SELECT accion, tabla_afectada, datos_antes->>'origen' origen, datos_antes->>'nombre' nombre, datos_antes->>'tipo' tipo FROM auditoria_acciones WHERE accion LIKE 'retencion.%' ORDER BY created_at DESC LIMIT 6) a");

  // Borrados manuales directos en la base sobre datos protegidos.
  evidencia.deleteFotoProtegida = sqlFalla("DELETE FROM ficha_fotos WHERE foto_nombre='QA-HU23-FOTO-A-VIEJA'");
  evidencia.deleteFichaProtegida = sqlFalla("DELETE FROM fichas_monitoreo WHERE codigo_cadena='QA-HU23-FICHA-A-VIEJA'");
  evidencia.deleteProyectoProtegido = sqlFalla(`DELETE FROM proyectos WHERE id='${PROY_A}'`);
  expect(vivos()).toContain('QA-HU23-FOTO-A-VIEJA');
});

test('Retirar la protección exige motivo y habilita el borrado', async () => {
  const { bloqueos } = await (await mario.get(RUTA)).json();
  const hold = bloqueos.find((b: { liberado_en: string | null }) => !b.liberado_en);
  evidencia.liberarSinMotivo = (await mario.post(`${RUTA}/bloqueos/${hold.id}/liberar`, { data: { motivo: ' ' } })).status();
  evidencia.liberar = (await mario.post(`${RUTA}/bloqueos/${hold.id}/liberar`, { data: { motivo: 'QA HU-23: auditoría cerrada' } })).status();
  const r = await (await mario.post(`${RUTA}/ejecutar`)).json();
  evidencia.ejecucionTrasLiberar = { eliminados: r.eliminados, bloqueados: r.bloqueados, errores: r.errores, origen: r.origen };
  evidencia.vivosFinal = vivos();
  expect(evidencia.vivosFinal).toBe('QA-HU23-FICHA-B-RECIENTE');
});

test('Permisos y aislamiento', async () => {
  const higienista = await sesion('minsur.higienista@local.test');
  const soporte = await sesion('minsur.soporte@local.test');
  const sm = await sesion('sm.admin@local.test');
  const sinSesion = await request.newContext({ baseURL: API, storageState: { cookies: [], origins: [] } });
  evidencia.permisos = {
    sinSesion: (await sinSesion.get(RUTA)).status(),
    supervisor: (await higienista.get(RUTA)).status(),
    soporte: (await soporte.get(RUTA)).status(),
    adminDeOtraOrganizacion: (await sm.get(RUTA)).status(),
    supervisorEjecutar: (await higienista.post(`${RUTA}/ejecutar`)).status(),
    adminPropia: (await mario.get(RUTA)).status(),
  };
  for (const c of [higienista, soporte, sm, sinSesion]) await c.dispose();
});
