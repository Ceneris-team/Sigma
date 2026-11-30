/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-250 · SS-12 (SS HU-02) · CP-302: en la pantalla, quien no tiene campo:gases_configurar
 * no ve los controles para editar umbrales ni justificaciones, y Configuración no le carga.
 * Contraste: el administrador sí los ve.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss12-ui.cjs <url-front> <url-api> <DATABASE_URL> <carpeta-evidencias>
 *
 * Base desechable sigma_ss12_cadena (la de qa-ss12-api.mjs). Crea su organización QA-SS12-UI-*,
 * un administrador y un lector (gabinete) qa-ss12-ui-*@sigma.test e importa 20 lecturas con una alarma.
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const postgres = req('postgres');
const bcrypt = req('bcrypt');

const [FRONT, API, DB, OUT] = process.argv.slice(2);
if (!/localhost|127\.0\.0\.1/.test(DB) || !/ss12/.test(DB)) throw new Error('Solo base local desechable ss12.');
const CLAVE = 'QaSs12Ui!' + randomUUID().slice(0, 6);
const EQUIPO = 'CW-QA-SS12-UI';
const resultados = [];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 1, onnotice: () => {} });
  const suf = randomUUID().slice(0, 6).toUpperCase();
  const id = randomUUID();
  const codigo = `QA-SS12-UI-${suf}`;
  await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, 'QA SS12 UI')`;
  await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, 'QA SS12 UI', ${codigo}, true, true)`;
  await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible)
            SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
  const h = await bcrypt.hash(CLAVE, 10);
  const nuevo = async (clave, rol) => {
    const email = `qa-ss12-ui-${clave}-${suf}@sigma.test`.toLowerCase();
    await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
              SELECT id, ${'QA ' + clave}, 'SS12 UI', ${email}, ${h}, ${id} FROM roles WHERE nombre = ${rol}`;
    return email;
  };
  const cuentas = { admin: await nuevo('admin', 'administrador'), lector: await nuevo('lector', 'gabinete') };
  console.log(`Organización ${codigo}. Espera de 61 s por la caché de programas del backend.`);
  await new Promise((r) => setTimeout(r, 61_000));

  // Datos: umbral y lecturas, por la API real, como administrador.
  const lr = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: cuentas.admin, password: CLAVE }) });
  const cookie = lr.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const base = { unidad: 'ppm', limiteInferior: null, limiteSuperior: 0.5, evacuacion: null, holgura: null, stel: null, twa: 0.5, umbralCambio: 0 };
  let r = await fetch(`${API}/monitoreo/analisis-datos/umbrales/SO2`, { method: 'PUT',
    headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(base) });
  console.log('umbral', r.status);
  const csv = 'Time,SO2 (ppm)\r\n' + Array.from({ length: 20 }, (_, i) =>
    `28/10/2026 06:${String(i).padStart(2, '0')}:00,${i >= 5 && i < 10 ? 2.5 : 0.2}`).join('\r\n') + '\r\n';
  const fd = new FormData();
  fd.append('archivo', new Blob([csv], { type: 'text/csv' }), 'qa-ss12-ui.csv');
  fd.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: EQUIPO, registrar: true }]));
  fd.append('confirmarCadencia', 'true');
  r = await fetch(`${API}/monitoreo/analisis-datos/importar`, { method: 'POST', headers: { cookie }, body: fd });
  console.log('importar', r.status);

  const browser = await chromium.launch({ channel: 'msedge' });
  for (const quien of ['lector', 'admin']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await ctx.newPage();
    await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill(cuentas[quien]);
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
    const modulo = `${FRONT}/espacios/${codigo}/analisis-datos`;
    await page.goto(modulo, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    const cuenta = async (loc) => loc.count();
    const v = {
      configurarLimites: await cuenta(page.getByText('Configurar límites')),
      justificar: await cuenta(page.getByRole('button', { name: /^Justificar$/ })),
      editarJustificacion: await cuenta(page.locator('[title^="Editar la justificación"], [title="Editar justificación"]')),
      pestanaConfiguracion: await cuenta(page.getByRole('link', { name: 'Configuración' })),
    };
    await page.screenshot({ path: path.join(OUT, `EV-CP-302-${quien}-modulo.png`), fullPage: true });
    // Aviso «fuera de límite» → Detalle: lista de horas con su justificación.
    const detalle = page.getByRole('button', { name: /^Detalle/ }).first();
    if (await detalle.count()) { await detalle.click().catch(() => {}); await page.waitForTimeout(1500); }
    v.justificarHoras = await cuenta(page.getByRole('button', { name: /^Justificar$/ }));
    v.sinJustificacionTexto = await cuenta(page.getByText('Sin justificación'));
    await page.screenshot({ path: path.join(OUT, `EV-CP-302-${quien}-horas.png`), fullPage: true });
    // Veredicto por jornada → detalle de la jornada (alarmas y su justificación).
    // Pestaña Jornadas: TablaHoras (justificar la hora) y SeguridadJornadas (justificar la alarma).
    await page.getByRole('link', { name: 'Jornadas', exact: true }).first().click();
    // En next dev la primera visita compila la ruta («Rendering…»): se espera la URL.
    await page.waitForURL(/\/analisis-datos\/jornadas/, { timeout: 90_000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);
    v.justificarAlarmas = await cuenta(page.getByRole('button', { name: /^Justificar/ }));
    v.textareas = await cuenta(page.locator('textarea'));
    v.urlJornada = page.url();
    await page.screenshot({ path: path.join(OUT, `EV-CP-302-${quien}-jornada.png`), fullPage: true });
    await page.goto(`${modulo}/configuracion`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    v.avisoSinPermiso = await cuenta(page.getByText(/Esta pantalla es solo para quien configura/));
    v.editarLimites = await cuenta(page.getByRole('button', { name: /Editar límites/ }));
    v.configuracionUrl = page.url();
    await page.screenshot({ path: path.join(OUT, `EV-CP-302-${quien}-configuracion.png`), fullPage: true });
    resultados.push({ quien, ...v });
    console.log(quien, JSON.stringify(v));
    await ctx.close();
  }
  await browser.close();
  await sql.end();
  fs.writeFileSync(path.join(OUT, 'EV-CP-302_ui.json'), JSON.stringify(resultados, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
