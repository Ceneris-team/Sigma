/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-44 (HU-30 SS) · pantalla /organizaciones del panel de Ceneris (Edge).
 *   CP-237 listado y filtros · CP-243 diálogos y historial · CP-246 indicadores
 *   CP-248 390 px (OBS-106) y administrador sin acceso (OBS-105)
 *
 *   QA_NODE_MODULES=<backend> node qa-ss44-ui.cjs <url-front> <DATABASE_URL admin> <carpeta-evidencias> [api-sin-precios]
 *
 * Corre sobre la base desechable sigma_qa_ss44 (la de qa-ss44-organizaciones.spec.ts),
 * que ya tiene las organizaciones QASS44A..D. Siembra un owner y un
 * administrador qa-ss44-ui-*@sigma.test y el historial de indicadores del
 * escenario calculado a mano. La base se borra entera al cerrar la ronda.
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const { Pool } = req('pg');
const { hash } = req('bcrypt');

const [FRONT, DB, OUT, API_SIN] = process.argv.slice(2);
const CLAVE = 'Qa-Ss44-Ui!2026';
const resultados = [];
const lima = (iso) => new Date(Date.parse(iso + 'Z') + 5 * 3600_000).toISOString();

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const pool = new Pool({ connectionString: DB });
  const q = async (s, p = []) => (await pool.query(s, p)).rows;
  const org = {};
  for (const c of ['QASS44A', 'QASS44B', 'QASS44C', 'QASS44D', 'CV', 'SM', 'MINSUR'])
    org[c] = (await q('SELECT id FROM programas WHERE codigo=$1', [c]))[0].id;
  // Estado de partida de la pantalla: todas activas en estándar, sin suspender.
  await q(`UPDATE organizaciones SET plan='estandar', suspendida_en=NULL, motivo_suspension=NULL, suspendida_por=NULL
            WHERE id = ANY($1)`, [[org.QASS44A, org.QASS44B, org.QASS44C]]);
  // Historial del escenario de CP-244 (los cambios de la pantalla se suman encima).
  await q('DELETE FROM organizaciones_actividad');
  for (const [o, a, p, d] of [
    ['CV', true, 'estandar', '2026-01-10T09:00:00'], ['SM', true, 'basico', '2026-01-10T09:00:00'],
    ['SM', false, 'basico', '2026-08-15T12:00:00'], ['MINSUR', true, 'estandar', '2026-07-05T08:00:00'],
    ['QASS44A', true, 'basico', '2026-03-01T08:00:00'], ['QASS44A', false, 'basico', '2026-10-31T23:59:59'],
    ['QASS44B', true, 'estandar', '2026-01-10T09:00:00'], ['QASS44B', false, 'estandar', '2026-10-05T10:00:00'],
    ['QASS44B', true, 'estandar', '2026-10-20T10:00:00'], ['QASS44C', true, 'estandar', '2026-11-02T10:00:00'],
    ['QASS44D', true, 'estandar', '2026-01-10T09:00:00'],
  ]) await q('INSERT INTO organizaciones_actividad (organizacion_id, activa, plan, desde) VALUES ($1,$2,$3,$4)', [org[o], a, p, lima(d)]);

  const h = await hash(CLAVE, 10);
  const nuevo = async (rol, programa) => {
    const email = `qa-ss44-ui-${rol}-${randomBytes(3).toString('hex')}@sigma.test`;
    await q(`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
             SELECT id, 'QA', 'SS44 UI', $1, $2, $3 FROM roles WHERE nombre=$4`, [email, h, programa, rol]);
    return email;
  };
  const owner = await nuevo('owner', null);
  const adminA = await nuevo('administrador', org.QASS44A);

  const browser = await chromium.launch({ channel: 'msedge' });
  const captura = async (page, nombre, full = true) => {
    await page.screenshot({ path: path.join(OUT, nombre), fullPage: full });
    return nombre;
  };
  const entrar = async (page, email) => {
    await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', email);
    await page.fill('input[placeholder="••••••••"]', CLAVE);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/auth/login') && r.request().method() === 'POST'),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForTimeout(1500);
  };
  const tablaOrg = (page) => page.locator('table', { hasText: 'Último acceso' }).locator('tbody tr');
  const fila = (page, nombre) => tablaOrg(page).filter({ hasText: nombre });
  const abrirPanel = async (page) => {
    await page.goto(`${FRONT}/organizaciones`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Organizaciones' }).waitFor();
    await tablaOrg(page).first().waitFor();
    await page.getByText('Tenants activos').waitFor();
  };
  const listado = (page) => page.waitForResponse((r) => /\/api\/organizaciones(\?|$)/.test(r.url()) && r.request().method() === 'GET');
  const filtrar = async (page, accion) => { await Promise.all([listado(page), accion()]); await page.waitForTimeout(400); };
  const tarjetas = async (page) =>
    page.locator('section[aria-labelledby="titulo-indicadores"]').innerText();

  try {
    // ── CP-237 · listado y filtros (escritorio) ───────────────────────────
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await entrar(p, owner);
    await abrirPanel(p);
    const filas = await tablaOrg(p).count();
    resultados.push({ id: 'UI-01', caso: 'CP-237', que: 'El owner abre /organizaciones: listado e indicadores', filas,
      captura: await captura(p, 'EV-CP-237-A_listado.png') });

    const opcionesPlan = await p.locator('select').nth(0).locator('option').allInnerTexts();
    const opcionesEstado = await p.locator('select').nth(1).locator('option').allInnerTexts();
    resultados.push({ id: 'UI-02', caso: 'CP-237', que: 'Rótulos del filtro de plan y de estado', opcionesPlan, opcionesEstado,
      basicoConTilde: opcionesPlan.includes('Básico') });

    await filtrar(p, () => p.fill('input[placeholder="Buscar por nombre o código"]', 'condor'));
    const busqueda = await tablaOrg(p).allInnerTexts();
    resultados.push({ id: 'UI-03', caso: 'CP-237', que: 'Búsqueda «condor» sin tilde encuentra «QA SS44 Cóndor»',
      filas: busqueda.length, ok: busqueda.length === 1 && busqueda[0].includes('Cóndor'),
      captura: await captura(p, 'EV-CP-237-B_busqueda.png') });

    await filtrar(p, () => p.fill('input[placeholder="Buscar por nombre o código"]', 'qa ss44'));
    await filtrar(p, () => p.locator('select').nth(2).selectOption('demo'));
    const demo = await tablaOrg(p).allInnerTexts();
    resultados.push({ id: 'UI-04', caso: 'CP-237', que: 'Texto + «Solo demos» deja solo el demo',
      filas: demo.length, ok: demo.length === 1 && demo[0].includes('Demo'),
      captura: await captura(p, 'EV-CP-237-C_filtro_demo.png') });
    await filtrar(p, () => p.locator('select').nth(2).selectOption(''));
    await filtrar(p, () => p.locator('select').nth(1).selectOption('suspendido'));
    const vacio = await p.locator('main').innerText();
    resultados.push({ id: 'UI-05', caso: 'CP-237', que: 'Combinación sin resultados muestra el aviso y «limpiar filtros»',
      ok: /Limpiar|limpiar/.test(vacio), captura: await captura(p, 'EV-CP-237-D_sin_resultados.png') });
    await filtrar(p, () => p.locator('select').nth(1).selectOption(''));

    // ── CP-246 · indicadores ──────────────────────────────────────────────
    const ind = await tarjetas(p);
    resultados.push({ id: 'UI-06', caso: 'CP-246', que: 'Tarjetas de tenants activos, MRR y churn con los valores del escenario',
      texto: ind.replace(/\s+/g, ' ').slice(0, 600),
      ok: /Tenants activos\s*4/i.test(ind) && /1[\s.,]?200/.test(ind) && /25/.test(ind),
      captura: await captura(p, 'EV-CP-246-A_indicadores.png') });

    // ── CP-243 · diálogos con motivo e historial ──────────────────────────
    await fila(p, 'QA SS44 Alfa').getByRole('button', { name: 'Cambiar plan' }).click();
    const dlg = p.getByRole('dialog');
    await dlg.waitFor();
    const enviar = dlg.getByRole('button', { name: 'Cambiar', exact: true });
    await dlg.locator('textarea').fill('abc');
    const deshabilitadoCorto = await enviar.isDisabled();
    const opcionesDialogo = await dlg.locator('select option').allInnerTexts();
    await dlg.locator('select').selectOption('profesional');
    await dlg.locator('textarea').fill('QA SS44 UI: sube a profesional');
    await captura(p, 'EV-CP-243-A_dialogo_plan.png', false);
    await enviar.click();
    await p.waitForTimeout(1500);
    const filaPlan = await fila(p, 'QA SS44 Alfa').innerText();
    resultados.push({ id: 'UI-07', caso: 'CP-243', que: 'Cambiar plan: motivo corto no deja enviar; con motivo el plan cambia',
      deshabilitadoCorto, opcionesDialogo, fila: filaPlan.replace(/\s+/g, ' '),
      ok: deshabilitadoCorto && /Profesional/.test(filaPlan), captura: await captura(p, 'EV-CP-243-B_plan_cambiado.png') });
    const indPlan = await tarjetas(p);
    resultados.push({ id: 'UI-08', caso: 'CP-246', que: 'Plan sin precio: el MRR avisa que no suma «Profesional»',
      ok: /No suma Profesional/.test(indPlan), texto: indPlan.replace(/\s+/g, ' ').slice(0, 400),
      captura: await captura(p, 'EV-CP-246-B_plan_sin_precio.png') });

    await fila(p, 'QA SS44 Alfa').getByRole('button', { name: 'Suspender' }).click();
    await dlg.waitFor();
    await dlg.locator('textarea').fill('QA SS44 UI: impago');
    await captura(p, 'EV-CP-243-C_dialogo_suspender.png', false);
    await dlg.getByRole('button', { name: 'Suspender', exact: true }).click();
    await p.waitForTimeout(1500);
    const filaSusp = await fila(p, 'QA SS44 Alfa').innerText();
    resultados.push({ id: 'UI-09', caso: 'CP-243', que: 'Suspender: la fila pasa a «Suspendida» con su motivo y ofrece «Reactivar»',
      fila: filaSusp.replace(/\s+/g, ' '), ok: /Suspendida/.test(filaSusp) && /impago/.test(filaSusp) && /Reactivar/.test(filaSusp),
      captura: await captura(p, 'EV-CP-243-D_suspendida.png') });

    await fila(p, 'QA SS44 Alfa').getByRole('button', { name: 'Historial' }).click();
    await dlg.waitFor();
    await p.waitForTimeout(800);
    const hist = await dlg.innerText();
    resultados.push({ id: 'UI-10', caso: 'CP-243', que: 'Historial: suspensión y cambio de plan, con motivo y autor',
      texto: hist.replace(/\s+/g, ' ').replace(/qa-ss44-ui-[^ ]+@sigma\.test/g, '<owner>').slice(0, 500),
      ok: /impago/.test(hist) && /profesional/i.test(hist), captura: await captura(p, 'EV-CP-243-E_historial.png', false) });
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    const escapeCierra = (await p.getByRole('dialog').count()) === 0;
    resultados.push({ id: 'UI-10b', caso: 'CP-248', que: 'Accesibilidad: la tecla Escape cierra el historial', escapeCierra });
    if (!escapeCierra) await dlg.getByRole('button', { name: 'Cerrar' }).click();
    await p.waitForTimeout(400);

    await fila(p, 'QA SS44 Alfa').getByRole('button', { name: 'Reactivar' }).click();
    await dlg.waitFor();
    await dlg.locator('textarea').fill('QA SS44 UI: pago recibido');
    await dlg.getByRole('button', { name: 'Reactivar', exact: true }).click();
    await p.waitForTimeout(1500);
    const filaReac = await fila(p, 'QA SS44 Alfa').innerText();
    resultados.push({ id: 'UI-11', caso: 'CP-243', que: 'Reactivar: vuelve a «Activa» y ofrece «Suspender»',
      fila: filaReac.replace(/\s+/g, ' '), ok: /Activa/.test(filaReac) && /Suspender/.test(filaReac),
      captura: await captura(p, 'EV-CP-243-F_reactivada.png') });

    // ── CP-246 · sin precios (respuesta real de la API sin precios) ───────
    if (API_SIN) {
      await p.route('**/api/organizaciones/indicadores*', async (route) => {
        const u = new URL(route.request().url());
        const r = await fetch(`${API_SIN}/organizaciones/indicadores${u.search}`, {
          headers: { cookie: route.request().headers()['cookie'] ?? '' },
        });
        await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
      });
      await abrirPanel(p);
      const sin = await tarjetas(p);
      resultados.push({ id: 'UI-12', caso: 'CP-246', que: 'Sin precios: MRR «—» y aviso (respuesta real de la API sin precios)',
        texto: sin.replace(/\s+/g, ' ').slice(0, 400), ok: /MRR\s*—/.test(sin),
        captura: await captura(p, 'EV-CP-246-C_sin_precios.png') });
      await p.unroute('**/api/organizaciones/indicadores*');
    }

    // ── CP-248 · 390 px y administrador ───────────────────────────────────
    const m = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    await entrar(m, owner);
    await abrirPanel(m);
    const medida = await m.evaluate(() => {
      const acc = [...document.querySelectorAll('[aria-label^="Acciones de"]')][0]?.getBoundingClientRect();
      return { anchoVentana: innerWidth, anchoDocumento: document.documentElement.scrollWidth,
        accionesDerecha: acc ? Math.round(acc.right) : null };
    });
    resultados.push({ id: 'UI-13', caso: 'CP-248', que: 'A 390 px: desborde horizontal y acciones fuera de la pantalla (OBS-106)',
      ...medida, desborde: medida.anchoDocumento - medida.anchoVentana,
      captura: await captura(m, 'EV-CP-248-A_390px.png') });

    const a = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await entrar(a, adminA);
    await a.goto(`${FRONT}/organizaciones`, { waitUntil: 'networkidle' });
    await a.waitForTimeout(1500);
    const txt = await a.locator('main').innerText().catch(() => a.locator('body').innerText());
    resultados.push({ id: 'UI-14', caso: 'CP-248', que: 'Un administrador abre /organizaciones (OBS-105)',
      url: new URL(a.url()).pathname, texto: txt.replace(/\s+/g, ' ').slice(0, 300),
      sinDatos: !/QA SS44/.test(txt), captura: await captura(a, 'EV-CP-248-B_administrador.png') });
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(OUT, 'ui-ss44.json'), JSON.stringify({ front: FRONT, resultados }, null, 2));
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  fs.writeFileSync(path.join(OUT, 'ui-ss44.json'), JSON.stringify({ front: FRONT, resultados, error: String(e) }, null, 2));
  process.exit(1);
});
