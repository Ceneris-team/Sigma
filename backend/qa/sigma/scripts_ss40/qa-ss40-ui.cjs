/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-40 (HU-27 SS) · CP-231: la pantalla de login muestra el fallo, el
 * bloqueo y el límite por IP, en escritorio y a 390 px (Edge).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss40-ui.cjs <url-front> <DATABASE_URL> <carpeta-evidencias>
 *
 * Siembra usuarios desechables qa-ss40-ui-*@sigma.test y los borra al final.
 * Usa el node_modules del backend (playwright, pg, bcrypt).
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const { Pool } = req('pg');
const { hash } = req('bcrypt');

const [FRONT, DB, OUT] = process.argv.slice(2);
const CLAVE = 'Qa-Ss40-Correcta!2026';
const MAL = 'Qa-Ss40-Incorrecta!0';
const resultados = [];


// Ronda 3: el front de :3000 reenvía /api a otra API; se desvía a la API validada.
async function desviar(page) {
  const api = process.env.QA_SS40_API_DIRECTA;
  if (!api) return page;
  await page.route(FRONT + '/api/**', async (route) => {
    const u = new URL(route.request().url());
    const resp = await route.fetch({ url: api + u.pathname.replace(/^\/api/, '') + u.search });
    await route.fulfill({ response: resp });
  });
  return page;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const pool = new Pool({ connectionString: DB });
  const h = await hash(CLAVE, 12);
  const ids = [];
  const nuevo = async () => {
    const email = `qa-ss40-ui-${randomBytes(4).toString('hex')}@sigma.test`;
    const { rows } = await pool.query(
      `INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash)
       SELECT id, 'QA', 'SS40', $1, $2 FROM roles WHERE nombre = 'supervisor' RETURNING id`, [email, h]);
    ids.push(rows[0].id);
    return email;
  };
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const intentar = async (page, email, clave) => {
      await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
      await page.fill('input[type="email"]', email);
      await page.fill('input[placeholder="••••••••"]', clave);
      const [resp] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/auth/login') && r.request().method() === 'POST'),
        page.click('button[type="submit"]'),
      ]);
      await page.waitForTimeout(500);
      const aviso = (await page.locator('.error-box').textContent({ timeout: 2000 }).catch(() => null))?.trim() ?? null;
      return { status: resp.status(), aviso, url: new URL(page.url()).pathname };
    };
    const captura = async (page, nombre) => {
      await page.screenshot({ path: path.join(OUT, nombre), fullPage: true });
      return nombre;
    };

    const escritorio = await desviar(await browser.newPage({ viewport: { width: 1366, height: 768 } }));
    const u1 = await nuevo();
    const a = await intentar(escritorio, u1, MAL);
    resultados.push({ id: 'UI-01', que: 'Contraseña incorrecta: aviso y sigue en /login', ...a,
      captura: await captura(escritorio, 'EV-CP-231-A_incorrecta.png'),
      ok: a.status === 401 && a.url === '/login' && /incorrect/i.test(a.aviso ?? '') });
    let b;
    for (let i = 0; i < 4; i++) b = await intentar(escritorio, u1, MAL);
    resultados.push({ id: 'UI-02', que: 'Al 5.º fallo: cuenta bloqueada con los minutos', ...b,
      captura: await captura(escritorio, 'EV-CP-231-B_bloqueada.png'),
      ok: b.status === 403 && /bloqueada.*15 minuto/i.test(b.aviso ?? '') });
    const c = await intentar(escritorio, u1, CLAVE);
    resultados.push({ id: 'UI-03', que: 'Bloqueada, la contraseña correcta no entra', ...c,
      ok: c.status === 403 && c.url === '/login' });

    const celular = await desviar(await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
    const u2 = await nuevo();
    let d;
    for (let i = 0; i < 5; i++) d = await intentar(celular, u2, MAL);
    const desborde = await celular.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    resultados.push({ id: 'UI-05', que: 'Celular 390 px: aviso de bloqueo visible y sin desborde', ...d, desborde,
      captura: await captura(celular, 'EV-CP-231-C_celular.png'),
      ok: d.status === 403 && /bloqueada/i.test(d.aviso ?? '') && desborde <= 0 });

    // Límite por IP: la pantalla pasa por el proxy de Next, todo desde la misma IP.
    // Cada intento con recarga tarda ~2 s y 31 no caben en la ventana de 60 s:
    // se gastan 30 por la misma ruta de la pantalla (/api/auth/login vía Next)
    // y el 31.º se hace desde el formulario.
    const previos = [];
    for (let i = 0; i < 30; i++) {
      const r = await escritorio.request.post(process.env.QA_SS40_API_DIRECTA ? `${process.env.QA_SS40_API_DIRECTA}/auth/login` : `${FRONT}/api/auth/login`, {
        data: { email: `qa-ss40-ui-nadie-${i}@sigma.test`, password: MAL },
      });
      previos.push(r.status());
    }
    const e = await intentar(escritorio, 'qa-ss40-ui-nadie-31@sigma.test', MAL);
    e.previos = [...new Set(previos)];
    resultados.push({ id: 'UI-04', que: 'Límite por IP: aviso de demasiados intentos, sigue en /login', ...e,
      captura: await captura(escritorio, 'EV-CP-231-D_limite_ip.png'),
      ok: e.status === 429 && /Demasiados intentos/i.test(e.aviso ?? '') && e.url === '/login' });
  } finally {
    await browser.close();
    if (ids.length) {
      await pool.query('DELETE FROM sesiones WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [ids]);
    }
    const { rows } = await pool.query(`SELECT count(*)::int n FROM usuarios WHERE email LIKE 'qa-ss40-ui-%'`);
    await pool.end();
    fs.writeFileSync(path.join(OUT, 'ui-ss40.json'),
      JSON.stringify({ front: FRONT, resultados, usuariosRestantes: rows[0].n }, null, 2));
  }
  for (const r of resultados) console.log(r.ok ? 'OK   ' : 'FALLA', r.id, r.status, r.aviso);
  process.exit(resultados.every((r) => r.ok) ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
