/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-21 (SS HU-19) · Ronda 3 · CP-380 por HTTP real y en pantalla (Edge) + aislamiento (CP-379).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss21-ui-r3.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta-evidencias>
 *
 * Crea dos espacios desechables QA-SS21-A/B-* con el módulo analisis_datos:
 *   A · inventario Blackline: OK (única), AMB y «amb » (ambigua, dos activas); Crowcon: CW.
 *       usuarios: monitorista (actor de la HU; con campo:gases_importar desde bc39dbe1) y administrador (flujo).
 *   B · inventario Crowcon: ISO (no debe ofrecerse ni aceptarse en A).
 * Flujo: lote Blackline (OK + NEW + AMB) → pantalla Identificar → corregir catálogo → reimportar →
 *        lote Crowcon sin serie → elegir detector → comprobar lecturas en la base. Al final borra todo.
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
const api = {};
function anotar(cp, que, esperado, obtenido, ok) {
  resultados.push({ cp, que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido' });
  console.log(`${ok ? '✓' : '✕'} ${cp} · ${que} → ${obtenido}`);
}
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Los tres exports Blackline con 31 lecturas (06:00–06:30, 1/min) por serie. */
async function blackline(series, prefijo) {
  const formatos = [
    ['STEL', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Sensor Units']],
    ['Device Log', ['Date/Time', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit']],
    ['Device Report', ['User_DateTime', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit']],
  ];
  const rutas = [];
  for (const [nombre, enc] of formatos) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow(enc);
    for (const s of series) for (let m = 360; m <= 390; m++) ws.addRow([`2026-11-20 ${hhmm(m)}:00`, s, 'SO2', 0.5 + (m % 3) * 0.1, 'ppm']);
    const ruta = path.join(OUT, `_tmp_${prefijo}${nombre}.xlsx`);
    await wb.xlsx.writeFile(ruta);
    rutas.push(ruta);
  }
  return rutas;
}
const crowconCsv = (nombre) => {
  const filas = ['Time,SO2 (ppm)'];
  for (let m = 360; m <= 390; m++) filas.push(`21/11/2026 ${hhmm(m)}:00,${(0.4 + (m % 3) * 0.2).toFixed(1)}`);
  const ruta = path.join(OUT, nombre);
  fs.writeFileSync(ruta, filas.join('\r\n'));
  return ruta;
};

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 2, onnotice: () => {} });
  const orgs = {};
  const emails = [];
  const tmp = [];
  try {
    const roles = Object.fromEntries((await sql`SELECT id, nombre FROM roles WHERE nombre IN ('administrador','monitorista')`).map((r) => [r.nombre, r.id]));
    const h = await bcrypt.hash(CLAVE, 10);
    for (const k of ['A', 'B']) {
      const id = randomUUID();
      const codigo = `QA-SS21-${k}-${SUF}`;
      await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS21 ' + k})`;
      await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${'QA SS21 ' + k}, ${codigo}, true, true)`;
      await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
      const [t] = await sql`INSERT INTO tipos_equipo (nombre, programa_id, tenant_id) VALUES ('Detector de gases', ${id}, ${id}) RETURNING id`;
      orgs[k] = { id, codigo, tipo: t.id };
    }
    const equipo = async (k, serie, marca, activo = true) => {
      const [e] = await sql`INSERT INTO equipos (tipo_equipo_id, numero_serie, marca, nombre_modelo, activo, programa_id, tenant_id)
        VALUES (${orgs[k].tipo}, ${serie}, ${marca}, 'QA', ${activo}, ${orgs[k].id}, ${orgs[k].id}) RETURNING id`;
      return e.id;
    };
    const ids = {
      ok: await equipo('A', S('OK'), 'Blackline'),
      amb1: await equipo('A', S('AMB'), 'Blackline'),
      amb2: await equipo('A', S('AMB').toLowerCase() + ' ', 'Blackline'),
      cw: await equipo('A', S('CW'), 'Crowcon'),
      iso: await equipo('B', S('ISO'), 'Crowcon'),
    };
    const nuevo = async (quien, rol, k) => {
      const email = `qa-ss21-${quien}-${SUF}@sigma.test`.toLowerCase();
      const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${roles[rol]}, ${'QA ' + quien}, 'SS21', ${email}, ${h}, true, ${orgs[k].id}) RETURNING id`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${orgs[k].id}, ${roles[rol]}, true) ON CONFLICT DO NOTHING`;
      emails.push(email);
      return email;
    };
    const cuentas = { monA: await nuevo('mon-a', 'monitorista', 'A'), adminA: await nuevo('admin-a', 'administrador', 'A'), adminB: await nuevo('admin-b', 'administrador', 'B') };
    console.log(`Espacios ${orgs.A.codigo} y ${orgs.B.codigo}. Espera a que la API arranque.`);
    for (;;) { if (await fetch(`${API}/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }

    const sesion = async (email) => {
      const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: CLAVE }) });
      if (r.status >= 300) throw new Error(`login ${email}: ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    };
    const enviar = async (cookie, ruta, rutas, extra = {}) => {
      const f = new FormData();
      for (const p of rutas) f.append('archivos', new Blob([fs.readFileSync(p)]), path.basename(p).replace(/^_tmp_/, ''));
      for (const [k, v] of Object.entries(extra)) f.append(k, v);
      const r = await fetch(`${API}${G}/${ruta}`, { method: 'POST', headers: { cookie }, body: f });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { j = t; }
      return { status: r.status, body: j };
    };
    const lecturasPorEquipo = async (k) => Object.fromEntries((await sql`SELECT equipo, count(*)::int n FROM gas_lecturas WHERE programa_id = ${orgs[k].id} GROUP BY equipo ORDER BY equipo`).map((r) => [r.equipo, r.n]));
    const MON = await sesion(cuentas.monA);
    const M = await sesion(cuentas.adminA);

    const loteBl = await blackline([S('OK'), S('NEW'), S('AMB')], 'QA-SS21-');
    tmp.push(...loteBl);
    const csv = crowconCsv('_tmp_QA-SS21-turno-sin-serie.csv');
    tmp.push(csv);

    // ── API real ──
    {
      const rMon = await enviar(MON, 'revisar-detectores', loteBl);
      api.monitorista = [rMon.status, rMon.body?.message];
      anotar('CP-408', 'API · el monitorista (actor de la HU) revisa los detectores de su lote', 'puede revisar e importar (actor de la HU)', JSON.stringify(api.monitorista), rMon.status < 300);
      const r = await enviar(M, 'revisar-detectores', loteBl);
      const p = r.body?.pendientes ?? [];
      api.revisar_blackline = { status: r.status, pendientes: p, catalogo: (r.body?.catalogo ?? []).map((d) => d.numeroSerie) };
      anotar('CP-380', 'API · revisar-detectores con OK + NEW + AMB (administrador A)', 'OK identificado; NEW pendiente sin motivo; AMB pendiente con motivo «ambiguo»',
        `${r.status} · ${JSON.stringify(p.map((x) => [x.numeroSerie, x.motivo ?? '-']))}`,
        r.status < 300 && p.length === 2 && p.some((x) => x.numeroSerie === S('NEW') && !x.motivo) && p.some((x) => x.numeroSerie === S('AMB') && x.motivo === 'ambiguo'));
      const sinElegir = await enviar(M, 'importar-lote', loteBl);
      const conAlta = await enviar(M, 'importar-lote', loteBl, { detectores: JSON.stringify([{ clave: `blackline:${S('NEW')}`, registrar: true }, { clave: `blackline:${S('AMB')}`, registrar: true }]) });
      api.importar_bloqueado = { sinElegir: [sinElegir.status, sinElegir.body?.code], conAlta: [conAlta.status, conAlta.body?.code, conAlta.body?.message] };
      anotar('CP-376', 'API · importar-lote con la ambigüedad sin resolver (con y sin alta explícita)', '409 y nada guardado; con alta explícita 409 DETECTOR_AMBIGUO',
        JSON.stringify(api.importar_bloqueado) + ` · lecturas A=${JSON.stringify(await lecturasPorEquipo('A'))}`,
        sinElegir.status === 409 && conAlta.status === 409 && conAlta.body?.code === 'DETECTOR_AMBIGUO' && Object.keys(await lecturasPorEquipo('A')).length === 0);
      const ajeno = await enviar(M, 'importar-lote', [csv], { detectores: JSON.stringify([{ clave: 'archivo:0', equipoId: ids.iso }]) });
      const revCw = await enviar(M, 'revisar-detectores', [csv]);
      api.aislamiento = { importarConEquipoDeB: [ajeno.status, ajeno.body?.message], catalogoA: (revCw.body?.catalogo ?? []).map((d) => d.numeroSerie) };
      anotar('CP-379', 'API · administrador A usa el UUID del detector de B y lista su catálogo', '400 «este espacio» y el catálogo de A no trae la serie de B',
        JSON.stringify(api.aislamiento), ajeno.status === 400 && !api.aislamiento.catalogoA.includes(S('ISO')));
    }

    // ── Pantalla (Edge) ──
    const browser = await chromium.launch({ channel: 'msedge' });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await ctx.newPage();
      for (let intento = 1; ; intento++) {
        await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(2500);
        await page.locator('input[type="email"]').fill(cuentas.adminA);
        await page.locator('input[type="password"]').fill(CLAVE);
        await page.locator('button[type="submit"]').click();
        try { await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }); break; } catch (e) { if (intento >= 3) throw e; }
      }
      const foto = (n) => page.screenshot({ path: path.join(OUT, n), fullPage: true });
      const seccion = page.locator('section[aria-labelledby="subir-archivos-titulo"]');
      const titulo = async () => (await page.locator('#subir-archivos-titulo').textContent().catch(() => ''))?.trim();
      const botonImportar = page.getByRole('button', { name: /Importar lote|Importar de todos modos/ });
      const abrir = async (marca, rutas) => {
        await page.goto(`${FRONT}/espacios/${orgs.A.codigo}/analisis-datos/importar`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(3000);
        await page.getByRole('radio', { name: new RegExp(marca) }).first().click();
        await page.waitForTimeout(1500);
        await page.locator('input[type="file"]').first().setInputFiles(rutas);
        await page.waitForTimeout(4000);
      };
      const terminarImportacion = async () => {
        for (let i = 0; i < 4; i++) {
          if (!(await botonImportar.isVisible().catch(() => false))) break;
          if (!(await botonImportar.isEnabled())) break;
          await botonImportar.click();
          await page.waitForTimeout(6000);
        }
      };

      // 1 · Blackline con ambigüedad
      await abrir('Blackline', loteBl);
      textos.archivos_blackline = (await seccion.innerText()).replace(/\n+/g, ' / ');
      await botonImportar.click();
      await page.waitForTimeout(5000);
      const tit1 = await titulo();
      const fsAmb = page.locator('fieldset', { hasText: `Blackline · ${S('AMB')}` });
      const fsNew = page.locator('fieldset', { hasText: `Blackline · ${S('NEW')}` });
      const fsOk = page.locator('fieldset', { hasText: `Blackline · ${S('OK')}` });
      const alertaAmb = (await fsAmb.locator('[role="alert"]').textContent().catch(() => ''))?.replace(/\s+/g, ' ').trim();
      const checksAmb = await fsAmb.locator('input[type="checkbox"]').count();
      const checkNew = fsNew.locator('input[type="checkbox"]');
      textos.identificar_blackline = (await seccion.innerText()).replace(/\n+/g, ' / ');
      await foto('EV-CP-380_identificar_blackline_ambiguo_r3.png');
      anotar('CP-380', 'Pantalla · Identifica los detectores (Blackline OK + NEW + AMB)', 'título «Identifica los detectores»; AMB con alerta y sin casilla; NEW con casilla; OK no aparece',
        `título «${tit1}» · alerta AMB «${alertaAmb}» · casillas AMB=${checksAmb} · casilla NEW=${await checkNew.count()} · OK listado=${await fsOk.count()}`,
        tit1 === 'Identifica los detectores' && /varios detectores activos/.test(alertaAmb ?? '') && checksAmb === 0 && (await checkNew.count()) === 1 && (await fsOk.count()) === 0);
      await checkNew.check();
      await page.waitForTimeout(800);
      const habilitadoConAmb = await botonImportar.isEnabled();
      await foto('EV-CP-380_ambiguo_bloquea_importar_r3.png');
      anotar('CP-380', 'Pantalla · marcar el alta de NEW con AMB sin resolver', '«Importar lote» deshabilitado (la ambigüedad no se resuelve desde aquí)',
        `habilitado=${habilitadoConAmb}`, habilitadoConAmb === false);

      // 2 · Corrección del catálogo y nueva revisión
      await sql`UPDATE equipos SET activo = false WHERE id = ${ids.amb2}`;
      await page.getByRole('button', { name: 'Volver a los archivos' }).click();
      await page.waitForTimeout(1500);
      await botonImportar.click();
      await page.waitForTimeout(5000);
      const pendientes2 = await seccion.locator('fieldset legend').allTextContents();
      textos.identificar_tras_correccion = (await seccion.innerText()).replace(/\n+/g, ' / ');
      await foto('EV-CP-380_tras_corregir_catalogo_r3.png');
      anotar('CP-376', 'Pantalla · tras desactivar el duplicado y volver a revisar', 'solo queda NEW por confirmar',
        JSON.stringify(pendientes2), pendientes2.length === 1 && pendientes2[0].includes(S('NEW')));
      await fsNew.locator('input[type="checkbox"]').check();
      await page.waitForTimeout(800);
      await terminarImportacion();
      await page.waitForTimeout(3000);
      textos.resultado_blackline = (await page.locator('main').innerText().catch(() => '')).replace(/\n+/g, ' / ').slice(0, 2000);
      await foto('EV-CP-380_importado_blackline_r3.png');
      const lecA1 = await lecturasPorEquipo('A');
      const eqA = (await sql`SELECT numero_serie, activo FROM equipos WHERE programa_id = ${orgs.A.id} ORDER BY numero_serie`).map((e) => `${e.numero_serie}${e.activo ? '' : ' (inactivo)'}`);
      api.blackline_guardado = { lecturas: lecA1, equipos: eqA };
      anotar('CP-373', 'Base · lecturas del lote Blackline por detector tras importar desde la pantalla', `31 lecturas para cada una: ${S('OK')}, ${S('NEW')} y ${S('AMB')} (la serie activa)`,
        JSON.stringify(api.blackline_guardado),
        lecA1[S('OK')] === 31 && lecA1[S('NEW')] === 31 && lecA1[S('AMB')] === 31 && Object.keys(lecA1).length === 3 && eqA.includes(S('NEW')));

      // 3 · Crowcon sin serie: elegir del catálogo; B no se ofrece
      await abrir('Crowcon', [csv]);
      await botonImportar.click();
      await page.waitForTimeout(5000);
      const tit3 = await titulo();
      const select = seccion.locator('select').first();
      const opciones = (await select.locator('option').allTextContents()).map((o) => o.trim());
      const deshabilitadoSinElegir = !(await botonImportar.isEnabled());
      textos.identificar_crowcon = (await seccion.innerText()).replace(/\n+/g, ' / ');
      await foto('EV-CP-380_identificar_crowcon_r3.png');
      anotar('CP-380', 'Pantalla · Crowcon sin serie', 'pide elegir; opciones de A (CW) y «Registrar…»; sin la serie de B ni de otra marca; botón deshabilitado sin elegir',
        `título «${tit3}» · opciones=${JSON.stringify(opciones)} · deshabilitado=${deshabilitadoSinElegir}`,
        tit3 === 'Identifica los detectores' && opciones.some((o) => o.startsWith(S('CW'))) && !opciones.some((o) => o.includes(S('ISO'))) && !opciones.some((o) => o.includes(S('OK'))) && deshabilitadoSinElegir);
      anotar('CP-379', 'Pantalla · el selector de A no ofrece el detector de B', `sin ${S('ISO')}`, JSON.stringify(opciones), !opciones.some((o) => o.includes(S('ISO'))));
      await select.selectOption(ids.cw);
      await page.waitForTimeout(800);
      await terminarImportacion();
      await page.waitForTimeout(3000);
      await foto('EV-CP-380_importado_crowcon_r3.png');
      const lecA2 = await lecturasPorEquipo('A');
      api.crowcon_guardado = lecA2;
      anotar('CP-375', 'Base · el CSV sin serie queda asociado al detector elegido, no al nombre del archivo', `31 lecturas en ${S('CW')}; ninguna con el nombre del CSV`,
        JSON.stringify(lecA2), lecA2[S('CW')] === 31 && !Object.keys(lecA2).some((e) => /turno/i.test(e)));
      await ctx.close();
    } finally {
      await browser.close();
    }
    fs.writeFileSync(path.join(OUT, 'EV-CP-380_textos_pantalla_r3.json'), JSON.stringify(textos, null, 2));
  } finally {
    for (const t of tmp) fs.rmSync(t, { force: true });
    const idsOrg = Object.values(orgs).map((o) => o.id);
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
        if (idsOrg.length) {
          for (const { t } of await tx`
            SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables tb USING (table_name, table_schema)
            WHERE c.column_name IN ('programa_id') AND c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'`) {
            await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = ANY($1::uuid[])`, [idsOrg]);
          }
          await tx`DELETE FROM programas WHERE id IN ${tx(idsOrg)}`;
          await tx`DELETE FROM organizaciones WHERE id IN ${tx(idsOrg)}`;
        }
      });
      const [q] = await sql`SELECT
        (SELECT count(*)::int FROM programas WHERE codigo LIKE ${'QA-SS21-%-' + SUF}) programas,
        (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'qa-ss21-%-' + SUF.toLowerCase() + '@sigma.test'}) usuarios,
        (SELECT count(*)::int FROM equipos WHERE numero_serie ILIKE ${'%SS21-' + SUF + '%'}) equipos`;
      console.log('Limpieza:', q);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', esperado: '0/0/0', obtenido: JSON.stringify(q), resultado: q.programas + q.usuarios + q.equipos === 0 ? 'Aprobado' : 'Fallido' });
    } catch (e) {
      console.error('Limpieza falló:', e.message);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', obtenido: e.message, resultado: 'Fallido' });
    }
    await sql.end();
    const n = process.env.QA_CORRIDA ?? '1';
    fs.writeFileSync(path.join(OUT, `EV-CP-380_api_ui_r3_corrida${n}.json`), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados, datosApi: api }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
