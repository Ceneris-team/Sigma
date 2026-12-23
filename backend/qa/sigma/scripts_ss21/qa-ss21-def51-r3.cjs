/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-21 (SS HU-19) · Ronda 3 · reprueba de DEF-50, DEF-51 y DEF-52 con el monitorista por HTTP real y en pantalla (Edge).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss21-def51-r3.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta>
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
      adminC: await cuenta('r2-admin-c', 'administrador', 'C'), sl: await cuenta('r2-sl-a', 'solo_lectura', 'A'),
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

    const lecturas = async (serie) => Object.fromEntries((await sql`SELECT equipo, count(*)::int n FROM gas_lecturas WHERE programa_id = ${orgs.A.id}
      AND regexp_replace(lower(equipo), '[[:space:]-]+', '', 'g') = ${serie.toLowerCase().replace(/[\s-]+/g, '')} GROUP BY 1`).map((r) => [r.equipo, r.n]));
    const nEquipos = async (serie) => (await sql`SELECT count(*)::int n FROM equipos WHERE programa_id = ${orgs.A.id}
      AND regexp_replace(lower(numero_serie), '[[:space:]-]+', '', 'g') = ${serie.toLowerCase().replace(/[\s-]+/g, '')}`)[0].n;
    const pedir = async (cookie, metodo, ruta, cuerpo) => leer(await fetch(`${API}${G}/${ruta}`, { method: metodo, headers: { cookie, ...(cuerpo ? { 'content-type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }));

    // ── Sanity y DEF-51: el monitorista revisa e importa; quien no tiene permiso, no ──
    const lOk = await blackline([S('OK')], `QA-${SUF}-ok-`); tmp.push(...lOk);
    const rev = await enviar(K.mon, 'revisar-detectores', lOk);
    const imp = await enviar(K.mon, 'importar-lote', lOk);
    anotar('CP-408', 'API · el monitorista revisa e importa un lote identificado', '200 · 201 · 31 lecturas en su detector',
      `${rev.status} · ${imp.status} · ${JSON.stringify(await lecturas(S('OK')))}`, rev.status === 200 && imp.status === 201 && (await lecturas(S('OK')))[S('OK')] === 31);
    const nada = await enviar(K.sl, 'revisar-detectores', lOk);
    const nada2 = await enviar(K.sl, 'importar-lote', lOk);
    anotar('SANITY', 'API · solo lectura y sin sesión no importan', '403 · 403 · 401', `${nada.status} · ${nada2.status} · ${(await enviar('', 'importar-lote', lOk)).status}`,
      nada.status === 403 && nada2.status === 403 && (await enviar('', 'importar-lote', lOk)).status === 401);
    const [ultima] = await sql`SELECT id FROM gas_importaciones WHERE programa_id = ${orgs.A.id} LIMIT 1`;
    const mas = {
      umbral: (await pedir(K.mon, 'PUT', 'umbrales/SO2', {})).status, seguridad: (await pedir(K.mon, 'PUT', 'seguridad', {})).status,
      borrarTodo: (await pedir(K.mon, 'DELETE', 'importaciones')).status, borrarUna: (await pedir(K.mon, 'DELETE', `importaciones/${ultima.id}`)).status,
      desactivar: (await desactivar(K.mon, amb[1])).status, importarSimple: (await enviar(K.mon, 'importar', lOk)).status,
    };
    anotar('CP-408', 'API · el permiso nuevo no abre configurar, borrar ni desactivar equipos', 'todo 403 y nada cambia', `${JSON.stringify(mas)} · lecturas=${JSON.stringify(await lecturas(S('OK')))} · AMB activos=${await activos(amb)}`,
      Object.values(mas).every((x) => x === 403) && (await lecturas(S('OK')))[S('OK')] === 31 && (await activos(amb)) === 2);
    const ajeno = await fetch(`${API}${G}/importar-lote`, { method: 'POST', headers: { cookie: K.mon, 'x-programa': orgs.B.codigo }, body: (() => { const f = new FormData(); for (const p of lOk) f.append('archivos', new Blob([fs.readFileSync(p)]), path.basename(p)); return f; })() });
    const enB = (await sql`SELECT count(*)::int n FROM gas_lecturas WHERE programa_id = ${orgs.B.id}`)[0].n;
    anotar('CP-379', 'API · el monitorista de A pide escribir en B con X-Programa', 'B sigue con 0 lecturas', `${ajeno.status} · lecturas en B=${enB}`, enB === 0);

    // ── DEF-50: variantes con espacios y guiones ──
    await equipo('A', S('B82'));
    const variantes = [S('B 82'), S('B82').replace(/-/g, ''), S('B-82')];
    const estados = [];
    for (const v of [S('B82'), ...variantes]) { const l = await blackline([v], `QA-${SUF}-v${estados.length}-`); tmp.push(...l); estados.push((await enviar(K.mon, 'importar-lote', l)).status); }
    anotar('CP-382', 'API · B82, «B 82», sin guiones y «B-82» del mismo detector', '4×201, 1 equipo y 31 lecturas en una serie', `${estados} · equipos=${await nEquipos(S('B82'))} · ${JSON.stringify(await lecturas(S('B82')))}`,
      estados.every((e) => e === 201) && (await nEquipos(S('B82'))) === 1 && JSON.stringify(await lecturas(S('B82'))) === JSON.stringify({ [S('B82')]: 31 }));

    // ── DEF-52: mismos pasos de la ronda 2 ──
    const lH = await blackline([S('HIS')], `QA-${SUF}-h-`); tmp.push(...lH);
    await enviar(K.admin, 'importar-lote', lH);
    await equipo('A', S('HIS').toLowerCase() + ' ');
    const bajaH = await desactivar(K.admin, his1);
    const reH = await enviar(K.mon, 'importar-lote', lH);
    anotar('CP-404', 'API · desactivar el original con historial y reimportar los mismos archivos', '31 lecturas en una sola serie', `${bajaH.status} · ${reH.status} · ${JSON.stringify(await lecturas(S('HIS')))}`,
      JSON.stringify(await lecturas(S('HIS'))) === JSON.stringify({ [S('HIS')]: 31 }));

    // ── CP-464: los dos duplicados ya tenían lecturas (datos cargados antes del arreglo) ──
    const l1 = await blackline([S('LEG')], `QA-${SUF}-l1-`); const l2 = await blackline([S('L EG')], `QA-${SUF}-l2-`, '2026-11-21'); tmp.push(...l1, ...l2);
    const leg2 = await equipo('A', S('L EG')); const p2 = await enviar(K.admin, 'importar-lote', l2);
    await sql`DELETE FROM equipos WHERE id = ${leg2}`;
    const leg1 = await equipo('A', S('LEG')); const p1 = await enviar(K.admin, 'importar-lote', l1);
    await equipo('A', S('L EG'));
    const antesL = await lecturas(S('LEG'));
    const bajaL = await desactivar(K.admin, leg1);
    const reL = await enviar(K.admin, 'importar-lote', l1);
    const despuesL = await lecturas(S('LEG'));
    anotar('CP-464', 'API · los dos duplicados con lecturas previas; se desactiva uno y se reimporta su mismo archivo', '62 lecturas, sin repetir', `${p2.status}/${p1.status}/${bajaL.status}/${reL.status} · antes=${JSON.stringify(antesL)} · después=${JSON.stringify(despuesL)}`,
      Object.values(despuesL).reduce((x, y) => x + y, 0) === 62);

    // ── Pantalla con el monitorista ──
    const lote = await blackline([S('NEW')], `QA-${SUF}-n-`, '2026-11-22'); const loteAmb = await blackline([S('AMB')], `QA-${SUF}-a-`, '2026-11-22'); tmp.push(...lote, ...loteAmb);
    const browser = await chromium.launch({ channel: 'msedge' });
    try {
      const foto = (page, n) => page.screenshot({ path: path.join(OUT, n), fullPage: true });
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); page.setDefaultNavigationTimeout(120_000);
      const errores = []; page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/analisis-datos/')) errores.push(`${r.status()} ${new URL(r.url()).pathname}`); });
      for (let i = 1; ; i++) {
        await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(1500);
        await page.locator('input[type="email"]').fill(c.mon.email);
        await page.locator('input[type="password"]').fill(CLAVE);
        await page.locator('button[type="submit"]').click();
        try { await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 }); break; } catch (e) { if (i >= 3) throw e; }
      }
      const base = `${FRONT}/espacios/${orgs.A.codigo}/analisis-datos`;
      await page.goto(base, { waitUntil: 'networkidle' });
      await page.waitForTimeout(2000);
      const enlaces = await page.locator('main a, nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href')).filter((h) => h?.includes('analisis-datos')));
      anotar('CP-408', 'Pantalla · el monitorista llega a Importar desde el módulo', 'hay un enlace a Importar', JSON.stringify([...new Set(enlaces)].map((h) => h.replace(/.*analisis-datos/, '…'))), enlaces.some((h) => /\/importar(\?|$)/.test(h)));
      const abrir = async (archivos) => {
        await page.goto(`${base}/importar`, { waitUntil: 'networkidle' });
        await page.getByRole('radio', { name: /Blackline/ }).first().click();
        await page.waitForTimeout(800);
        await page.locator('input[type="file"]').first().setInputFiles(archivos);
        const b = page.getByRole('button', { name: /Importar lote|Importar de todos modos/ });
        await b.waitFor(); await page.waitForTimeout(2500); await b.click();
        await page.getByText('Identifica los detectores').waitFor({ timeout: 20_000 });
        return b;
      };
      const bA = await abrir(loteAmb);
      const filaAmb = page.locator('fieldset', { hasText: `Blackline · ${S('AMB')}` });
      textos.monitorista_ambiguo = plano(await filaAmb.innerText());
      await foto(page, 'EV-DEF-51_monitorista_ambiguo_r3.png');
      anotar('CP-405', 'Pantalla · el monitorista ante un detector ambiguo', 've los duplicados y a quién pedirlo; sin botón; importar bloqueado', `habilitado=${await bA.isEnabled()} · «${textos.monitorista_ambiguo}»`,
        !(await bA.isEnabled()) && (await filaAmb.getByRole('button', { name: /Desactivar duplicado/ }).count()) === 0 && /Solicita a un usuario autorizado/.test(textos.monitorista_ambiguo));
      const b = await abrir(lote);
      await page.locator('fieldset', { hasText: `Blackline · ${S('NEW')}` }).locator('input[type="checkbox"]').check();
      await foto(page, 'EV-DEF-51_monitorista_identifica_r3.png');
      for (let i = 0; i < 3 && (await b.isVisible().catch(() => false)) && (await b.isEnabled()); i++) { await b.click(); await page.waitForTimeout(4000); }
      textos.monitorista_importado = plano(await page.locator('main').innerText()).slice(0, 1500);
      await foto(page, 'EV-DEF-51_monitorista_importado_r3.png');
      anotar('CP-408', 'Pantalla · el monitorista identifica un detector nuevo e importa', '31 lecturas en NEW y 1 equipo; sin errores del API', `${JSON.stringify(await lecturas(S('NEW')))} · equipos=${await nEquipos(S('NEW'))} · errores=${JSON.stringify([...new Set(errores)])}`,
        (await lecturas(S('NEW')))[S('NEW')] === 31 && (await nEquipos(S('NEW'))) === 1 && errores.length === 0);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${base}/importar`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
      const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const ancho = await page.locator('main').evaluate((m) => m.getBoundingClientRect().width);
      await foto(page, 'EV-DEF-51_monitorista_movil_r3.png');
      anotar('UX', 'Pantalla · 390 px', 'sin desplazamiento horizontal y contenido a todo el ancho', `desborde=${desborde}px · contenido=${ancho}px`, desborde <= 0 && ancho >= 330);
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
    fs.writeFileSync(path.join(OUT, 'EV-DEF-51_api_ui_r3.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados, textos }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
