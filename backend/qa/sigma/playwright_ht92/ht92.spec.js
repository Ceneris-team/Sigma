// SIG-817 · HT-92: justificaciones de alarma en la pantalla y por HTTP real.
// Los datos salen de sembrar.cjs; la clave de prueba, de QA_HT92_CLAVE.
//
//   CP-097 · crear, editar y borrar desde «Registro de la jornada», y que persista.
//   CP-098 · si la alarma deja de existir con la pantalla abierta, Guardar avisa y no guarda.
//   CP-099 · HTTP real: 400 sin alarma o con la de otro espacio, 403 sin gases_configurar.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const requerir = createRequire(path.join(backend, 'package.json'));
requerir('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const sql = requerir('postgres')(process.env.DATABASE_URL, { max: 1, onnotice() {} });

const CLAVE = process.env.QA_HT92_CLAVE;
const SALIDA = process.env.QA_HT92_SALIDA;
const EQUIPO = 'QA-HT92-01';
const DIA = '2026-08-24';
const API = '/api/monitoreo/analisis-datos/alarmas/justificaciones';
const PANTALLA = `/espacios/QA92A/analisis-datos?equipo=${EQUIPO}&gas=O2&desde=${DIA}&hasta=${DIA}&tab=registro`;
const NO_EXISTE = 'La alarma indicada no existe. Recarga las alarmas de la jornada.';

test.afterAll(async () => {
  await sql.end();
});

async function entrar(page, email) {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  // Tras el login la app no respeta ?next=: se navega a mano.
  await page.goto(PANTALLA);
  await expect(page.getByRole('tabpanel', { name: 'Registro de la jornada' })).toBeVisible({ timeout: 30_000 });
}

const programa = async (codigo) => (await sql`SELECT id FROM programas WHERE codigo = ${codigo}`)[0].id;
const notas = async (codigo = 'QA92A') =>
  sql`SELECT texto, to_char(inicio, 'HH24:MI:SS') AS hora FROM gas_alarma_justificaciones
      WHERE programa_id = ${await programa(codigo)} ORDER BY inicio`;
const alarma = (page, hora) =>
  page.getByRole('tabpanel', { name: 'Registro de la jornada' }).locator('div.border-t').locator('..').filter({ hasText: `De ${hora}` });

const clave = (inicio) => ({ equipo: EQUIPO, gas: 'O2', nivel: 'baja', sentido: 'bajo', inicio, texto: 'Nota HTTP' });
const put = (page, cuerpo, espacio = 'QA92A') =>
  page.request.put(API, { data: cuerpo, headers: { 'X-Programa': espacio } });

test.describe.serial('HT-92 · justificaciones de alarma', () => {
  test('CP-097 · crear, editar y borrar la justificación desde la pantalla; persiste al recargar', async ({ page }) => {
    await entrar(page, 'admin.a@qa92.test');
    const primera = alarma(page, '10:07:14');
    await expect(primera.getByRole('button', { name: /Justificar esta alarma/ })).toBeVisible();
    await primera.getByRole('button', { name: /Justificar esta alarma/ }).click();
    await primera.getByLabel('Por qué se dio esta alarma').fill('Ingreso al espacio confinado sin ventilar');
    await primera.getByRole('button', { name: 'Guardar' }).click();
    await expect(primera.getByText('Ingreso al espacio confinado sin ventilar')).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-097_justificacion-guardada.png`, fullPage: true });
    expect(await notas()).toEqual([{ texto: 'Ingreso al espacio confinado sin ventilar', hora: '10:07:14' }]);

    await page.reload();
    await expect(alarma(page, '10:07:14').getByText('Ingreso al espacio confinado sin ventilar')).toBeVisible({ timeout: 30_000 });

    const tras = alarma(page, '10:07:14');
    await tras.getByTitle('Editar la justificación de esta alarma').click();
    await tras.getByLabel('Por qué se dio esta alarma').fill('Ingreso al espacio confinado; se ventiló 5 min');
    await tras.getByRole('button', { name: 'Guardar' }).click();
    await expect(tras.getByText('Ingreso al espacio confinado; se ventiló 5 min')).toBeVisible();
    expect(await notas()).toEqual([{ texto: 'Ingreso al espacio confinado; se ventiló 5 min', hora: '10:07:14' }]);
    await page.screenshot({ path: `${SALIDA}/EV-CP-097_justificacion-editada.png`, fullPage: true });

    await tras.getByTitle('Editar la justificación de esta alarma').click();
    await tras.getByRole('button', { name: 'Borrar' }).click();
    await expect(tras.getByRole('button', { name: /Justificar esta alarma/ })).toBeVisible();
    expect(await notas()).toEqual([]);
  });

  test('CP-098 · si la alarma deja de existir con la pantalla abierta, Guardar muestra el error y no guarda', async ({ page }) => {
    await entrar(page, 'admin.a@qa92.test');
    const segunda = alarma(page, '10:30:00');
    await segunda.getByRole('button', { name: /Justificar esta alarma/ }).click();
    await segunda.getByLabel('Por qué se dio esta alarma').fill('Nota sobre una alarma que ya no existe');
    // Otra persona corrige el archivo: las lecturas de la caída vuelven a 20.4 %vol.
    const p = await programa('QA92A');
    await sql`UPDATE gas_lecturas SET valor = 20.4 WHERE programa_id = ${p} AND equipo = ${EQUIPO}
              AND fecha_local BETWEEN ${`${DIA} 10:30:00`}::text::timestamp AND ${`${DIA} 10:30:10`}::text::timestamp`;
    await segunda.getByRole('button', { name: 'Guardar' }).click();
    await expect(segunda.getByText(NO_EXISTE)).toBeVisible();
    await expect(segunda.getByLabel('Por qué se dio esta alarma')).toHaveValue('Nota sobre una alarma que ya no existe');
    await page.screenshot({ path: `${SALIDA}/EV-CP-098_error-alarma-inexistente.png`, fullPage: true });
    expect(await notas()).toEqual([]);
  });

  test('CP-099 · HTTP real: 400 sin alarma o con la de otro espacio; el gabinete recibe 403 y solo lectura', async ({ page, browser }) => {
    await entrar(page, 'admin.a@qa92.test');
    const valida = await put(page, clave(`${DIA}T10:07:14`));
    expect(valida.status()).toBe(200);
    const sinAlarma = await put(page, clave(`${DIA}T10:07:15`));
    expect(sinAlarma.status()).toBe(400);
    expect((await sinAlarma.json()).message).toBe(NO_EXISTE);
    // 10:45:00 es una alarma real, pero de QA92B.
    const deOtro = await put(page, clave(`${DIA}T10:45:00`));
    expect(deOtro.status()).toBe(400);
    const fechaImposible = await put(page, clave('2026-02-30T10:07:14'));
    expect(fechaImposible.status()).toBe(400);
    const nivelInvalido = await put(page, { ...clave(`${DIA}T10:07:14`), nivel: 'media' });
    expect(nivelInvalido.status()).toBe(400);
    expect(await notas()).toEqual([{ texto: 'Nota HTTP', hora: '10:07:14' }]);
    expect(await notas('QA92B')).toEqual([]);

    const contexto = await browser.newContext();
    const gabinete = await contexto.newPage();
    await entrar(gabinete, 'gabinete.a@qa92.test');
    await expect(alarma(gabinete, '10:07:14').getByText('Nota HTTP')).toBeVisible();
    await expect(gabinete.getByRole('button', { name: /Justificar esta alarma/ })).toHaveCount(0);
    await expect(gabinete.getByTitle('Editar la justificación de esta alarma')).toHaveCount(0);
    await gabinete.screenshot({ path: `${SALIDA}/EV-CP-099_gabinete-solo-lectura.png`, fullPage: true });
    const sinPermiso = await put(gabinete, { ...clave(`${DIA}T10:07:14`), texto: 'Intento del gabinete' });
    expect(sinPermiso.status()).toBe(403);
    expect(await notas()).toEqual([{ texto: 'Nota HTTP', hora: '10:07:14' }]);
    await contexto.close();

    const limpieza = await put(page, { ...clave(`${DIA}T10:07:14`), texto: '' });
    expect(limpieza.status()).toBe(200);
    expect(await notas()).toEqual([]);
  });
});

