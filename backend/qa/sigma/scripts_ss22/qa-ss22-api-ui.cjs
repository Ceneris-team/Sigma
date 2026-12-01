/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-255 · SS-22 (SS HU-21) · CP-321 a CP-330 por HTTP real y en pantalla.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss22-api-ui.cjs <url-front> <url-api> <DATABASE_URL> <carpeta-evidencias>
 *
 * Crea dos organizaciones desechables QA-SS22-A/B-*, con el módulo analisis_datos activo,
 * un administrador en cada una y un líder (solo equipos:ver) en A, usuarios
 * qa-ss22-*@sigma.test. Al final las borra y comprueba que no quede nada.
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
const CLAVE = 'QaSs22!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const R = '/monitoreo/analisis-datos/detectores';
const hoyLima = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });
const dia = (d) => new Date(Date.parse(`${hoyLima()}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
const cuerpo = (c = {}) => ({ serie: `SS22-${SUF}-1`, marca: 'Blackline', modelo: 'G7c', fechaCalibracion: dia(-30), fechaVencimiento: dia(300), ...c });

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
    const roles = Object.fromEntries((await sql`SELECT id, nombre FROM roles WHERE nombre IN ('administrador','lider_proyecto')`).map((r) => [r.nombre, r.id]));
    const h = await bcrypt.hash(CLAVE, 10);
    for (const k of ['A', 'B']) {
      const id = randomUUID();
      const codigo = `QA-SS22-${k}-${SUF}`;
      await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS22 ' + k})`;
      await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${'QA SS22 ' + k}, ${codigo}, true, true)`;
      await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
      orgs[k] = { id, codigo };
    }
    const nuevo = async (quien, rol, k) => {
      const email = `qa-ss22-${quien}-${SUF}@sigma.test`.toLowerCase();
      const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${roles[rol]}, ${'QA ' + quien}, 'SS22', ${email}, ${h}, true, ${orgs[k].id}) RETURNING id`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${orgs[k].id}, ${roles[rol]}, true) ON CONFLICT DO NOTHING`;
      emails.push(email);
      return email;
    };
    const cuentas = { adminA: await nuevo('admin-a', 'administrador', 'A'), liderA: await nuevo('lider-a', 'lider_proyecto', 'A'), adminB: await nuevo('admin-b', 'administrador', 'B') };
    console.log(`Organizaciones ${orgs.A.codigo} y ${orgs.B.codigo}. Espera de 61 s por la caché de programas.`);
    await new Promise((r) => setTimeout(r, 61_000));

    const sesion = async (email) => {
      const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: CLAVE }) });
      if (r.status >= 300) throw new Error(`login ${email}: ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    };
    const llamar = async (cookie, metodo, ruta, data, crudo) => {
      const r = await fetch(`${API}${R}${ruta ?? ''}`, { method: metodo, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json' },
        body: crudo !== undefined ? crudo : data === undefined ? undefined : JSON.stringify(data) });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { j = t; }
      return { status: r.status, body: j };
    };
    const msj = (b) => [b?.message].flat().join(' | ');
    const A = await sesion(cuentas.adminA);
    const B = await sesion(cuentas.adminB);
    const L = await sesion(cuentas.liderA);
    const lista = async (c = A) => (await llamar(c, 'GET')).body;

    // CP-321 · obligatorios
    for (const campo of ['serie', 'marca', 'modelo', 'fechaCalibracion', 'fechaVencimiento']) {
      const c = cuerpo({ serie: `SS22-${SUF}-OB` }); delete c[campo];
      const r = await llamar(A, 'POST', '', c);
      anotar('CP-321', `sin ${campo}`, '400 en español', `${r.status} «${msj(r.body)}»`, r.status === 400 && !/should|must/i.test(msj(r.body)));
      const r2 = await llamar(A, 'POST', '', cuerpo({ serie: `SS22-${SUF}-OB`, [campo]: '   ' }));
      anotar('CP-321', `${campo} solo espacios`, '400', `${r2.status} «${msj(r2.body)}»`, r2.status === 400);
    }
    for (const [n, v] of [['omitido', undefined], ['null', null], ['vacío', ''], ['espacios', '  ']]) {
      const c = cuerpo({ serie: `SS22-${SUF}-BUMP-${n}` }); if (v !== undefined) c.ultimoBump = v;
      const r = await llamar(A, 'POST', '', c);
      anotar('CP-321', `bump opcional ${n}`, '201 y ultimoBump null', `${r.status} ultimoBump=${r.body?.ultimoBump}`, r.status === 201 && r.body?.ultimoBump === null);
    }
    anotar('CP-321', 'sin datos registrados por los 400', '0 filas -OB', `${(await lista()).filter((d) => d.serie.endsWith('-OB')).length}`, (await lista()).every((d) => !d.serie.endsWith('-OB')));

    // CP-323 · registro válido
    const r1 = await llamar(A, 'POST', '', cuerpo({ serie: `  SS22-${SUF}-OK `, marca: ' Crowcon ', modelo: ' Gasman ', ultimoBump: `${dia(-1)}T08:30` }));
    anotar('CP-323', 'alta válida', '201 recortado y vigente', `${r1.status} serie=«${r1.body?.serie}» marca=«${r1.body?.marca}» estado=${r1.body?.estado} bump=${r1.body?.ultimoBump}`,
      r1.status === 201 && r1.body.serie === `SS22-${SUF}-OK` && r1.body.marca === 'Crowcon' && r1.body.estado === 'vigente' && r1.body.ultimoBump === `${dia(-1)}T08:30:00`);
    const enLista = (await lista()).find((d) => d.id === r1.body?.id);
    anotar('CP-323', 'el GET lo devuelve igual', 'mismo detector', enLista ? 'presente' : 'ausente', !!enLista && JSON.stringify(enLista) === JSON.stringify(r1.body));
    const [fila] = await sql`SELECT serie, marca, modelo, fecha_calibracion::text fc, ultimo_bump::text b, programa_id FROM gas_detectores WHERE id = ${r1.body.id}`;
    anotar('CP-323', 'fila en gas_detectores', 'programa A, recortada', JSON.stringify({ ...fila, programa_id: fila?.programa_id === orgs.A.id ? 'A' : fila?.programa_id }), fila?.programa_id === orgs.A.id && fila.serie === `SS22-${SUF}-OK`);

    // CP-322 · unicidad
    for (const s of [`SS22-${SUF}-OK`, `ss22-${SUF.toLowerCase()}-ok`, `   SS22-${SUF}-OK   `]) {
      const r = await llamar(A, 'POST', '', cuerpo({ serie: s, marca: 'Otra' }));
      anotar('CP-322', `duplicado «${s}»`, '409', `${r.status} «${msj(r.body)}»`, r.status === 409);
    }
    const otra = await llamar(B, 'POST', '', cuerpo({ serie: `SS22-${SUF}-OK` }));
    anotar('CP-322', 'misma serie en el programa B', '201', `${otra.status}`, otra.status === 201);
    const nOk = (await lista()).filter((d) => d.serie.toLowerCase() === `ss22-${SUF.toLowerCase()}-ok`).length;
    anotar('CP-322', 'una sola fila en A', '1', `${nOk}`, nOk === 1);

    // CP-324 · inválidos que SS-83 debía cerrar
    const invalidos = [
      ['año 0000', cuerpo({ fechaCalibracion: '0000-01-01' })],
      ['bump 24:00', cuerpo({ ultimoBump: `${dia(-1)}T24:00` })],
      ['bump 23:60', cuerpo({ ultimoBump: `${dia(-1)}T23:60` })],
      ['bump número', cuerpo({ ultimoBump: 123 })],
      ['bump objeto', cuerpo({ ultimoBump: { a: 1 } })],
      ['serie número', cuerpo({ serie: 12345 })],
      ['2027-02-29', cuerpo({ fechaVencimiento: '2027-02-29' })],
      ['vence antes de calibrar', cuerpo({ fechaCalibracion: dia(-5), fechaVencimiento: dia(-6) })],
      ['calibración futura', cuerpo({ fechaCalibracion: dia(1), fechaVencimiento: dia(300) })],
      ['serie de 61', cuerpo({ serie: 'S'.repeat(61) })],
    ];
    for (const [n, c] of invalidos) {
      const r = await llamar(A, 'POST', '', c);
      anotar('CP-324', n, '400', `${r.status} «${msj(r.body)}»`, r.status === 400);
    }
    for (const [n, crudo] of [['cuerpo arreglo', '[]'], ['cuerpo null', 'null'], ['cuerpo texto', '"DET"'], ['cuerpo número', '7'], ['JSON roto', '{"serie":']]) {
      const r = await llamar(A, 'POST', '', undefined, crudo);
      anotar('CP-324', n, '400 (nunca 500)', `${r.status} «${msj(r.body)}»`, r.status === 400);
    }
    const total = (await lista()).length;
    anotar('CP-324', 'ningún inválido quedó guardado', '5 detectores en A (4 bump + OK, ningún inválido)', `${total}`, total === 5);

    // CP-325 · programa del contexto y permisos
    const pid = await llamar(A, 'POST', '', cuerpo({ serie: `SS22-${SUF}-PID`, programaId: orgs.B.id }));
    anotar('CP-325', 'programaId en el cuerpo', '400', `${pid.status} «${msj(pid.body)}»`, pid.status === 400, { mensajeEnEspanol: !/should not exist/.test(msj(pid.body)) });
    const lid = await llamar(L, 'POST', '', cuerpo({ serie: `SS22-${SUF}-LID` }));
    anotar('CP-325', 'líder sin equipos:crear', '403', `${lid.status}`, lid.status === 403);
    const lidGet = await llamar(L, 'GET');
    anotar('CP-325', 'líder consulta (equipos:ver)', '200', `${lidGet.status}`, lidGet.status === 200);
    const anon = await llamar(null, 'POST', '', cuerpo({ serie: `SS22-${SUF}-ANON` }));
    anotar('CP-325', 'sin sesión', '401', `${anon.status}`, anon.status === 401);

    // CP-326 · concurrencia por HTTP
    let okc = 0;
    for (let i = 0; i < 5; i++) {
      const s = `SS22-${SUF}-C${i}`;
      const rs = await Promise.all([llamar(A, 'POST', '', cuerpo({ serie: s })), llamar(A, 'POST', '', cuerpo({ serie: ` ${s.toLowerCase()} ` }))]);
      const st = rs.map((r) => r.status).sort().join('+');
      if (st === '201+409') okc++;
      anotar('CP-326', `ronda ${i + 1}: 2 altas simultáneas`, '201+409', st, st === '201+409');
    }

    // CP-327 · aislamiento
    const listaB = await lista(B);
    const idsA = new Set((await lista()).map((d) => d.id));
    const fuga = listaB.filter((d) => idsA.has(d.id));
    anotar('CP-327', 'B no ve los detectores de A', '0 ids de A en B; B solo ve el suyo', `${fuga.length} de A (B tiene ${listaB.length}: ${listaB.map((d) => d.id === otra.body?.id ? 'el suyo' : d.serie).join(', ')})`,
      fuga.length === 0 && listaB.length === 1 && listaB[0].id === otra.body?.id);
    const putB = await llamar(B, 'PUT', `/${r1.body.id}`, cuerpo({ serie: `SS22-${SUF}-OK` }));
    anotar('CP-327', 'B edita un id de A', '404', `${putB.status}`, putB.status === 404);

    // CP-330 · edición
    const cambiaSerie = await llamar(A, 'PUT', `/${r1.body.id}`, cuerpo({ serie: `SS22-${SUF}-OTRA` }));
    anotar('CP-330', 'PUT cambia la serie', '400', `${cambiaSerie.status} «${msj(cambiaSerie.body)}»`, cambiaSerie.status === 400);
    const put24 = await llamar(A, 'PUT', `/${r1.body.id}`, cuerpo({ serie: `SS22-${SUF}-OK`, ultimoBump: `${dia(-1)}T24:00:00` }));
    anotar('CP-330', 'PUT con bump 24:00', '400', `${put24.status}`, put24.status === 400);
    const putOk = await llamar(A, 'PUT', `/${r1.body.id}`, cuerpo({ serie: ` ss22-${SUF.toLowerCase()}-ok `, modelo: ' Gasman Pro ' }));
    anotar('CP-330', 'PUT completa y recorta', '200, modelo recortado, misma identidad de serie', `${putOk.status} modelo=«${putOk.body?.modelo}» serie=«${putOk.body?.serie}»`,
      putOk.status === 200 && putOk.body.modelo === 'Gasman Pro' && putOk.body.serie.toLowerCase() === `ss22-${SUF.toLowerCase()}-ok`);
    resultados.push({ cp: 'CP-330', que: 'OBS: el PUT reescribe las mayúsculas de la serie guardada', esperado: `SS22-${SUF}-OK (texto original)`, obtenido: putOk.body?.serie, resultado: putOk.body?.serie === `SS22-${SUF}-OK` ? 'Aprobado' : 'Observación' });

    // CP-328 a CP-330 · pantalla
    const browser = await chromium.launch({ channel: 'msedge' });
    const entrar = async (email) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
      const page = await ctx.newPage();
      await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle' });
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(CLAVE);
      await page.locator('button[type="submit"]').click();
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
      await page.goto(`${FRONT}/espacios/${orgs.A.codigo}/analisis-datos/detectores`, { waitUntil: 'networkidle', timeout: 120_000 });
      await page.getByRole('heading', { name: 'Catálogo de detectores' }).waitFor({ timeout: 90_000 });
      await page.waitForTimeout(1500);
      return { ctx, page };
    };
    const foto = (page, n) => page.screenshot({ path: path.join(OUT, n), fullPage: true });
    const llenar = async (page, v) => {
      for (const [k, x] of Object.entries(v)) await page.locator(`input[name="${k}"]`).fill(x);
    };
    {
      const { ctx, page } = await entrar(cuentas.adminA);
      await foto(page, 'EV-CP-328-01_catalogo_inicial_r1.png');
      const serieUi = `SS22-${SUF}-UI`;
      await page.getByRole('button', { name: 'Registrar detector' }).click();
      await llenar(page, { serie: `  ${serieUi} `, marca: 'Honeywell', modelo: 'BW Clip', fechaCalibracion: dia(-10), fechaVencimiento: dia(20) });
      await foto(page, 'EV-CP-328-02_formulario_lleno_r1.png');
      await page.getByRole('button', { name: 'Guardar detector' }).click();
      await page.getByRole('status').filter({ hasText: 'Detector guardado.' }).waitFor({ timeout: 15_000 });
      const filaUi = page.locator('tbody tr', { hasText: serieUi });
      const ok = (await filaUi.count()) === 1;
      const textoFila = ok ? (await filaUi.innerText()).replace(/\s+/g, ' ') : '';
      await foto(page, 'EV-CP-328-03_guardado_en_consulta_r1.png');
      anotar('CP-328', 'alta desde el formulario aparece en la consulta', '«Detector guardado.» y 1 fila', `${ok ? 'fila: ' + textoFila : 'sin fila'}`, ok && /por vencer/i.test(textoFila), { textoFila });
      await page.getByRole('searchbox').fill('honeywell');
      await page.waitForTimeout(500);
      const filtradas = await page.locator('tbody tr').count();
      await foto(page, 'EV-CP-328-04_busqueda_r1.png');
      anotar('CP-328', 'búsqueda por marca', '1 fila', `${filtradas}`, filtradas === 1);
      await page.getByRole('searchbox').fill('');

      // CP-329 · duplicado e incompletos en pantalla
      await page.getByRole('button', { name: 'Registrar detector' }).click();
      await llenar(page, { serie: serieUi.toLowerCase(), marca: 'Otra', modelo: 'X', fechaCalibracion: dia(-10), fechaVencimiento: dia(20) });
      await page.getByRole('button', { name: 'Guardar detector' }).click();
      await page.waitForTimeout(2000);
      const errDup = (await page.locator('body').innerText()).match(/Ya existe[^\n]*/)?.[0] ?? '';
      await foto(page, 'EV-CP-329-01_duplicado_r1.png');
      anotar('CP-329', 'duplicado en pantalla', 'mensaje de serie existente y sin fila nueva', errDup || 'sin mensaje', !!errDup && (await page.locator('tbody tr', { hasText: new RegExp(serieUi, 'i') }).count()) === 1);
      await page.getByRole('button', { name: 'Cancelar' }).click();

      let peticiones = 0;
      page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/detectores')) peticiones++; });
      await page.getByRole('button', { name: 'Registrar detector' }).click();
      await llenar(page, { serie: `SS22-${SUF}-INC`, marca: '', modelo: 'X', fechaCalibracion: dia(-10), fechaVencimiento: dia(20) });
      await page.getByRole('button', { name: 'Guardar detector' }).click();
      await page.waitForTimeout(1000);
      const validacion = await page.locator('input[name="marca"]').evaluate((e) => e.validationMessage);
      await foto(page, 'EV-CP-329-02_marca_vacia_r1.png');
      anotar('CP-329', 'marca vacía', 'el navegador lo impide y no se envía', `peticiones=${peticiones} «${validacion}»`, peticiones === 0 && !!validacion);
      await page.locator('input[name="marca"]').fill('   ');
      await page.getByRole('button', { name: 'Guardar detector' }).click();
      await page.waitForTimeout(2000);
      const errEsp = await page.locator('[role="alert"], .text-red-600, [class*="error" i]').allInnerTexts().catch(() => []);
      const cuerpoTxt = await page.locator('body').innerText();
      const errMarca = cuerpoTxt.match(/[^\n]*marca[^\n]*/i)?.[0] ?? '';
      await foto(page, 'EV-CP-329-03_marca_espacios_r1.png');
      anotar('CP-329', 'marca solo espacios', 'mensaje de marca obligatoria y sin fila', `peticiones=${peticiones} «${errMarca}»`, peticiones === 1 && /obligatoria/i.test(cuerpoTxt) && (await page.locator('tbody tr', { hasText: `SS22-${SUF}-INC` }).count()) === 0, { errEsp });
      await page.getByRole('button', { name: 'Cancelar' }).click();

      // CP-330 · edición: serie de solo lectura
      await page.getByRole('button', { name: `Editar detector ${serieUi}` }).click();
      const ro = await page.locator('input[name="serie"]').evaluate((e) => e.readOnly);
      await foto(page, 'EV-CP-330-01_edicion_serie_readonly_r1.png');
      anotar('CP-330', 'en la edición la serie es de solo lectura', 'readOnly', `${ro}`, ro === true);
      await ctx.close();
    }
    {
      const { ctx, page } = await entrar(cuentas.liderA);
      const btn = await page.getByRole('button', { name: 'Registrar detector' }).count();
      const filasL = await page.locator('tbody tr').count();
      await foto(page, 'EV-CP-325-01_lider_sin_registrar_r1.png');
      anotar('CP-325', 'el líder consulta pero no ve «Registrar detector»', '0 botones y filas visibles', `botones=${btn} filas=${filasL}`, btn === 0 && filasL > 0);
      await ctx.close();
    }
    await browser.close();
  } finally {
    // Limpieza: detectores, usuarios y organizaciones de esta corrida.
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
        (SELECT count(*)::int FROM programas WHERE codigo LIKE ${'QA-SS22-%-' + SUF}) programas,
        (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'qa-ss22-%-' + SUF.toLowerCase() + '@sigma.test'}) usuarios,
        (SELECT count(*)::int FROM gas_detectores WHERE serie ILIKE ${'%SS22-' + SUF + '%'}) detectores`;
      console.log('Limpieza:', q);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', esperado: '0/0/0', obtenido: JSON.stringify(q), resultado: q.programas + q.usuarios + q.detectores === 0 ? 'Aprobado' : 'Fallido' });
    } catch (e) {
      console.error('Limpieza falló:', e.message);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', obtenido: e.message, resultado: 'Fallido' });
    }
    await sql.end();
    fs.writeFileSync(path.join(OUT, 'EV-CP-321-330_api_ui_r1.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
