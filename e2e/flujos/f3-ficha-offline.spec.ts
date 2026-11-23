/**
 * F3 · Ficha sin conexión (docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md#f3).
 *
 * Dos colas distintas en el navegador (ADR-004, DT-006):
 *  - SM: `campo-offline.ts`, colección cifrada `campo-sm-fichas`. Sube sola solo
 *    la ficha marcada «enviar sola»; conserva la acción y sube firmas aparte.
 *  - CV: `cv-offline.ts`, colección `campo-cv-fichas`. Fuerza borrador y sube sola
 *    todo lo que el servidor no rechazó.
 * En ambas cada paso lleva `Idempotency-Key`: un corte después de que el
 * servidor procesó no duplica la ficha (F3.6).
 */
import { test, expect, type Page, type Request, type Response } from '@playwright/test';
import { entrarPorApi, estadoFicha, proyectoE2E, HOY } from '../lib/sigma';

const POST_SM = /\/api\/monitoreo\/fichas\/iluminacion$/;
const POST_CV = /\/api\/monitoreo\/fichas\/polvo$/;

function esPost(r: Request, ruta: RegExp) {
  return r.method() === 'POST' && ruta.test(new URL(r.url()).pathname);
}

/** Registra los POST de ficha que salen del navegador (deben ser 0 sin red). */
function contarPosts(page: Page, ruta: RegExp) {
  const vistos: Request[] = [];
  page.on('request', (r) => {
    if (esPost(r, ruta)) vistos.push(r);
  });
  return vistos;
}

/**
 * Espera la subida automática que el servidor aceptó. Si la red vuelve con una
 * subida en vuelo y luego se recarga la página, el navegador corta esa petición
 * pero el servidor la termina; la página nueva resube con la misma clave, recibe
 * 409 «en curso» y reintenta hasta obtener la respuesta guardada. Se admite ese
 * 409 intermedio, pero nada más: todas las subidas usan la misma clave.
 */
async function subidaAceptada(page: Page, ruta: RegExp, navegar: () => Promise<unknown>) {
  const respuestas: Response[] = [];
  const registrar = (r: Response) => {
    if (esPost(r.request(), ruta)) respuestas.push(r);
  };
  page.on('response', registrar);
  try {
    const [subida] = await Promise.all([
      page.waitForResponse((r) => esPost(r.request(), ruta) && r.status() < 300, { timeout: 45_000 }),
      navegar(),
    ]);
    const otras = respuestas.filter((r) => r.status() >= 300).map((r) => r.status());
    expect(otras.every((s) => s === 409), `solo se admite 409 «en curso» antes de la subida aceptada: ${otras}`).toBe(true);
    const claves = new Set(respuestas.map((r) => r.request().headers()['idempotency-key']));
    expect(claves.size, 'todas las subidas son la misma ficha').toBe(1);
    return subida;
  } finally {
    page.off('response', registrar);
  }
}

async function abrirFormularioSM(page: Page, marca: string) {
  const proyecto = await proyectoE2E(page.request, 'SM');
  await page.goto(`/espacios/SM/campo/iluminacion?proyecto_id=${proyecto.id}`);
  // F3.1: con red, el formulario precarga proyecto, equipos y padrón en el dispositivo.
  await expect(page.locator('select').filter({ hasText: 'E2E-HT52-LUX-SM' })).toBeVisible();
  await page.locator('input[type="date"]').first().fill(HOY);
  const campo = (e: string) => page.locator(`label:has(> span:text-is("${e}")) input`);
  await campo('Área').fill('Taller offline E2E');
  await campo('Zona de evaluación').fill(marca);
}

/** SM: guarda sin red desde el modal de firmas offline. */
async function guardarSinRedSM(page: Page, enviarSola: boolean) {
  await page.getByRole('button', { name: 'Guardar y firmar' }).click();
  await expect(page.getByText(/capturar las firmas ahora/)).toBeVisible();
  const check = page.getByLabel('Ya revisé la ficha: enviarla sola al volver la conexión');
  if (enviarSola) await check.check();
  else await check.uncheck();
  await page.getByRole('button', { name: 'Dejar firmas pendientes' }).click();
}

