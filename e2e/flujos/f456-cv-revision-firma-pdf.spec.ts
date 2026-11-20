/**
 * Cerro Verde · F4 revisión de la cadena, F5 firma final y F6 exportación
 * (docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md#f4, #f5, #f6).
 *
 * En CV la cadena la completa oficina («Por completar» → GENERAR REPORTE), la
 * aprueba gabinete en «Revisión» y la firma el aprobador firmante, que es
 * quien exporta el formato oficial (Excel o PDF).
 */
import { test, expect, type Page } from '@playwright/test';
import { actor, cadenaIluminacionCV, entrarPorApi, estadoFicha, paso } from '../lib/sigma';

async function codigoCadena(page: Page, fichaId: string): Promise<string> {
  const f = (await (await page.request.get(`/api/monitoreo/fichas/${fichaId}`)).json()) as {
    codigoCadena?: string;
    ficha?: { codigoCadena?: string };
  };
  const codigo = f.codigoCadena ?? f.ficha?.codigoCadena;
  expect(codigo, 'la cadena tiene código').toBeTruthy();
  return codigo!;
}

/** Cadena aprobada lista para F5/F6: el monitorista la genera y el supervisor la aprueba (API). */
async function cadenaAprobada(page: Page): Promise<string> {
  await entrarPorApi(page.request, 'monitorista', 'CV');
  const fichaId = await cadenaIluminacionCV(page.request, 'generar');
  await entrarPorApi(page.request, 'supervisor', 'CV');
  expect((await page.request.patch(`/api/monitoreo/fichas/${fichaId}/aprobar`)).status()).toBe(200);
  expect(await estadoFicha(page.request, fichaId)).toBe('aprobada');
  return fichaId;
}

test.describe('[CV] F4 · revisión de la cadena', () => {
  let fichaId: string;

  test.beforeEach(async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'CV');
    fichaId = await cadenaIluminacionCV(page.request, 'pasar_revision');
    expect(await estadoFicha(page.request, fichaId)).toBe('pendiente_oficina');
  });

  test('[CV] F4.1, F4.2, F4.5 · oficina completa y genera el reporte; gabinete la abre y aprueba la cadena', async ({ browser }, info) => {
    const sup = await actor(browser, 'supervisor', 'CV', info);
    const codigo = await codigoCadena(sup.page, fichaId);

    await sup.page.goto('/espacios/CV/cadenas?tab=seguimiento&vista=por-completar');
    const fila = sup.page.locator('tr', { hasText: codigo });
    await fila.getByRole('button', { name: 'Completar' }).click();
    await sup.page.waitForURL(new RegExp(`ficha_id=${fichaId}`));
    await paso(sup.page, 'POST', /\/api\/monitoreo\/fichas\/polvo$/, () =>
      sup.page.getByRole('button', { name: 'GENERAR REPORTE' }).click(),
    );
    await expect(sup.page.getByText('Reporte generado')).toBeVisible();
    expect(await estadoFicha(sup.page.request, fichaId)).toBe('completa');

    await sup.page.goto('/espacios/CV/cadenas?tab=revision');
    await sup.page.locator(`a[href*="ficha_id=${fichaId}"]`, { hasText: 'Revisar' }).click();
    await sup.page.waitForURL(/modo=revision/);
    await paso(sup.page, 'PATCH', new RegExp(`/api/monitoreo/fichas/${fichaId}/aprobar$`), () =>
      sup.page.getByRole('button', { name: 'APROBAR CADENA' }).click(),
    );
    await expect(sup.page.getByText('Cadena aprobada').first()).toBeVisible();
    expect(await estadoFicha(sup.page.request, fichaId)).toBe('aprobada');
    await sup.cerrar();
  });

  test('[CV] F4.3 · gabinete puede observar la cadena con un motivo', async ({ browser }, info) => {
    // OBS-HT52-01: el panel «Revisión» dice «apruébelas u obsérvelas con un
    // motivo», pero la pantalla de revisión de CV solo ofrece EDITAR y APROBAR
    // CADENA; el endpoint PATCH /observar existe y ninguna pantalla de CV lo usa.
    // Defecto abierto: cuando exista el control, esta prueba pasará y hay que
    // quitar el test.fail.
    test.fail(true, 'OBS-HT52-01: CV no tiene control para observar la cadena');
    const sup = await actor(browser, 'supervisor', 'CV', info);
    // Oficina completa la cadena (F4.2 ya se prueba por pantalla en el escenario anterior).
    await cadenaIluminacionCV(sup.page.request, 'generar', fichaId);
    expect(await estadoFicha(sup.page.request, fichaId)).toBe('completa');
    await sup.page.goto('/espacios/CV/cadenas?tab=revision');
    await sup.page.locator(`a[href*="ficha_id=${fichaId}"]`, { hasText: 'Revisar' }).click();
    await sup.page.waitForURL(/modo=revision/);
    await expect(sup.page.getByRole('button', { name: /OBSERVAR/i })).toBeVisible({ timeout: 5_000 });
    await sup.cerrar();
  });

  test('[CV] F4.6 · el monitorista no puede aprobar ni observar (403)', async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'CV');
    await cadenaIluminacionCV(page.request, 'generar', fichaId);
    expect((await page.request.patch(`/api/monitoreo/fichas/${fichaId}/aprobar`)).status()).toBe(403);
    expect((await page.request.patch(`/api/monitoreo/fichas/${fichaId}/observar`, { data: { comentario: 'x' } })).status()).toBe(403);
    expect(await estadoFicha(page.request, fichaId)).toBe('completa');
  });
});

