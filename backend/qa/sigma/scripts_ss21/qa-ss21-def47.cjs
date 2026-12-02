/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-255 · SS-21 (SS HU-19) · Ronda 1 · DEF-47: ¿se puede resolver un detector ambiguo desde la aplicación?
 *
 *   QA_NODE_MODULES=<backend> node qa-ss21-def47.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta-evidencias>
 *
 * Espacio desechable QA-SS21-D-* con SOLO el módulo analisis_datos (como Minsur), administrador y dos equipos
 * activos «SS21-*-AMB» y «ss21-*-amb » en el inventario. Prueba los caminos de corrección: Detectores del módulo
 * de gases (API y pantalla) y Equipos (API y pantalla). Al final borra todo.
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const postgres = req('postgres');
const bcrypt = req('bcrypt');

const [FRONT, API, DB, OUT] = process.argv.slice(2);
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) throw new Error('Solo base local.');
const CLAVE = 'QaSs21!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const SERIE = `SS21-${SUF}-AMB`;
const resultados = [];
const anotar = (que, esperado, obtenido, ok) => {
  resultados.push({ cp: 'DEF-47', que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido' });
  console.log(`${ok ? '✓' : '✕'} ${que} → ${obtenido}`);
};

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 2, onnotice: () => {} });
  const id = randomUUID();
  const codigo = `QA-SS21-D-${SUF}`;
  const email = `qa-ss21-admin-d-${SUF}@sigma.test`.toLowerCase();
  const ids = [];
  try {
    const [rol] = await sql`SELECT id FROM roles WHERE nombre = 'administrador'`;
    await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, 'QA SS21 D')`;
    await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, 'QA SS21 D', ${codigo}, true, true)`;
    await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true)`;
    await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
    const [t] = await sql`INSERT INTO tipos_equipo (nombre, programa_id, tenant_id) VALUES ('Detector de gases', ${id}, ${id}) RETURNING id`;
    for (const s of [SERIE, SERIE.toLowerCase() + ' ']) {
      const [e] = await sql`INSERT INTO equipos (tipo_equipo_id, numero_serie, marca, nombre_modelo, activo, programa_id, tenant_id)
        VALUES (${t.id}, ${s}, 'Blackline', 'QA', true, ${id}, ${id}) RETURNING id`;
      ids.push(e.id);
    }
    const h = await bcrypt.hash(CLAVE, 10);
    const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
      VALUES (${rol.id}, 'QA admin D', 'SS21', ${email}, ${h}, true, ${id}) RETURNING id`;
    await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${id}, ${rol.id}, true) ON CONFLICT DO NOTHING`;
    const modulos = (await sql`SELECT modulo_clave FROM programa_modulos WHERE programa_id = ${id} AND activo`).map((m) => m.modulo_clave);
    console.log(`Espacio ${codigo} con módulos ${JSON.stringify(modulos)}. Espera de 61 s por la caché de programas.`);
    await new Promise((r) => setTimeout(r, 61_000));

    const r0 = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: CLAVE }) });
    const cookie = r0.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const llamar = async (metodo, ruta, data) => {
      const r = await fetch(`${API}${ruta}`, { method: metodo, headers: { cookie, ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
      const tx = await r.text();
      let j; try { j = JSON.parse(tx); } catch { j = tx; }
      return { status: r.status, body: j };
    };

    // 1 · Detectores del módulo de gases: ¿muestra los duplicados del inventario?
    const det = await llamar('GET', '/monitoreo/analisis-datos/detectores');
    const lista = Array.isArray(det.body) ? det.body : det.body?.detectores ?? [];
    const enDetectores = lista.filter((d) => String(d.serie ?? d.numeroSerie ?? '').toLowerCase().includes(SUF.toLowerCase()));
    anotar('Detectores (Análisis de gases) · GET /monitoreo/analisis-datos/detectores', 'lista los dos equipos duplicados para corregir uno', `${det.status} · ${enDetectores.length} de los duplicados`, enDetectores.length === 2);

    // 2 · Equipos: ¿se puede ver o desactivar uno de los duplicados?
    const eqs = await llamar('GET', '/equipos');
    anotar('Equipos · GET /equipos', 'el inventario con los duplicados', `${eqs.status} · ${JSON.stringify(eqs.body?.message ?? '').slice(0, 160)}`, eqs.status < 300);
    const baja = await llamar('DELETE', `/equipos/${ids[1]}`);
    const estado = await llamar('PATCH', `/equipos/${ids[1]}/estado`, { activo: false });
    const [sigue] = await sql`SELECT count(*)::int n FROM equipos WHERE id = ANY(${ids}) AND activo`;
    anotar('Equipos · DELETE /equipos/:id y PATCH /equipos/:id/estado del duplicado', 'uno de los dos queda inactivo', `DELETE ${baja.status} · PATCH ${estado.status} · ${JSON.stringify(baja.body?.message ?? '').slice(0, 120)} · activos=${sigue.n}`, sigue.n === 1);

    // 3 · Pantallas
    const browser = await chromium.launch({ channel: 'msedge' });
    try {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
      for (let i = 1; ; i++) {
        await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(2500);
        await page.locator('input[type="email"]').fill(email);
        await page.locator('input[type="password"]').fill(CLAVE);
        await page.locator('button[type="submit"]').click();
        try { await page.waitForURL((u2) => !u2.pathname.startsWith('/login'), { timeout: 30_000 }); break; } catch (e) { if (i >= 3) throw e; }
      }
      await page.goto(`${FRONT}/espacios/${codigo}/analisis-datos/detectores`, { waitUntil: 'networkidle', timeout: 120_000 });
      await page.waitForTimeout(3000);
      const tDet = (await page.locator('main').innerText().catch(() => '')).replace(/\n+/g, ' / ');
      await page.screenshot({ path: path.join(OUT, 'EV-DEF-47_detectores_sin_duplicados_r1.png'), fullPage: true });
      anotar('Pantalla · Análisis de gases › Detectores', `muestra ${SERIE} (duplicado) para corregirlo`, tDet.includes(SERIE) ? 'aparece' : 'no aparece ninguno de los dos', tDet.includes(SERIE));
      const menu = (await page.locator('nav, aside').first().innerText().catch(() => '')).replace(/\n+/g, ' / ');
      await page.goto(`${FRONT}/espacios/${codigo}/equipos`, { waitUntil: 'networkidle', timeout: 120_000 });
      await page.waitForTimeout(3000);
      const tEq = (await page.locator('body').innerText().catch(() => '')).replace(/\n+/g, ' / ');
      await page.screenshot({ path: path.join(OUT, 'EV-DEF-47_equipos_sin_acceso_r1.png'), fullPage: true });
      anotar('Pantalla · /equipos del espacio (menú y URL directa)', `el menú ofrece Equipos y la lista muestra ${SERIE}`, `menú «${menu.slice(0, 120)}» · página: ${tEq.includes(SERIE) ? 'muestra la serie' : '«' + tEq.slice(0, 160) + '»'}`, /Equipos/.test(menu) && tEq.includes(SERIE));
    } finally {
      await browser.close();
    }
  } finally {
    await sql.begin(async (tx) => {
      await tx.unsafe('SET LOCAL session_replication_role = replica');
      const us = (await tx`SELECT id FROM usuarios WHERE email = ${email}`).map((x) => x.id);
      if (us.length) {
        for (const { t, c } of await tx`
          SELECT tc.table_name t, kcu.column_name c FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
          JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
          WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'usuarios' AND tc.table_schema = 'public' AND tc.table_name <> 'usuarios'`)
          await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [us]);
        await tx`DELETE FROM usuarios WHERE id IN ${tx(us)}`;
      }
      for (const { t } of await tx`
        SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables tb USING (table_name, table_schema)
        WHERE c.column_name = 'programa_id' AND c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'`)
        await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = $1::uuid`, [id]);
      await tx`DELETE FROM programas WHERE id = ${id}`;
      await tx`DELETE FROM organizaciones WHERE id = ${id}`;
    });
    const [q] = await sql`SELECT (SELECT count(*)::int FROM programas WHERE codigo = ${codigo}) p, (SELECT count(*)::int FROM equipos WHERE numero_serie ILIKE ${'%' + SUF + '%'}) e, (SELECT count(*)::int FROM usuarios WHERE email = ${email}) u`;
    console.log('Limpieza:', q);
    resultados.push({ cp: 'limpieza', que: 'no quedan datos', esperado: '0/0/0', obtenido: JSON.stringify(q), resultado: q.p + q.e + q.u === 0 ? 'Aprobado' : 'Fallido' });
    await sql.end();
    fs.writeFileSync(path.join(OUT, 'EV-DEF-47_caminos_correccion_r1.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