test.describe('[SM] F3 · ficha sin conexión', () => {
  test.beforeEach(async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
  });

  test('[SM] F3.1–F3.5 · sin red queda en el dispositivo y, al volver, sube sola con su origen offline', async ({ page, context }) => {
    const marca = `Zona offline ${Date.now()}`;
    await abrirFormularioSM(page, marca);
    const posts = contarPosts(page, POST_SM);

    await context.setOffline(true); // F3.2
    await guardarSinRedSM(page, true); // F3.3
    await page.waitForTimeout(1_000);
    expect(posts, 'sin red no sale ningún POST').toHaveLength(0);

    // F3.4–F3.5: vuelve la red; la app sube sola la ficha marcada «enviar sola».
    await context.setOffline(false);
    const subida = await subidaAceptada(page, POST_SM, () => page.goto('/espacios/SM/campo/sincronizacion'));
    expect(subida.request().headers()['idempotency-key']).toMatch(/:ficha$/);
    expect((subida.request().postDataJSON() as { puntoMonitoreo?: string }).puntoMonitoreo).toBe(marca);
    const { fichaId } = (await subida.json()) as { fichaId: string };
    await page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().endsWith(`/fichas/${fichaId}/marcar-origen-offline`));
    expect(['borrador', 'completa']).toContain(await estadoFicha(page.request, fichaId));
    // Ya no está pendiente: queda como confirmación «Sincronizada» y el contador en 0.
    await expect(page.locator('div', { hasText: marca }).getByText('Sincronizada').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sincronizar todas (0)' })).toBeVisible();
  });

  test('[SM] F3.6 · un corte después de crear la ficha no la duplica al reintentar', async ({ page, context }) => {
    const marca = `Zona idempotencia ${Date.now()}`;
    await abrirFormularioSM(page, marca);
    await context.setOffline(true);
    await guardarSinRedSM(page, false); // en revisión: se sube a mano
    await context.setOffline(false);

    // El primer POST llega al servidor, pero la respuesta «se pierde» en el camino.
    let primera: { fichaId: string; clave: string } | null = null;
    await page.route(POST_SM, async (route) => {
      if (primera) return route.continue();
      const res = await route.fetch();
      primera = {
        fichaId: ((await res.json()) as { fichaId: string }).fichaId,
        clave: route.request().headers()['idempotency-key'],
      };
      await route.abort('connectionreset');
    });
    await page.goto('/espacios/SM/campo/sincronizacion');
    await expect(page.getByText(marca)).toBeVisible();
    await page.getByRole('button', { name: /Sincronizar todas/ }).click();
    await expect.poll(() => primera, { timeout: 30_000 }).not.toBeNull();
    await expect(page.getByText(marca)).toBeVisible(); // sigue en el dispositivo, con su error

    const [reintento] = await Promise.all([
      page.waitForResponse((r) => esPost(r.request(), POST_SM)),
      page.getByRole('button', { name: /Sincronizar todas/ }).click(),
    ]);
    expect(reintento.request().headers()['idempotency-key']).toBe(primera!.clave);
    expect(((await reintento.json()) as { fichaId: string }).fichaId).toBe(primera!.fichaId);
    // Ya no está pendiente: queda como confirmación «Sincronizada» y el contador en 0.
    await expect(page.locator('div', { hasText: marca }).getByText('Sincronizada').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sincronizar todas (0)' })).toBeVisible();
  });
});

test.describe('[CV] F3 · cadena sin conexión', () => {
  test.beforeEach(async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'CV');
  });

  async function abrirCadena(page: Page, marca: string) {
    const proyecto = await proyectoE2E(page.request, 'CV');
    const ca = new URLSearchParams({
      proyectoId: proyecto.id,
      caFecha: HOY,
      caTemperatura: '18',
      caPresion: '750',
      caHumedad: '40',
      caClima: 'Soleado',
      caSupervisorCeneris: 'Supervisor E2E',
    });
    await page.goto(`/espacios/CV/campo/iluminacion?${ca}`);
    await page.getByPlaceholder('Área o ubicación evaluada').fill(marca);
  }

  test('[CV] F3.1–F3.5 · sin red se fuerza borrador, queda en el dispositivo y sube sola al volver', async ({ page, context }) => {
    const marca = `Chancado offline ${Date.now()}`;
    await abrirCadena(page, marca);
    const posts = contarPosts(page, POST_CV);

    await context.setOffline(true);
    // Aunque pulse «Pasar a revisión», sin red solo puede quedar como borrador.
    await page.getByRole('button', { name: 'PASAR A REVISIÓN' }).click();
    await page.waitForTimeout(1_500);
    expect(posts, 'sin red no sale ningún POST').toHaveLength(0);

    await context.setOffline(false);
    const subida = await subidaAceptada(page, POST_CV, () => page.goto('/espacios/CV/cadenas?tab=seguimiento'));
    const cuerpo = subida.request().postDataJSON() as { accion: string; fichaId?: string; puestoEvaluado?: string };
    expect(cuerpo.accion).toBe('borrador');
    expect(cuerpo.puestoEvaluado).toBe(marca);
    expect(cuerpo.fichaId, 'el id local no viaja al servidor').toBeUndefined();
    expect(subida.request().headers()['idempotency-key']).toMatch(/^local-.*:ficha$/);
    const { fichaId } = (await subida.json()) as { fichaId: string };
    await page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().endsWith(`/fichas/${fichaId}/marcar-origen-offline`));
    expect(await estadoFicha(page.request, fichaId)).toBe('borrador');
  });

  test('[CV] F3.6 · un corte después de crear la cadena no la duplica al reintentar', async ({ page, context }) => {
    const marca = `Chancado idempotencia ${Date.now()}`;
    await abrirCadena(page, marca);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'GUARDAR BORRADOR' }).click();
    await page.waitForTimeout(1_500);

    let primera: { fichaId: string; clave: string } | null = null;
    await page.route(POST_CV, async (route) => {
      if (primera) return route.continue();
      const res = await route.fetch();
      primera = {
        fichaId: ((await res.json()) as { fichaId: string }).fichaId,
        clave: route.request().headers()['idempotency-key'],
      };
      await route.abort('connectionreset');
    });
    await context.setOffline(false);
    await page.goto('/espacios/CV/cadenas?tab=seguimiento');
    await expect.poll(() => primera, { timeout: 45_000 }).not.toBeNull();

    // Reintento a mano desde Seguimiento › Sincronización.
    await page.goto('/espacios/CV/cadenas?tab=seguimiento&vista=sincronizacion');
    const [reintento] = await Promise.all([
      page.waitForResponse((r) => esPost(r.request(), POST_CV), { timeout: 45_000 }),
      page.getByRole('button', { name: /Subir|Sincronizar/ }).first().click(),
    ]);
    expect(reintento.request().headers()['idempotency-key']).toBe(primera!.clave);
    expect(((await reintento.json()) as { fichaId: string }).fichaId).toBe(primera!.fichaId);
  });
});
