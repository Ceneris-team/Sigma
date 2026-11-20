/**
 * San Martín · F5 firma, F4 aprobación u observación y F6 PDF
 * (docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md#f4, #f5, #f6).
 *
 * La ficha de partida se crea por API (F2 ya la prueba por pantalla); cada
 * paso del flujo bajo prueba se hace por la pantalla y se comprueba contra el
 * endpoint del diagrama.
 */
import { test, expect, type Page } from '@playwright/test';
import { actor, entrarPorApi, estadoFicha, fichaIluminacionSM, paso, proyectoE2E, salir } from '../lib/sigma';
import { pngFirma } from '../lib/firma';

/** F5 por pantalla: firma del Jefe SSOMAC, guardar y enviar a Informes. */
async function firmarYEnviar(page: Page, fichaId: string) {
  await paso(page, 'GET', new RegExp(`/api/monitoreo/fichas/${fichaId}/firmas/contexto$`), () =>
    page.goto(`/espacios/SM/campo/firmas/${fichaId}`),
  );
  await page.locator('input[type="file"]').nth(1).setInputFiles({
    name: 'firma-ssomac.png',
    mimeType: 'image/png',
    buffer: await pngFirma(page),
  });
  await paso(page, 'POST', new RegExp(`/api/monitoreo/fichas/${fichaId}/firmas$`), () =>
    page.getByRole('button', { name: 'Guardar firmas' }).click(),
  );
  await expect(page.getByText('Ficha completa')).toBeVisible();
  await paso(page, 'POST', new RegExp(`/api/monitoreo/fichas/${fichaId}/enviar-a-informes$`), () =>
    page.getByRole('button', { name: 'Enviar a Informes' }).click(),
  );
  await page.waitForURL(/\/espacios\/SM\/informes/);
}

/** F4.1–F4.2: el supervisor abre la ficha desde Informes, con su PDF. */
async function abrirRevision(page: Page, fichaId: string) {
  const proyecto = await proyectoE2E(page.request, 'SM');
  await page.goto(`/espacios/SM/informes?proyecto_id=${proyecto.id}`);
  await page.locator('button', { hasText: 'Iluminación' }).first().click();
  const fila = page.locator('tr', { has: page.locator(`a[href*="${fichaId}"]`) });
  await paso(page, 'GET', new RegExp(`/api/monitoreo/fichas/${fichaId}/ficha-campo/pdf$`), () =>
    fila.locator('button[title^="Ver la ficha de campo en PDF"]').click(),
  );
  await expect(page.getByText('Iluminación — E2E HT-52 SM')).toBeVisible();
}

test.describe('[SM] F5 · firma de la ficha', () => {
  test('[SM] F5.1–F5.3 · firmar y enviar a Informes deja la ficha pendiente de revisión', async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
    const fichaId = await fichaIluminacionSM(page.request);
    expect(await estadoFicha(page.request, fichaId)).toBe('borrador');
    await firmarYEnviar(page, fichaId);
    expect(await estadoFicha(page.request, fichaId)).toBe('completa');
    const firmas = (await (await page.request.get(`/api/monitoreo/fichas/${fichaId}/firmas`)).json()) as unknown[];
    expect(JSON.stringify(firmas)).toMatch(/cliente|ssomac/i);
  });

  test('[SM] F5.4 · con datos obligatorios vacíos la firma se guarda pero la ficha sigue en Borradores', async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
    // Ficha a medias: sin resultados, puestos ni luminarias.
    const fichaId = await fichaIluminacionSM(page.request, { incompleta: true });
    await page.goto(`/espacios/SM/campo/firmas/${fichaId}`);
    await paso(page, 'POST', new RegExp(`/api/monitoreo/fichas/${fichaId}/firmas$`), () =>
      page.getByRole('button', { name: 'Guardar firmas' }).click(),
    );
    await expect(page.getByText('Firma guardada — ficha en Borradores')).toBeVisible();
    await expect(page.getByText('Resultados de la medición')).toBeVisible();
    expect(await estadoFicha(page.request, fichaId)).toBe('borrador');
  });
});