test.describe('[CV] F5 · firma final del aprobador', () => {
  test('[CV] F5.1–F5.3 · el aprobador firmante firma la cadena aprobada', async ({ page, browser }, info) => {
    const fichaId = await cadenaAprobada(page);
    const codigo = await codigoCadena(page, fichaId);
    const apr = await actor(browser, 'aprobador', 'CV', info);
    await paso(apr.page, 'GET', /\/api\/monitoreo\/fichas\/aprobadas-para-firmar$/, () =>
      apr.page.goto('/espacios/CV/firmar-cadenas'),
    );
    const fila = apr.page.locator('tr', { hasText: codigo });
    await expect(fila.getByText('Sin firmar')).toBeVisible();
    await paso(apr.page, 'PATCH', new RegExp(`/api/monitoreo/fichas/${fichaId}/firma-final$`), () =>
      fila.getByRole('button', { name: 'Firmar' }).click(),
    );
    await expect(fila.getByRole('button', { name: 'Quitar firma' })).toBeVisible();
    await apr.cerrar();
  });

  test('[CV] F5.4 · quien no es aprobador firmante no puede firmar (403)', async ({ page }) => {
    const fichaId = await cadenaAprobada(page);
    // La sesión que queda es la del supervisor: revisa, pero no firma.
    expect((await page.request.patch(`/api/monitoreo/fichas/${fichaId}/firma-final`)).status()).toBe(403);
  });
});

test.describe('[CV] F6 · exportación oficial', () => {
  test('[CV] F6.1–F6.3 · la cadena firmada se exporta en PDF y Excel, y sin sesión no', async ({ page, browser }, info) => {
    const fichaId = await cadenaAprobada(page);
    const codigo = await codigoCadena(page, fichaId);
    const apr = await actor(browser, 'aprobador', 'CV', info);
    expect((await apr.page.request.patch(`/api/monitoreo/fichas/${fichaId}/firma-final`)).status()).toBe(200);
    await apr.page.goto('/espacios/CV/firmar-cadenas');
    const fila = apr.page.locator('tr', { hasText: codigo });

    const pdf = await paso(apr.page, 'GET', new RegExp(`/api/monitoreo/fichas/${fichaId}/export/iluminacion-cv-pdf$`), () =>
      fila.getByRole('button', { name: 'PDF' }).click(),
    );
    const cuerpoPdf = await pdf.body();
    expect(cuerpoPdf.subarray(0, 5).toString()).toBe('%PDF-');

    const xlsx = await paso(apr.page, 'GET', new RegExp(`/api/monitoreo/fichas/${fichaId}/export/iluminacion-cv-excel$`), () =>
      fila.getByRole('button', { name: 'Excel' }).click(),
    );
    const cuerpoXlsx = await xlsx.body();
    expect(cuerpoXlsx.subarray(0, 2).toString()).toBe('PK'); // .xlsx es un zip

    const anonimo = await browser.newContext({ baseURL: info.project.use.baseURL });
    expect((await anonimo.request.get(`/api/monitoreo/fichas/${fichaId}/export/iluminacion-cv-pdf`)).status()).toBe(401);
    await anonimo.close();
    await apr.cerrar();
  });
});
