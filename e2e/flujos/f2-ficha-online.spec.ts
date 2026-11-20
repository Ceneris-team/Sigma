/**
 * F2 · Ficha de campo en línea (docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md#f2).
 * SM: formulario de iluminación (motor PDF) → borrador o «Guardar y firmar».
 * CV: Cadenas → condiciones ambientales → cadena de iluminación (motor Excel)
 *     → borrador o «Pasar a revisión».
 */
import { test, expect } from '@playwright/test';
import { entrarPorApi, estadoFicha, paso, proyectoE2E, HOY } from '../lib/sigma';

test.describe('[SM] F2 · ficha en línea', () => {
  test.beforeEach(async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'SM');
  });

  async function abrirFormulario(page: import('@playwright/test').Page) {
    const proyecto = await proyectoE2E(page.request, 'SM');
    await paso(page, 'GET', /\/api\/monitoreo\/equipos$/, () =>
      page.goto(`/espacios/SM/campo/iluminacion?proyecto_id=${proyecto.id}`),
    );
    // El luxómetro calibrado del proyecto se elige solo.
    await expect(page.locator('select').filter({ hasText: 'E2E-HT52-LUX-SM' })).toBeVisible();
    await page.locator('input[type="date"]').first().fill(HOY);
  }

  const campo = (page: import('@playwright/test').Page, etiqueta: string) =>
    page.locator(`label:has(> span:text-is("${etiqueta}")) input`);

  test('[SM] F2.1–F2.2 · sin área ni zona «Guardar y firmar» se frena en el navegador', async ({ page }) => {
    await abrirFormulario(page);
    let llamo = false;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/monitoreo/fichas/iluminacion')) llamo = true;
    });
    await page.getByRole('button', { name: 'Guardar y firmar' }).click();
    await expect(page.getByText('El área es obligatoria.')).toBeVisible();
    expect(llamo, 'no debe llegar al API').toBe(false);
  });

  test('[SM] F2.3 · «Guardar borrador» crea la ficha en borrador', async ({ page }) => {
    await abrirFormulario(page);
    await campo(page, 'Área').fill('Taller E2E');
    const res = await paso(page, 'POST', /\/api\/monitoreo\/fichas\/iluminacion$/, () =>
      page.getByRole('button', { name: 'Guardar borrador' }).click(),
    );
    const { fichaId } = (await res.json()) as { fichaId: string };
    expect(await estadoFicha(page.request, fichaId)).toBe('borrador');
  });

  test('[SM] F2.4 · «Guardar y firmar» crea la ficha y abre la pantalla de firmas', async ({ page }) => {
    await abrirFormulario(page);
    await campo(page, 'Área').fill('Taller E2E');
    await campo(page, 'Zona de evaluación').fill('Zona E2E');
    const res = await paso(page, 'POST', /\/api\/monitoreo\/fichas\/iluminacion$/, () =>
      page.getByRole('button', { name: 'Guardar y firmar' }).click(),
    );
    const { fichaId } = (await res.json()) as { fichaId: string };
    await page.waitForURL(new RegExp(`/campo/firmas/${fichaId}$`));
    await expect(page.getByText('Cierre de Ficha y Validación de Campo')).toBeVisible();
  });
});

test.describe('[CV] F2 · cadena en línea', () => {
  test.beforeEach(async ({ page }) => {
    await entrarPorApi(page.request, 'monitorista', 'CV');
  });

  async function abrirCadena(page: import('@playwright/test').Page) {
    await page.goto('/espacios/CV/cadenas');
    await page.getByPlaceholder('Buscar agente...').fill('Iluminación');
    await page.getByRole('button', { name: /Iluminación/ }).click();
    // Condiciones ambientales del día: se piden con el primer agente.
    const modal = page.getByText('Condiciones ambientales').locator('..').locator('..');
    if (await page.getByRole('button', { name: 'Guardar', exact: true }).isVisible().catch(() => false)) {
      const numeros = modal.locator('input[type="number"]');
      await numeros.nth(0).fill('18');
      await numeros.nth(1).fill('750');
      await numeros.nth(2).fill('40');
      const selects = modal.locator('select');
      await selects.nth(0).selectOption('Soleado');
      await selects.nth(1).selectOption({ index: 1 });
      await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    }
    await page.waitForURL(/\/espacios\/CV\/campo\/iluminacion\?/);
    const proyecto = await proyectoE2E(page.request, 'CV');
    expect(new URL(page.url()).searchParams.get('proyectoId')).toBe(proyecto.id);
    await page.getByPlaceholder('Área o ubicación evaluada').fill('Chancado E2E');
  }

  test('[CV] F2.1, F2.3 · «Guardar borrador» crea la cadena en borrador y lleva a Borradores', async ({ page }) => {
    await abrirCadena(page);
    const res = await paso(page, 'POST', /\/api\/monitoreo\/fichas\/polvo$/, () =>
      page.getByRole('button', { name: 'GUARDAR BORRADOR' }).click(),
    );
    const { fichaId } = (await res.json()) as { fichaId: string };
    expect(await estadoFicha(page.request, fichaId)).toBe('borrador');
    await page.waitForURL((u) => u.search.includes(fichaId) || u.pathname.includes('borrador'));
  });

  test('[CV] F2.4 · «Pasar a revisión» deja la cadena en la cola de oficina', async ({ page }) => {
    await abrirCadena(page);
    const res = await paso(page, 'POST', /\/api\/monitoreo\/fichas\/polvo$/, () =>
      page.getByRole('button', { name: 'PASAR A REVISIÓN' }).click(),
    );
    const { fichaId } = (await res.json()) as { fichaId: string };
    expect(await estadoFicha(page.request, fichaId)).toBe('pendiente_oficina');
    await expect(page.getByText('Cadena pasada a revisión')).toBeVisible();
  });
});
