/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-250 · SS-12 · CP-306 (DEF-36) en pantalla: al crear un rol propio a partir de
 * Administrador o Líder, el panel de roles del espacio ofrece a la vez campo:gases_configurar
 * y campo:umbrales_editar (este último no habilita nada).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss12-roles-ui.cjs <url-front> <DATABASE_URL> <carpeta-evidencias>
 *
 * Usa el administrador más reciente qa-ss12-ui-admin-* (de qa-ss12-ui.cjs) y le pone una clave nueva.
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const postgres = req('postgres');
const bcrypt = req('bcrypt');
const [FRONT, DB, OUT] = process.argv.slice(2);
if (!/localhost|127\.0\.0\.1/.test(DB) || !/ss12/.test(DB)) throw new Error('Solo base local desechable ss12.');

(async () => {
  const sql = postgres(DB, { max: 1, onnotice: () => {} });
  const [u] = await sql`SELECT u.id, u.email, p.codigo FROM usuarios u JOIN programas p ON p.id = u.programa_id
                        WHERE u.email LIKE 'qa-ss12-ui-admin-%' ORDER BY u.created_at DESC LIMIT 1`;
  const clave = 'QaSs12Rol!' + Date.now();
  await sql`UPDATE usuarios SET password_hash = ${await bcrypt.hash(clave, 10)} WHERE id = ${u.id}`;
  await sql.end();
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(u.email);
  await page.locator('input[type="password"]').fill(clave);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 30_000 });
  await page.goto(`${FRONT}/espacios/${u.codigo}/admin/usuarios`, { waitUntil: 'networkidle' });
  // next dev compila la ruta en la primera visita: se espera el texto del panel de roles.
  await page.screenshot({ path: path.join(OUT, '_roles_carga.png') });
  await page.getByText('Crea variantes de los roles').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1500);
  const resultado = {};
  // Administrador no es plantilla de roles propios; Líder de Proyecto sí y trae los dos permisos.
  for (const base of ['Líder de Proyecto']) {
    const sel = page.locator('select').filter({ has: page.locator('option', { hasText: base }) }).first();
    await sel.selectOption({ label: base });
    await page.waitForTimeout(800);
    const etiquetas = await page.locator('label:has(input[type="checkbox"])').allInnerTexts();
    resultado[base] = etiquetas.filter((t) => /gases|umbral/i.test(t)).map((t) => t.trim());
    const ancla = page.getByText(/umbrales_editar/).first();
    if (await ancla.count()) await ancla.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, `EV-CP-306-C_panel_roles_${base.startsWith('Adm') ? 'admin' : 'lider'}.png`), fullPage: true });
  }
  console.log(JSON.stringify(resultado));
  fs.writeFileSync(path.join(OUT, 'EV-CP-306-C_panel_roles.json'), JSON.stringify(resultado, null, 2));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
