/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-21 (SS HU-19) · Ronda 3 · reprueba de DEF-47 / SS-302 por HTTP real y en pantalla (Edge).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss21-def47-r3.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta>
 *
 * Siembra ANTES de que la API arranque (evita la espera de la caché de programas) y borra todo al final.
 *   A · solo analisis_datos: par AMB/«amb », par HIS con lecturas previas, 10 pares para concurrencia, OK única.
 *   B · solo analisis_datos (aislamiento).   C · sin analisis_datos (módulo apagado).
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const postgres = req('postgres');
const bcrypt = req('bcrypt');
const ExcelJS = req('exceljs');
const [FRONT, API, DB, OUT] = process.argv.slice(2);
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) throw new Error('Solo base local.');
const CLAVE = 'QaSs21!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const G = '/monitoreo/analisis-datos';
const S = (k) => `SS21-${SUF}-${k}`;
const resultados = [];
const textos = {};
const anotar = (cp, que, esperado, obtenido, ok) => {
  resultados.push({ cp, que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido' });
  console.log(`${ok ? '✓' : '✕'} ${cp} · ${que} → ${obtenido}`);
};
const plano = (t) => (t ?? '').replace(/\s*\n+\s*/g, ' / ');

async function blackline(series, prefijo, dia = '2026-11-20') {
  const rutas = [];
  for (const [nombre, enc] of [
    ['STEL', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Sensor Units']],
    ['Device Log', ['Date/Time', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit']],
    ['Device Report', ['User_DateTime', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit']],
  ]) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow(enc);
    for (const s of series) for (let m = 0; m <= 30; m++) ws.addRow([`${dia} 06:${String(m).padStart(2, '0')}:00`, s, 'SO2', 0.5 + (m % 3) * 0.1, 'ppm']);
    const ruta = path.join(OUT, `_tmp_${prefijo}${nombre}.xlsx`);
    await wb.xlsx.writeFile(ruta);
    rutas.push(ruta);
  }
  return rutas;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 2, onnotice: () => {} });
  const orgs = {};
  const emails = [];
  const tmp = [];
  try {
    const roles = Object.fromEntries((await sql`SELECT id, nombre FROM roles`).map((r) => [r.nombre, r.id]));
    const h = await bcrypt.hash(CLAVE, 10);
    for (const k of ['A', 'B', 'C']) {
      const id = randomUUID();
      const codigo = `QA-SS21-${k}-${SUF}`;
      const modulo = k === 'C' ? 'equipos' : 'analisis_datos';
      await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS21 ' + k})`;
      await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${'QA SS21 ' + k}, ${codigo}, true, true)`;
      await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, ${modulo}, true) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, ${modulo}, true FROM roles r ON CONFLICT DO NOTHING`;
      const [t] = await sql`INSERT INTO tipos_equipo (nombre, programa_id, tenant_id) VALUES ('Detector de gases', ${id}, ${id}) RETURNING id`;
      orgs[k] = { id, codigo, tipo: t.id };
    }
    const equipo = async (k, serie) => (await sql`INSERT INTO equipos (tipo_equipo_id, numero_serie, marca, nombre_modelo, activo, programa_id, tenant_id)
        VALUES (${orgs[k].tipo}, ${serie}, 'Blackline', 'QA', true, ${orgs[k].id}, ${orgs[k].id}) RETURNING id`)[0].id;
    const par = async (k, s) => [await equipo(k, S(s)), await equipo(k, S(s).toLowerCase() + ' ')];
    const amb = await par('A', 'AMB');
    const ok = await equipo('A', S('OK'));
    const his1 = await equipo('A', S('HIS'));
    const conc = [];
    for (let i = 0; i < 10; i++) conc.push(await par('A', `C${i}`));
    const ambC = await par('C', 'AMBC');
    const cuenta = async (quien, rol, k) => {
      const email = `qa-ss21-${quien}-${SUF}@sigma.test`.toLowerCase();
      const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${roles[rol]}, ${'QA ' + quien}, 'SS21', ${email}, ${h}, true, ${orgs[k].id}) RETURNING id`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${orgs[k].id}, ${roles[rol]}, true) ON CONFLICT DO NOTHING`;
      emails.push(email);
      return { email, id: u.id };
    };
    const c = {
      admin: await cuenta('r2-admin-a', 'administrador', 'A'), sup: await cuenta('r2-sup-a', 'supervisor', 'A'),
      mon: await cuenta('r2-mon-a', 'monitorista', 'A'), adminB: await cuenta('r2-admin-b', 'administrador', 'B'),
      adminC: await cuenta('r2-admin-c', 'administrador', 'C'),
    };
    console.log(`Sembrado ${SUF}. Espera a que la API arranque.`);
    for (;;) { if (await fetch(`${API}/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }

    const sesion = async ({ email }) => {
      const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: CLAVE }) });
      if (r.status >= 300) throw new Error(`login ${email}: ${r.status} ${await r.text()}`);
      return r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    };
    const leer = async (r) => { const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j }; };
    const desactivar = async (cookie, id) => leer(await fetch(`${API}${G}/detectores-inventario/${id}/desactivar-duplicado`, { method: 'PUT', headers: cookie ? { cookie } : {} }));
    const enviar = async (cookie, ruta, rutas, extra = {}) => {
      const f = new FormData();
      for (const p of rutas) f.append('archivos', new Blob([fs.readFileSync(p)]), path.basename(p).replace(/^_tmp_/, ''));
      for (const [k, v] of Object.entries(extra)) f.append(k, v);
      return leer(await fetch(`${API}${G}/${ruta}`, { method: 'POST', headers: { cookie }, body: f }));
    };
    const activos = async (ids) => (await sql`SELECT count(*)::int n FROM equipos WHERE id = ANY(${ids}) AND activo`)[0].n;
    const K = {};
    for (const q of Object.keys(c)) K[q] = await sesion(c[q]);

    // ── Seguridad funcional ──
    const seg = {
      sinSesion: (await desactivar(null, amb[1])).status, supervisor: (await desactivar(K.sup, amb[1])).status,
      monitorista: (await desactivar(K.mon, amb[1])).status, adminDeB: (await desactivar(K.adminB, amb[1])).status,
      moduloApagado: (await desactivar(K.adminC, ambC[1])).status, uuidInvalido: (await desactivar(K.admin, 'no-es-uuid')).status,
      unicoActivo: (await desactivar(K.admin, ok)).status,
    };
    const intactos = [await activos(amb), await activos(ambC), await activos([ok])];
    anotar('SEG', 'API · desactivar sin derecho: sesión, rol, otro espacio, módulo apagado, UUID inválido y equipo sin duplicado',
      '401 · 403 · 403 · 404 · 403 · 400 · 409 y nada cambia', `${JSON.stringify(seg)} · activos=${JSON.stringify(intactos)}`,
      JSON.stringify(Object.values(seg)) === '[401,403,403,404,403,400,409]' && JSON.stringify(intactos) === '[2,2,1]');

    // ── Concurrencia: dos usuarios desactivan cada uno un equipo distinto del mismo par ──
    const carreras = await Promise.all(conc.map(async ([a, b]) => {
      const r = await Promise.all([desactivar(K.admin, a), desactivar(K.admin, b)]);
      return { estados: r.map((x) => x.status).sort().join('/'), activos: await activos([a, b]) };
    }));
    anotar('CONC', 'API · 10 pares, dos bajas simultáneas en cada uno', 'siempre 200/409 y queda 1 activo', JSON.stringify(carreras.map((x) => `${x.estados}·${x.activos}`)),
      carreras.every((x) => x.estados === '200/409' && x.activos === 1));

    // ── Historial: el equipo tiene lecturas, aparece un duplicado y se desactiva el original ──
    const l1 = await blackline([S('HIS')], `QA-${SUF}-h1-`); tmp.push(...l1);
    const imp1 = await enviar(K.admin, 'importar-lote', l1);
    const huella = async () => (await sql`SELECT count(*)::int n, md5(string_agg(hash, ',' ORDER BY hash)) h FROM gas_lecturas WHERE programa_id = ${orgs.A.id} AND equipo = ${S('HIS')}`)[0];
    const antes = await huella();
    const his2 = await equipo('A', S('HIS').toLowerCase() + ' ');
    const baja = await desactivar(K.admin, his1);
    const despues = await huella();
    const [aud] = await sql`SELECT usuario_id, accion, datos_antes, datos_despues FROM auditoria_acciones WHERE registro_id = ${his1} AND accion = 'gas_detector.desactivar_duplicado'`;
    anotar('CP-376', 'Base · baja del equipo con historial', 'lecturas idénticas y auditoría con autor y antes/después', `import=${imp1.status} baja=${baja.status} · ${antes.n}→${despues.n} lecturas, misma huella=${antes.h === despues.h} · auditoría=${aud?.accion} autor correcto=${aud?.usuario_id === c.admin.id}`,
      antes.n === 31 && baja.status === 200 && antes.h === despues.h && aud?.usuario_id === c.admin.id);
    const re = await enviar(K.admin, 'importar-lote', l1);
    const series = Object.fromEntries((await sql`SELECT equipo, count(*)::int n FROM gas_lecturas WHERE programa_id = ${orgs.A.id} AND lower(equipo) = ${S('HIS').toLowerCase()} GROUP BY 1`).map((r) => [r.equipo, r.n]));
    anotar('CP-404', 'API · tras la baja del original, reimportar los MISMOS archivos', 'no duplica: 31 lecturas en un solo detector', `${re.status} · ${JSON.stringify(series)} · equipo activo restante=${JSON.stringify(S('HIS').toLowerCase() + ' ')}`,
      Object.keys(series).length === 1 && Object.values(series)[0] === 31);

    // ── Pantalla ──
    const lote = await blackline([S('OK'), S('NEW'), S('AMB')], `QA-${SUF}-`); tmp.push(...lote);
    const browser = await chromium.launch({ channel: 'msedge' });
    try {
      const entrar = async (email, viewport) => {
        const page = await (await browser.newContext({ viewport })).newPage(); page.setDefaultNavigationTimeout(120_000);
        for (let i = 1; ; i++) {
          await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
          await page.waitForTimeout(1500);
          await page.locator('input[type="email"]').fill(email);
          await page.locator('input[type="password"]').fill(CLAVE);
          await page.locator('button[type="submit"]').click();
          try { await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 }); break; } catch (e) { if (i >= 3) throw e; }
        }
        return page;
      };
      const abrir = async (page) => {
        await page.goto(`${FRONT}/espacios/${orgs.A.codigo}/analisis-datos/importar`, { waitUntil: 'networkidle' });
        await page.getByRole('radio', { name: /Blackline/ }).first().click();
        await page.waitForTimeout(800);
        await page.locator('input[type="file"]').first().setInputFiles(lote);
        const b = page.getByRole('button', { name: /Importar lote|Importar de todos modos/ });
        await b.waitFor(); await page.waitForTimeout(2500); await b.click();
        await page.getByText('Identifica los detectores').waitFor({ timeout: 20_000 });
        return b;
      };
      const foto = (page, n) => page.screenshot({ path: path.join(OUT, n), fullPage: true });
      const filaAmb = (page) => page.locator('fieldset', { hasText: `Blackline · ${S('AMB')}` });

      const sup = await entrar(c.sup.email, { width: 1440, height: 1000 });
      const bSup = await abrir(sup);
      textos.supervisor = plano(await filaAmb(sup).innerText());
      const botSup = await filaAmb(sup).getByRole('button', { name: /Desactivar duplicado/ }).count();
      await foto(sup, 'EV-DEF-47_sin_permiso_r3.png');
      anotar('CP-376', 'Pantalla · supervisor (importa, sin equipos:editar)', 've los 2 duplicados y a quién pedirlo; sin botón; importar bloqueado', `botones=${botSup} · importar habilitado=${await bSup.isEnabled()} · «${textos.supervisor}»`,
        botSup === 0 && !(await bSup.isEnabled()) && /Solicita a un usuario autorizado/.test(textos.supervisor));

      const p = await entrar(c.admin.email, { width: 1440, height: 1000 });
      const b = await abrir(p);
      textos.admin = plano(await filaAmb(p).innerText());
      const bots = filaAmb(p).getByRole('button', { name: /Desactivar duplicado/ });
      await foto(p, 'EV-DEF-47_duplicados_visibles_r3.png');
      anotar('CP-376', 'Pantalla · administrador ve los duplicados en Importar', '2 equipos con serie, marca, modelo y estado, y un botón en cada uno', `botones=${await bots.count()} · «${textos.admin}»`, (await bots.count()) === 2);
      const dialogos = []; p.on('dialog', (d) => { dialogos.push(d.message()); void d.accept(); });
      await p.locator('fieldset', { hasText: `Blackline · ${S('NEW')}` }).locator('input[type="checkbox"]').check();
      await filaAmb(p).getByRole('button', { name: new RegExp(amb[1]) }).click();
      await filaAmb(p).waitFor({ state: 'detached', timeout: 20_000 });
      const modal = await p.getByRole('dialog').count();
      const leyendas = await p.locator('fieldset legend').allTextContents();
      const casilla = p.locator('fieldset', { hasText: `Blackline · ${S('NEW')}` }).locator('input[type="checkbox"]');
      const sigueMarcada = await casilla.isChecked();
      await foto(p, 'EV-DEF-47_tras_desactivar_r3.png');
      anotar('CP-376', 'Pantalla · «Desactivar este duplicado»', 'queda 1 activo, los archivos siguen y solo falta confirmar NEW', `activos=${await activos(amb)} · pendientes=${JSON.stringify(leyendas)}`, (await activos(amb)) === 1 && leyendas.length === 1 && leyendas[0].includes(S('NEW')));
      textos.usabilidad = { confirmacionAntesDeDesactivar: dialogos.length + modal > 0, casillaNewSigueMarcada: sigueMarcada };
      console.log('Usabilidad:', JSON.stringify(textos.usabilidad));
      if (!sigueMarcada) await casilla.check();
      for (let i = 0; i < 3 && (await b.isVisible().catch(() => false)) && (await b.isEnabled()); i++) { await b.click(); await p.waitForTimeout(4000); }
      const lec = Object.fromEntries((await sql`SELECT equipo, count(*)::int n FROM gas_lecturas WHERE programa_id = ${orgs.A.id} AND lower(equipo) <> ${S('HIS').toLowerCase()} GROUP BY 1`).map((r) => [r.equipo, r.n]));
      await foto(p, 'EV-DEF-47_importado_r3.png');
      anotar('CP-376', 'Base · importación terminada desde la misma pantalla', '31 lecturas en OK, NEW y AMB', JSON.stringify(lec), [S('OK'), S('NEW'), S('AMB')].every((s) => lec[s] === 31) && Object.keys(lec).length === 3);

      // Móvil: nuevo duplicado de OK
      await equipo('A', S('OK').toLowerCase() + ' ');
      const mv = await entrar(c.admin.email, { width: 390, height: 844 });
      await abrir(mv);
      const desborde = await mv.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await foto(mv, 'EV-DEF-47_movil_r3.png');
      anotar('UX', 'Pantalla · 390 px', 'sin desplazamiento horizontal', `${desborde}px`, desborde <= 0);
    } finally { await browser.close(); }
  } finally {
    for (const t of tmp) fs.rmSync(t, { force: true });
    const idsOrg = Object.values(orgs).map((o) => o.id);
    await sql.begin(async (tx) => {
      await tx.unsafe('SET LOCAL session_replication_role = replica');
      const us = (await tx`SELECT id FROM usuarios WHERE email IN ${tx(emails.length ? emails : ['-'])}`).map((u) => u.id);
      if (us.length) {
        for (const { t, c } of await tx`
          SELECT tc.table_name t, kcu.column_name c FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
          JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
          WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'usuarios' AND tc.table_schema = 'public' AND tc.table_name <> 'usuarios'`)
          await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [us]);
        await tx`DELETE FROM usuarios WHERE id IN ${tx(us)}`;
      }
      if (idsOrg.length) {
        for (const { t } of await tx`
          SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables tb USING (table_name, table_schema)
          WHERE c.column_name = 'programa_id' AND c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'`)
          await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = ANY($1::uuid[])`, [idsOrg]);
        await tx`DELETE FROM programas WHERE id IN ${tx(idsOrg)}`;
        await tx`DELETE FROM organizaciones WHERE id IN ${tx(idsOrg)}`;
      }
    });
    const [q] = await sql`SELECT (SELECT count(*)::int FROM programas WHERE codigo LIKE ${'QA-SS21-%-' + SUF}) p, (SELECT count(*)::int FROM equipos WHERE numero_serie ILIKE ${'%' + SUF + '%'}) e, (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'%' + SUF.toLowerCase() + '@sigma.test'}) u`;
    anotar('limpieza', 'no quedan datos de la corrida', '0/0/0', JSON.stringify(q), q.p + q.e + q.u === 0);
    await sql.end();
    fs.writeFileSync(path.join(OUT, 'EV-DEF-47_api_ui_r3.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados, textos }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
