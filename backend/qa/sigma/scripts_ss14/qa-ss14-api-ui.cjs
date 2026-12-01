/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-251 · SS-14 (SS HU-07) · CP-331 a CP-341 por HTTP real, SQL y en pantalla.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss14-api-ui.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta-evidencias>
 *
 * Crea dos organizaciones desechables QA-SS14-A/B-*, con el módulo analisis_datos activo,
 * un administrador en cada una y un supervisor (fichas_revisar sin gases_configurar) en A,
 * usuarios qa-ss14-*@sigma.test. Al final las borra y comprueba que no quede nada.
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
const CLAVE = 'QaSs14!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const NORMA = 'SSOst0026 6.1.5.A';
const G = '/monitoreo/analisis-datos';
const C = '/configuracion-espacio';

/** Crowcon: O2 (cubierto por la norma) y PID (no cubierto). */
const csv = (tramo = 0) =>
  ['Time,O2 (%vol),PID (ppm)',
    ...Array.from({ length: 20 }, (_, i) => `24/11/2026 ${String(8 + tramo).padStart(2, '0')}:${String(i).padStart(2, '0')}:00,${(20.8 - (i % 4) * 0.1).toFixed(1)},${(i % 3) * 0.2}`)].join('\r\n');

const resultados = [];
function anotar(cp, que, esperado, obtenido, ok, extra) {
  resultados.push({ cp, que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido', ...(extra ? { extra } : {}) });
  console.log(`${ok ? '✓' : '✕'} ${cp} · ${que} → ${obtenido}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 2, onnotice: () => {} });
  const orgs = {};
  const emails = [];
  try {
    const roles = Object.fromEntries((await sql`SELECT id, nombre FROM roles WHERE nombre IN ('administrador','supervisor')`).map((r) => [r.nombre, r.id]));
    const h = await bcrypt.hash(CLAVE, 10);
    for (const k of ['A', 'B']) {
      const id = randomUUID();
      const codigo = `QA-SS14-${k}-${SUF}`;
      await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS14 ' + k})`;
      await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${'QA SS14 ' + k}, ${codigo}, true, true)`;
      await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
      orgs[k] = { id, codigo };
    }
    const nuevo = async (quien, rol, k) => {
      const email = `qa-ss14-${quien}-${SUF}@sigma.test`.toLowerCase();
      const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${roles[rol]}, ${'QA ' + quien}, 'SS14', ${email}, ${h}, true, ${orgs[k].id}) RETURNING id`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${orgs[k].id}, ${roles[rol]}, true) ON CONFLICT DO NOTHING`;
      emails.push(email);
      return email;
    };
    const cuentas = { adminA: await nuevo('admin-a', 'administrador', 'A'), supA: await nuevo('sup-a', 'supervisor', 'A'), adminB: await nuevo('admin-b', 'administrador', 'B') };
    console.log(`Organizaciones ${orgs.A.codigo} y ${orgs.B.codigo}. Espera de 61 s por la caché de programas.`);
    await new Promise((r) => setTimeout(r, 61_000));

    const sesion = async (email) => {
      const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: CLAVE }) });
      if (r.status >= 300) throw new Error(`login ${email}: ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    };
    const llamar = async (cookie, metodo, ruta, data) => {
      const esForm = data instanceof FormData;
      const r = await fetch(`${API}${ruta}`, { method: metodo, headers: { ...(cookie ? { cookie } : {}), ...(esForm || data === undefined ? {} : { 'content-type': 'application/json' }) },
        body: data === undefined ? undefined : esForm ? data : JSON.stringify(data) });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { j = t; }
      return { status: r.status, body: j };
    };
    const msj = (b) => [b?.message].flat().join(' | ');
    const A = await sesion(cuentas.adminA);
    const B = await sesion(cuentas.adminB);
    const S = await sesion(cuentas.supA);
    const importar = (cookie, tramo, serie) => {
      const f = new FormData();
      f.append('archivo', new Blob([csv(tramo)], { type: 'text/csv' }), `QA-SS14-${serie}.csv`);
      f.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: `SS14-${SUF}-${serie}`, registrar: true }]));
      return llamar(cookie, 'POST', `${G}/importar`, f);
    };
    const filas = (k) => sql`SELECT gas, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma, limite_superior_equipo
      FROM gas_umbrales WHERE programa_id = ${orgs[k].id} ORDER BY gas`;
    const umbrales = async (cookie) => (await llamar(cookie, 'GET', `${G}/resumen`)).body?.umbrales ?? [];

    // CP-331 · catálogo de normas
    const cat = await llamar(A, 'GET', `${C}/normas-gases`);
    const sso = Array.isArray(cat.body) ? cat.body.find((n) => n.clave === NORMA) : null;
    anotar('CP-331', 'GET normas-gases lista SSOst0026 con sus gases', '200, SSOst0026 con O2/H2S/CO…', `${cat.status}, ${Array.isArray(cat.body) ? cat.body.length : 0} norma(s): ${sso ? sso.gases.join(',') : '—'}`,
      cat.status === 200 && !!sso && ['O2', 'H2S', 'CO'].every((g) => sso.gases.includes(g)), { catalogo: cat.body });

    // CP-332 · norma por espacio y aislamiento
    const p1 = await llamar(A, 'PATCH', `${C}/${orgs.A.codigo}`, { normaGases: NORMA });
    const gA = await llamar(A, 'GET', `${C}/${orgs.A.codigo}`);
    const gB = await llamar(B, 'GET', `${C}/${orgs.B.codigo}`);
    anotar('CP-332', 'A elige la norma; B sigue sin norma', 'A=SSOst0026, B=null', `PATCH ${p1.status}; A=${gA.body?.normaGases}; B=${gB.body?.normaGases}`,
      p1.status === 200 && gA.body?.normaGases === NORMA && gB.body?.normaGases == null);
    const cruz = await llamar(A, 'PATCH', `${C}/${orgs.B.codigo}`, { normaGases: NORMA });
    const gB2 = await llamar(B, 'GET', `${C}/${orgs.B.codigo}`);
    const [bdB] = await sql`SELECT norma_gases FROM programas WHERE id = ${orgs.B.id}`;
    anotar('CP-332', 'admin de A intenta cambiar la norma de B', '403/404 y B sin cambio', `${cruz.status} «${msj(cruz.body)}»; B=${gB2.body?.normaGases}; BD=${bdB.norma_gases}`,
      [403, 404].includes(cruz.status) && gB2.body?.normaGases == null && bdB.norma_gases == null);
    const leeB = await llamar(A, 'GET', `${C}/${orgs.B.codigo}`);
    anotar('CP-332', 'admin de A intenta leer la configuración de B', '403/404', `${leeB.status}`, [403, 404].includes(leeB.status));

    // CP-333 · validación de la clave
    const inval = await llamar(A, 'PATCH', `${C}/${orgs.A.codigo}`, { normaGases: 'NORMA-INVENTADA' });
    const gA2 = await llamar(A, 'GET', `${C}/${orgs.A.codigo}`);
    anotar('CP-333', 'clave de norma inexistente', '400 en español, A sin cambio', `${inval.status} «${msj(inval.body)}»; A=${gA2.body?.normaGases}`,
      inval.status === 400 && gA2.body?.normaGases === NORMA && !/should|must/i.test(msj(inval.body)));
    const sup = await llamar(S, 'PATCH', `${C}/${orgs.A.codigo}`, { normaGases: null });
    anotar('CP-333', 'supervisor (no administra el espacio) cambia la norma', '403', `${sup.status}`, sup.status === 403);
    const nul = await llamar(A, 'PATCH', `${C}/${orgs.A.codigo}`, { normaGases: null });
    const gA3 = await llamar(A, 'GET', `${C}/${orgs.A.codigo}`);
    anotar('CP-333', 'normaGases = null deja el espacio sin norma', '200, null', `${nul.status}; A=${gA3.body?.normaGases}`, nul.status === 200 && gA3.body?.normaGases == null);
    await llamar(A, 'PATCH', `${C}/${orgs.A.codigo}`, { normaGases: NORMA });

    // CP-335 · importar dos veces: sin duplicados y con la norma del espacio
    const i1 = await importar(A, 0, 'A1');
    const f1 = await filas('A');
    const i2 = await importar(A, 0, 'A1');
    const i3 = await importar(A, 1, 'A1');
    const f2 = await filas('A');
    const [dup] = await sql`SELECT count(*)::int n FROM (SELECT gas FROM gas_umbrales WHERE programa_id = ${orgs.A.id} GROUP BY gas HAVING count(*) > 1) d`;
    const uA = await umbrales(A);
    const o2 = f2.find((f) => f.gas === 'O2');
    anotar('CP-335', 'importar el mismo CSV dos veces y otro tramo', '1 fila por gas; O2 = 19.5/23.5 de la norma',
      `imports ${i1.status}/${i2.status}/${i3.status}; filas ${f1.length}→${f2.length} (${f2.map((f) => f.gas).join(',')}); duplicados=${dup.n}; resumen=${uA.map((u) => u.gas).join(',')}; O2=${o2?.limite_inferior}/${o2?.limite_superior}`,
      [i1, i2, i3].every((r) => r.status === 201) && f1.length === f2.length && dup.n === 0 && uA.length === f2.length && Number(o2?.limite_inferior) === 19.5 && Number(o2?.limite_superior) === 23.5,
      { filas: f2, import1: i1.status === 201 ? undefined : i1.body });
    let dupSql;
    try { await sql`INSERT INTO gas_umbrales (programa_id, gas, unidad, umbral_cambio) VALUES (${orgs.A.id}, 'O2', '%', 1)`; dupSql = 'insertó (sin restricción)'; } catch (e) { dupSql = e.code; }
    anotar('CP-335', 'la base rechaza un segundo umbral del mismo gas en el espacio', 'unique_violation 23505', dupSql, dupSql === '23505');

    // CP-336 · la norma del cliente manda: valores editados y límites del equipo
    const o2u = uA.find((u) => u.gas === 'O2');
    const ed = await llamar(A, 'PUT', `${G}/umbrales/O2`, { unidad: o2u.unidad, limiteInferior: 19.5, limiteSuperior: 22, evacuacion: o2u.evacuacion, holgura: o2u.holgura, stel: o2u.stel, twa: o2u.twa, umbralCambio: o2u.umbralCambio, fuenteNorma: 'Norma propia QA' });
    await sql`UPDATE gas_umbrales SET limite_superior_equipo = 30, fuente_equipo = 'QA equipo' WHERE programa_id = ${orgs.A.id} AND gas = 'O2'`;
    const i4 = await importar(A, 2, 'A1');
    const o2b = (await umbrales(A)).find((u) => u.gas === 'O2');
    anotar('CP-336', 'valor editado del cliente y límite del equipo tras reimportar', 'vigente 22 (cliente), equipo 30 aparte',
      `PUT ${ed.status}; import ${i4.status}; vigente=${o2b?.limiteSuperior}, fuente=«${o2b?.fuenteNorma}», equipo=${JSON.stringify(o2b?.equipo)}`,
      ed.status === 200 && i4.status === 201 && o2b?.limiteSuperior === 22 && o2b?.fuenteNorma === 'Norma propia QA' && o2b?.equipo?.limiteSuperior === 30);
    const iB = await importar(B, 0, 'B1');
    const fB = await filas('B');
    const o2B = fB.find((f) => f.gas === 'O2');
    const uB = await umbrales(B);
    anotar('CP-336', 'B (sin norma) importa el mismo CSV', 'O2 sin límites; B no ve los gases de A',
      `import ${iB.status}; O2 B=${o2B?.limite_inferior}/${o2B?.limite_superior}, fuente=${o2B?.fuente_norma}; resumen B=${uB.length} gases, valores de A visibles=${uB.some((u) => u.limiteSuperior === 22)}`,
      iB.status === 201 && o2B?.limite_inferior == null && o2B?.limite_superior == null && o2B?.fuente_norma == null && !uB.some((u) => u.limiteSuperior === 22));
    await llamar(B, 'PATCH', `${C}/${orgs.B.codigo}`, { normaGases: NORMA });
    await importar(B, 1, 'B1');
    const o2B2 = (await filas('B')).find((f) => f.gas === 'O2');
    anotar('CP-336', 'B elige la norma después de importar (informativo)', 'según la entrega: no se aplica a gases ya creados',
      `O2 B tras elegir norma y reimportar=${o2B2?.limite_inferior}/${o2B2?.limite_superior}`, true, { informativo: true, aplicaRetroactivo: o2B2?.limite_inferior != null });

    // CP-337 · sin tabla paralela de umbrales de referencia
    const paralelas = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name ~* 'umbral' ORDER BY 1`;
    anotar('CP-337', 'en la base solo existe el catálogo gas_umbrales', 'sin umbrales_referencia', paralelas.map((t) => t.table_name).join(','),
      !paralelas.some((t) => /referencia/.test(t.table_name)));

    // CP-338 · gas no cubierto: nulos; 0 es válido
    const pid = (await umbrales(A)).find((u) => u.gas !== 'O2');
    anotar('CP-338', `gas no cubierto por la norma (${pid?.gas})`, 'límites null, fuente null, norma null',
      `inf=${pid?.limiteInferior} sup=${pid?.limiteSuperior} evac=${pid?.evacuacion} stel=${pid?.stel} twa=${pid?.twa} fuente=${pid?.fuenteNorma} norma=${JSON.stringify(pid?.norma)}`,
      !!pid && [pid.limiteInferior, pid.limiteSuperior, pid.evacuacion, pid.stel, pid.twa, pid.fuenteNorma, pid.norma].every((v) => v == null));
    const cero = await llamar(A, 'PUT', `${G}/umbrales/CS2`, { unidad: 'ppm', limiteInferior: 0, limiteSuperior: null, evacuacion: null, holgura: null, stel: null, twa: null, umbralCambio: 1, fuenteNorma: null });
    const cs2 = (await umbrales(A)).find((u) => u.gas === 'CS2');
    anotar('CP-338', 'un límite 0 se guarda como 0, no como «sin umbral»', 'limiteInferior = 0', `PUT ${cero.status}; CS2 inferior=${cs2?.limiteInferior}`, cero.status === 200 && cs2?.limiteInferior === 0);

    // CP-341 · edición de umbrales: permisos y validación
    const sinSesion = await llamar(null, 'PUT', `${G}/umbrales/O2`, { unidad: '%', umbralCambio: 1 });
    const supPut = await llamar(S, 'PUT', `${G}/umbrales/O2`, { unidad: '%', limiteInferior: 19.5, limiteSuperior: 22, umbralCambio: 0.5 });
    const incoh = await llamar(A, 'PUT', `${G}/umbrales/O2`, { unidad: '%', limiteInferior: 25, limiteSuperior: 20, umbralCambio: 0.5 });
    const o2c = (await umbrales(A)).find((u) => u.gas === 'O2');
    anotar('CP-341', 'sin sesión / supervisor / valores incoherentes', '401 / 403 / 400; O2 sin cambio (22)',
      `${sinSesion.status} / ${supPut.status} / ${incoh.status} «${msj(incoh.body)}»; O2=${o2c?.limiteSuperior}`,
      sinSesion.status === 401 && supPut.status === 403 && incoh.status === 400 && o2c?.limiteSuperior === 22);
    const hist = await llamar(A, 'GET', `${G}/umbrales/O2/historial`);
    const ult = Array.isArray(hist.body) ? hist.body[0] : null;
    anotar('CP-341', 'el cambio queda auditado con autor', 'historial con usuario', `${hist.status}; ${Array.isArray(hist.body) ? hist.body.length : 0} cambio(s); autor=${ult?.usuario ? 'presente' : 'vacío'}`,
      hist.status === 200 && !!ult?.usuario && !!ult?.usuarioId);

    // ── Pantalla ──
    const browser = await chromium.launch({ channel: 'msedge' });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await ctx.newPage();
      const foto = (n) => page.screenshot({ path: path.join(OUT, n), fullPage: true });
      // Next en modo dev compila en la primera carga: si el clic llega antes de hidratar, se reintenta.
      for (let intento = 1; ; intento++) {
        await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(3000);
        await page.locator('input[type="email"]').fill(cuentas.adminA);
        await page.locator('input[type="password"]').fill(CLAVE);
        await page.locator('button[type="submit"]').click();
        try { await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }); break; } catch (e) { if (intento >= 3) throw e; }
      }

      // CP-334 · selector de norma en Detalles
      await page.goto(`${FRONT}/espacios/${orgs.A.codigo}/admin/detalles`, { waitUntil: 'networkidle', timeout: 120_000 });
      const sel = page.getByLabel('Norma de gases del programa');
      await sel.waitFor({ timeout: 60_000 });
      const opciones = await sel.locator('option').allTextContents();
      await sel.selectOption('');
      await page.getByText('Los gases nuevos nacerán sin límites').waitFor({ timeout: 15_000 });
      await page.reload({ waitUntil: 'networkidle' });
      const trasQuitar = await page.getByLabel('Norma de gases del programa').inputValue();
      await page.getByLabel('Norma de gases del programa').selectOption(NORMA);
      await page.getByText('Norma de gases guardada').waitFor({ timeout: 15_000 });
      await foto('EV-CP-334_detalles_norma_guardada_r1.png');
      await page.reload({ waitUntil: 'networkidle' });
      const trasRecargar = await page.getByLabel('Norma de gases del programa').inputValue();
      await foto('EV-CP-334_detalles_tras_recargar_r1.png');
      const [bdA] = await sql`SELECT norma_gases FROM programas WHERE id = ${orgs.A.id}`;
      anotar('CP-334', 'elegir, quitar y volver a elegir la norma en Detalles', 'persiste tras recargar', `opciones=${JSON.stringify(opciones)}; sin norma→«${trasQuitar}»; con norma→«${trasRecargar}»; BD=${bdA.norma_gases}`,
        trasQuitar === '' && trasRecargar === NORMA && bdA.norma_gases === NORMA);

      // CP-339 / CP-340 · aviso de gas sin umbral en las dos pestañas
      await page.goto(`${FRONT}/espacios/${orgs.A.codigo}/analisis-datos/configuracion`, { waitUntil: 'networkidle', timeout: 120_000 });
      const grupo = page.getByRole('group', { name: 'Gas' });
      await grupo.waitFor({ timeout: 60_000 });
      const botones = await grupo.getByRole('button').allTextContents();
      const aviso = page.getByText('Sin umbral configurado para este gas.');
      await grupo.getByRole('button').filter({ hasText: /PID/i }).first().click();
      await page.getByRole('tab', { name: 'Límites vigentes del programa' }).click();
      const enNorma = await aviso.isVisible();
      const rolNorma = enNorma ? await aviso.getAttribute('role') : null;
      await foto('EV-CP-339_pid_sin_umbral_pestana_norma_r1.png');
      await page.getByRole('tab', { name: 'Los que trae el equipo' }).click();
      const enEquipo = await aviso.isVisible();
      await foto('EV-CP-340_pid_sin_umbral_pestana_equipo_r1.png');
      await grupo.getByRole('button').filter({ hasText: /O/ }).filter({ hasNotText: /PID/i }).first().click();
      await page.getByRole('tab', { name: 'Los que trae el equipo' }).click();
      const o2Equipo = await aviso.isVisible();
      await page.getByRole('tab', { name: 'Límites vigentes del programa' }).click();
      const o2Norma = await aviso.isVisible();
      await foto('EV-CP-339_o2_con_umbral_sin_aviso_r1.png');
      anotar('CP-339', 'aviso en la pestaña de límites vigentes (PID); no en O2', 'PID con aviso role=status; O2 sin aviso', `gases=${JSON.stringify(botones)}; PID=${enNorma} (role=${rolNorma}); O2=${o2Norma}`,
        enNorma && rolNorma === 'status' && !o2Norma);
      anotar('CP-340', 'aviso en la pestaña del equipo (PID); no en O2', 'PID con aviso; O2 sin aviso', `PID=${enEquipo}; O2=${o2Equipo}`, enEquipo && !o2Equipo);
    } finally {
      await browser.close();
    }
  } finally {
    const ids = Object.values(orgs).map((o) => o.id);
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe('SET LOCAL session_replication_role = replica');
        const us = (await tx`SELECT id FROM usuarios WHERE email IN ${tx(emails.length ? emails : ['-'])}`).map((u) => u.id);
        if (us.length) {
          for (const { t, c } of await tx`
            SELECT tc.table_name t, kcu.column_name c FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
            JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
            WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'usuarios' AND tc.table_schema = 'public' AND tc.table_name <> 'usuarios'`) {
            await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [us]);
          }
          await tx`DELETE FROM usuarios WHERE id IN ${tx(us)}`;
        }
        if (ids.length) {
          for (const { t } of await tx`
            SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables tb USING (table_name, table_schema)
            WHERE c.column_name IN ('programa_id') AND c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'`) {
            await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = ANY($1::uuid[])`, [ids]);
          }
          await tx`DELETE FROM programas WHERE id IN ${tx(ids)}`;
          await tx`DELETE FROM organizaciones WHERE id IN ${tx(ids)}`;
        }
      });
      const [q] = await sql`SELECT
        (SELECT count(*)::int FROM programas WHERE codigo LIKE ${'QA-SS14-%-' + SUF}) programas,
        (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'qa-ss14-%-' + SUF.toLowerCase() + '@sigma.test'}) usuarios,
        (SELECT count(*)::int FROM gas_umbrales WHERE programa_id IN ${sql(ids.length ? ids : [randomUUID()])}) umbrales`;
      console.log('Limpieza:', q);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', esperado: '0/0/0', obtenido: JSON.stringify(q), resultado: q.programas + q.usuarios + q.umbrales === 0 ? 'Aprobado' : 'Fallido' });
    } catch (e) {
      console.error('Limpieza falló:', e.message);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', obtenido: e.message, resultado: 'Fallido' });
    }
    await sql.end();
    fs.writeFileSync(path.join(OUT, 'EV-CP-331-341_api_ui_r1.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