test.describe('[SM] F4 · aprobación u observación', () => {
  let fichaId: string;

  test.beforeEach(async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
    fichaId = await fichaIluminacionSM(page.request);
    await firmarYEnviar(page, fichaId);
    await salir(page.request);
  });

  test('[SM] F4.1–F4.5 · el supervisor observa, el monitorista reenvía y el supervisor aprueba', async ({ browser }, info) => {
    const sup = await actor(browser, 'supervisor', 'SM', info);
    await abrirRevision(sup.page, fichaId);
    await sup.page.getByRole('button', { name: /Observar/ }).click();
    await sup.page.locator('textarea').last().fill('E2E: falta la foto del luxómetro en el punto P1.');
    await paso(sup.page, 'PATCH', new RegExp(`/api/monitoreo/fichas/${fichaId}/observar$`), () =>
      sup.page.getByRole('button', { name: 'Confirmar observación' }).click(),
    );
    expect(await estadoFicha(sup.page.request, fichaId)).toBe('observado');

    // El monitorista, en su propio dispositivo, ve la observación y reenvía.
    const mon = await actor(browser, 'monitorista', 'SM', info);
    await mon.page.goto('/espacios/SM/campo/seguimiento?vista=observadas');
    await expect(mon.page.getByText('falta la foto del luxómetro').first()).toBeVisible();
    // La tarjeta de ESTA ficha: la que enlaza su PDF (la más interna que lo contiene).
    const tarjeta = mon.page
      .locator('div', { has: mon.page.locator(`a[href*="${fichaId}"]`) })
      .filter({ has: mon.page.getByRole('button', { name: 'Reenviar' }) });
    mon.page.once('dialog', (d) => void d.accept());
    await paso(mon.page, 'PATCH', new RegExp(`/api/monitoreo/fichas/${fichaId}/enviar-revision$`), () =>
      tarjeta.last().getByRole('button', { name: 'Reenviar' }).click(),
    );
    expect(await estadoFicha(mon.page.request, fichaId)).toBe('completa');
    await mon.cerrar();

    await abrirRevision(sup.page, fichaId);
    await paso(sup.page, 'PATCH', new RegExp(`/api/monitoreo/fichas/${fichaId}/aprobar$`), () =>
      sup.page.getByRole('button', { name: '✓ Aprobar ficha' }).click(),
    );
    expect(await estadoFicha(sup.page.request, fichaId)).toBe('aprobada');
    await sup.cerrar();
  });

  test('[SM] F4.6 · el monitorista no puede aprobar su propia ficha (403)', async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
    expect((await page.request.patch(`/api/monitoreo/fichas/${fichaId}/aprobar`)).status()).toBe(403);
    expect((await page.request.patch(`/api/monitoreo/fichas/${fichaId}/observar`, { data: { comentario: 'x' } })).status()).toBe(403);
    expect(await estadoFicha(page.request, fichaId)).toBe('completa');
  });
});

test.describe('[SM] F6 · PDF de la ficha de campo', () => {
  test('[SM] F6.1–F6.3 · el PDF se genera para la ficha y exige sesión', async ({ page, browser }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
    const fichaId = await fichaIluminacionSM(page.request);
    await firmarYEnviar(page, fichaId);
    const sup = await actor(browser, 'supervisor', 'SM', test.info());
    await abrirRevision(sup.page, fichaId);
    const pdf = await sup.page.request.get(`/api/monitoreo/fichas/${fichaId}/ficha-campo/pdf`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    const cuerpo = await pdf.body();
    expect(cuerpo.subarray(0, 5).toString()).toBe('%PDF-');
    expect(cuerpo.length).toBeGreaterThan(5_000);

    // Sin sesión, nada.
    const anonimo = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    expect((await anonimo.request.get(`/api/monitoreo/fichas/${fichaId}/ficha-campo/pdf`)).status()).toBe(401);
    await anonimo.close();
    await sup.cerrar();
  });
});
