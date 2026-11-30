// SS-252 · QA de SS-15 (SS HU-08) · comando habilitar-minsur-gases.mjs y reversión 0130.
// Ejecuta el comando del dev tal cual (child_process) contra clones desechables del clúster QA.
//
//   node qa-ss15-migracion.mjs a      <evidencias>   escenario A: MINSUR no existe (sigma_ss15_a + clones negativos)
//   node qa-ss15-migracion.mjs b      <evidencias>   escenario B: MINSUR ya tiene datos (sigma_ss15)
//   node qa-ss15-migracion.mjs b-down <evidencias>   reversión manual 0130 sobre B ya migrado
//
// Casos: CP-307 a CP-314 (CP-313 en b-down). Lee las fotos «antes» de qa-ss15-sembrar.mjs.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BACKEND, PG, conectar, urlBase, conteos, huellas, registrador, TABLAS } from './lib-ss15.mjs';

const [fase, EV] = process.argv.slice(2);
if (!['a', 'b', 'b-down'].includes(fase) || !EV) throw new Error('Uso: node qa-ss15-migracion.mjs a|b|b-down <evidencias>');
mkdirSync(EV, { recursive: true });
const { resultados, log, anota, registra } = registrador();
const COMANDO = join(BACKEND, 'scripts', 'habilitar-minsur-gases.mjs');
const DOWN = join(BACKEND, 'drizzle', '0130_migrar_gases_cv_a_minsur.down.sql');
const salidas = {};

/** Ejecuta el comando del dev con la base indicada; `cuenta` permite usar otro rol. */
function comando(base, args, etiqueta, cuenta) {
  let url = urlBase(base);
  if (cuenta) { const u = new URL(url); u.username = cuenta.usuario; u.password = cuenta.clave; url = u.toString(); }
  const r = spawnSync(process.execPath, [COMANDO, ...args], {
    cwd: BACKEND, encoding: 'utf8', timeout: 120_000,
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_ADMIN: url },
  });
  const salida = { args, status: r.status, stdout: r.stdout, stderr: (r.stderr || '').split('\n').filter((l) => /Error|error:/.test(l)).slice(0, 3).join('\n') };
  salidas[etiqueta] = salida;
  let json = null; try { json = JSON.parse(r.stdout); } catch { /* sin JSON */ }
  return { ...salida, json };
}
const total = (c, codigo) => Object.values(c).reduce((s, t) => s + (t[codigo] ?? 0), 0);
const cvVacio = (c) => TABLAS.every((t) => !(c[t].CV > 0));
const leer = (f) => JSON.parse(readFileSync(join(EV, f), 'utf8'));

async function clonar(origen, destino) {
  if (!/ss15/.test(destino)) throw new Error('Solo clones «ss15».');
  const u = new URL(PG); u.pathname = '/postgres';
  const { postgres } = await import('./lib-ss15.mjs');
  const s = postgres(u.toString(), { max: 1, onnotice: () => {} });
  await s.unsafe(`DROP DATABASE IF EXISTS ${destino}`);
  await s.unsafe(`CREATE DATABASE ${destino} TEMPLATE ${origen}`);
  await s.end();
}

async function visibilidad(sql) {
  return sql`SELECT r.nombre AS rol, m.visible, m.tenant_id = p.tenant_id AS tenant_ok
    FROM programa_rol_modulos m JOIN programas p ON p.id = m.programa_id JOIN roles r ON r.id = m.rol_id
    WHERE p.codigo = 'MINSUR' AND m.modulo_clave = 'analisis_datos' ORDER BY r.nombre`;
}
async function rolesConAcceso(sql) {
  return (await sql`SELECT DISTINCT r.nombre FROM roles r JOIN roles_permisos rp ON rp.rol_id = r.id
    JOIN permisos p ON p.id = rp.permiso_id WHERE p.modulo = 'campo' AND p.accion = 'fichas_revisar' AND r.activo ORDER BY 1`)
    .map((r) => r.nombre);
}
async function trazabilidad(sql) {
  return sql`SELECT tabla, accion, count(*)::int AS n FROM gas_migracion_espacio GROUP BY 1, 2 ORDER BY 1, 2`;
}
/** RLS de la trazabilidad con el rol de la aplicación (sigma_app, sin BYPASSRLS). */
async function rlsTrazabilidad(base) {
  const u = new URL(urlBase(base)); u.username = 'sigma_app'; u.password = process.env.SS15_APP_CLAVE ?? 'qa_ss15_app';
  const { postgres } = await import('./lib-ss15.mjs');
  const app = postgres(u.toString(), { max: 1, onnotice: () => {} });
  const adm = conectar(base);
  const ids = Object.fromEntries((await adm`SELECT codigo, tenant_id FROM programas`).map((p) => [p.codigo, p.tenant_id]));
  await adm.end();
  const ve = async (tenant) => app.begin(async (tx) => {
    if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
    return (await tx`SELECT count(*)::int AS n FROM gas_migracion_espacio`)[0].n;
  });
  const r = { MINSUR: await ve(ids.MINSUR), CV: await ve(ids.CV), SM: await ve(ids.SM), sinTenant: await ve(null) };
  await app.end();
  return r;
}

async function escenarioA() {
  const antes = leer('EV-SS15-siembra_cv.json').estado;
  const base = 'sigma_ss15_a';
  // Clones para los negativos, antes de tocar A.
  for (const n of ['sigma_ss15_a_demo', 'sigma_ss15_a_inactivo', 'sigma_ss15_a_retencion']) await clonar(base, n);
  const sql = conectar(base);
  const modulosOtros = async () => sql`SELECT p.codigo, m.modulo_clave, m.activo FROM programa_modulos m
    JOIN programas p ON p.id = m.programa_id WHERE p.codigo <> 'MINSUR' ORDER BY 1, 2`;
  const otrosAntes = JSON.stringify(await modulosOtros());

  // ── CP-307 · consulta y rechazos ──
  const c0 = await conteos(sql); const h0 = await huellas(sql, 'CV');
  const chk = comando(base, ['--check'], 'CP-307_check');
  const c1 = await conteos(sql); const h1 = await huellas(sql, 'CV');
  const [mn0] = await sql`SELECT count(*)::int AS n FROM programas WHERE codigo = 'MINSUR'`;
  registra('CP-307', '--check informa el estado sin cambiar nada (MINSUR sigue sin existir)',
    'exit 0 · modo consulta · conteos y huellas iguales · MINSUR ausente',
    `exit ${chk.status} · modo ${chk.json?.modo} · iguales ${JSON.stringify(c0) === JSON.stringify(c1) && JSON.stringify(h0) === JSON.stringify(h1)} · MINSUR ${mn0.n}`,
    chk.status === 0 && chk.json?.modo === 'consulta' && JSON.stringify(c0) === JSON.stringify(c1) && JSON.stringify(h0) === JSON.stringify(h1) && mn0.n === 0);
  const malo = comando(base, ['--borrar'], 'CP-307_arg_invalido');
  const doble = comando(base, ['--check', '--apply'], 'CP-307_dos_modos');
  registra('CP-307', 'rechaza argumentos inválidos y dos modos a la vez', 'exit ≠ 0 con «Uso:» en ambos',
    `exit ${malo.status} / ${doble.status}`, malo.status !== 0 && doble.status !== 0 && /Uso:/.test(malo.stderr + doble.stderr));
  const app = comando(base, ['--apply'], 'CP-307_sin_bypassrls', { usuario: 'sigma_app', clave: process.env.SS15_APP_CLAVE ?? 'qa_ss15_app' });
  const [mn1] = await sql`SELECT count(*)::int AS n FROM programas WHERE codigo = 'MINSUR'`;
  registra('CP-307', 'con la cuenta de la aplicación (sin BYPASSRLS) --apply se niega y no cambia nada',
    'exit ≠ 0 · mensaje BYPASSRLS · MINSUR ausente', `exit ${app.status} · ${app.stderr.slice(0, 90)} · MINSUR ${mn1.n}`,
    app.status !== 0 && /BYPASSRLS/.test(app.stderr) && mn1.n === 0);

  // ── CP-308 · --apply crea y habilita MINSUR ──
  const ap = comando(base, ['--apply'], 'CP-308_apply');
  const [p] = await sql`SELECT p.id, p.tenant_id, p.es_demo, p.activo, p.nombre, o.nombre AS org, o.estado, o.plan
    FROM programas p LEFT JOIN organizaciones o ON o.id = p.tenant_id WHERE p.codigo = 'MINSUR'`;
  const [mod] = await sql`SELECT activo FROM programa_modulos WHERE programa_id = ${p?.id ?? null} AND modulo_clave = 'analisis_datos'`;
  registra('CP-308', '--apply crea MINSUR con organización propia, sin demo, activo y con gases habilitado',
    'exit 0 · es_demo=false · activo · tenant propio · org activa · analisis_datos activo',
    `exit ${ap.status} · es_demo=${p?.es_demo} · activo=${p?.activo} · tenant propio=${p?.id === p?.tenant_id} · org ${p?.estado}/${p?.plan} · gases=${mod?.activo}`,
    ap.status === 0 && p && p.es_demo === false && p.activo && p.id === p.tenant_id && p.estado === 'activo' && mod?.activo === true);
  const otrosDespues = JSON.stringify(await modulosOtros());
  registra('CP-308', 'no cambia los módulos de los demás espacios (CV y SM)', 'programa_modulos de CV/SM idénticos',
    otrosAntes === otrosDespues ? 'idénticos' : 'cambiaron', otrosAntes === otrosDespues);

  // ── CP-309 · traslado completo ──
  const c2 = await conteos(sql); const hMN = await huellas(sql, 'MINSUR');
  const mismoContenido = TABLAS.every((t) => hMN[t] === antes.huellas.CV[t]);
  registra('CP-309', 'A: CV queda sin filas de gases y MINSUR recibe exactamente el contenido de CV',
    'CV 0 en las 10 tablas · huellas MINSUR = huellas CV antes',
    `CV total ${total(c2, 'CV')} · MINSUR total ${total(c2, 'MINSUR')} (CV antes ${total(antes.conteos, 'CV')}) · contenido igual ${mismoContenido}`,
    cvVacio(c2) && mismoContenido && total(c2, 'MINSUR') === total(antes.conteos, 'CV'));

  // ── CP-310 · trazabilidad ──
  const tz = await trazabilidad(sql);
  const nTz = tz.reduce((s, f) => s + f.n, 0);
  const soloCopiada = tz.every((f) => f.accion === 'copiada');
  registra('CP-310', 'A: una fila de trazabilidad por fila de origen, todas «copiada»',
    `${total(antes.conteos, 'CV')} filas · copiada`, `${nTz} filas · acciones ${[...new Set(tz.map((f) => f.accion))]}`,
    nTz === total(antes.conteos, 'CV') && soloCopiada, { detalle: tz });
  const [tzc] = await sql`SELECT count(*) FILTER (WHERE programa_origen = 'CV' AND programa_destino = 'MINSUR' AND lote IS NOT NULL
    AND migrado_en IS NOT NULL AND fila_origen IS NOT NULL)::int AS completas, count(*)::int AS n FROM gas_migracion_espacio`;
  registra('CP-310', 'A: cada fila de trazabilidad tiene origen, destino, lote, fecha y fila original', `${tzc.n} completas`,
    `${tzc.completas} de ${tzc.n}`, tzc.completas === tzc.n && tzc.n > 0);
  const rls = await rlsTrazabilidad(base);
  registra('CP-310', 'A: RLS de gas_migracion_espacio con sigma_app: Minsur ve lo suyo, CV, SM y sin tenant ven 0',
    `MINSUR ${nTz} · CV 0 · SM 0 · sin tenant 0`, `MINSUR ${rls.MINSUR} · CV ${rls.CV} · SM ${rls.SM} · sin tenant ${rls.sinTenant}`,
    rls.MINSUR === nTz && rls.CV === 0 && rls.SM === 0 && rls.sinTenant === 0);

  // ── CP-311 · segunda pasada ──
  const tz0 = nTz;
  const ap2 = comando(base, ['--apply'], 'CP-311_apply_2');
  const c3 = await conteos(sql); const tz2 = (await trazabilidad(sql)).reduce((s, f) => s + f.n, 0);
  registra('CP-311', 'A: segundo --apply no duplica datos ni trazabilidad', `exit 0 · conteos iguales · trazabilidad ${tz0}`,
    `exit ${ap2.status} · iguales ${JSON.stringify(c2) === JSON.stringify(c3)} · trazabilidad ${tz2}`,
    ap2.status === 0 && JSON.stringify(c2) === JSON.stringify(c3) && tz2 === tz0);

  // ── CP-314 · visibilidad por rol (A: sin vetos previos) ──
  const vis = await visibilidad(sql); const esperados = await rolesConAcceso(sql);
  writeFileSync(join(EV, 'EV-CP-314_visibilidad_A.json'), JSON.stringify({ vis, esperados }, null, 2));
  registra('CP-314', 'A: visibilidad de gases solo para los roles que pueden entrar al módulo (campo:fichas_revisar), con el tenant de MINSUR',
    esperados.join(','), vis.map((v) => `${v.rol}${v.visible ? '' : '(oculto)'}${v.tenant_ok ? '' : '(tenant mal)'}`).join(','),
    JSON.stringify(vis.map((v) => v.rol)) === JSON.stringify(esperados) && vis.every((v) => v.visible && v.tenant_ok));
  writeFileSync(join(EV, 'EV-CP-307-311_escenario_A.json'), JSON.stringify({ antes: antes.conteos, despues: c2, trazabilidad: tz, rls, organizacion: p }, null, 2));
  await sql.end();

  // ── CP-312 · negativos con rollback total ──
  const negativo = async (nombreBase, preparar, que, patron) => {
    const s = conectar(nombreBase);
    await preparar(s);
    const cA = await conteos(s); const hA = await huellas(s, 'CV');
    const r = comando(nombreBase, ['--apply'], `CP-312_${nombreBase}`);
    const cB = await conteos(s); const hB = await huellas(s, 'CV');
    const [m] = await s`SELECT count(*)::int AS n FROM programa_modulos pm JOIN programas p ON p.id = pm.programa_id
      WHERE p.codigo = 'MINSUR' AND pm.modulo_clave = 'analisis_datos' AND pm.activo`;
    const [t] = await s`SELECT count(*)::int AS n FROM gas_migracion_espacio`;
    const intacto = JSON.stringify(cA) === JSON.stringify(cB) && JSON.stringify(hA) === JSON.stringify(hB) && m.n === 0 && t.n === 0;
    registra('CP-312', que, `exit ≠ 0 · ${patron} · nada cambia (CV intacto, sin gases en MINSUR, sin trazabilidad)`,
      `exit ${r.status} · ${r.stderr.replace(/\s+/g, ' ').slice(0, 110)} · intacto ${intacto}`,
      r.status !== 0 && new RegExp(patron).test(r.stderr) && intacto);
    await s.end();
  };
  const crearMinsur = (s, demo, activo) => s.begin(async (tx) => {
    const [{ id }] = await tx`SELECT gen_random_uuid() AS id`;
    await tx`INSERT INTO organizaciones (id, nombre) VALUES (${id}, 'Minsur QA')`;
    await tx`INSERT INTO programas (id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, 'Minsur QA', 'MINSUR', ${demo}, ${activo})`;
  });
  await negativo('sigma_ss15_a_demo', (s) => crearMinsur(s, true, true), 'MINSUR existe como demo: el comando se niega', 'demo o inactivo');
  await negativo('sigma_ss15_a_inactivo', (s) => crearMinsur(s, false, false), 'MINSUR existe inactivo: el comando se niega', 'demo o inactivo');
  await negativo('sigma_ss15_a_retencion', async (s) => {
    const [cv] = await s`SELECT id FROM programas WHERE codigo = 'CV'`;
    await s`INSERT INTO retencion_bloqueos (programa_id, motivo, tenant_id) VALUES (${cv.id}, 'QA SS-15: retención legal sobre CV', ${cv.id})`;
  }, 'CV con retención legal activa: el traslado falla completo y se revierte', 'RETENCION_LEGAL');
}

async function escenarioB() {
  const antes = leer('EV-SS15-siembra_minsur.json').estado;
  const base = 'sigma_ss15';
  const sql = conectar(base);
  const ap = comando(base, ['--apply'], 'CP-309_apply_B');
  const c = await conteos(sql);
  const [u] = await sql`SELECT limite_superior::float8 AS sup, evacuacion::float8 AS eva FROM gas_umbrales g
    JOIN programas p ON p.tenant_id = g.tenant_id WHERE p.codigo = 'MINSUR' AND g.gas = 'H2S'`;
  const gasesMN = (await sql`SELECT g.gas FROM gas_umbrales g JOIN programas p ON p.tenant_id = g.tenant_id
    WHERE p.codigo = 'MINSUR' ORDER BY 1`).map((g) => g.gas);
  const lecturasEsperadas = antes.conteos.gas_lecturas.MINSUR + antes.conteos.gas_lecturas.CV - 25;
  const [dup] = await sql`SELECT count(*)::int AS n FROM (SELECT hash FROM gas_lecturas l JOIN programas p ON p.tenant_id = l.tenant_id
    WHERE p.codigo = 'MINSUR' GROUP BY hash HAVING count(*) > 1) x`;
  registra('CP-309', 'B: CV queda vacío; MINSUR suma lo de CV sin duplicar las 25 lecturas comunes',
    `exit 0 · CV 0 · lecturas MINSUR ${lecturasEsperadas} · 0 hashes duplicados`,
    `exit ${ap.status} · CV ${total(c, 'CV')} · lecturas MINSUR ${c.gas_lecturas.MINSUR} · duplicados ${dup.n}`,
    ap.status === 0 && cvVacio(c) && c.gas_lecturas.MINSUR === lecturasEsperadas && dup.n === 0);
  registra('CP-309', 'B: MINSUR conserva su límite de H2S (10/15) y recibe los gases que solo tenía CV',
    'H2S 10/15 · umbrales CO, H2S, O2', `H2S ${u?.sup}/${u?.eva} · umbrales ${gasesMN}`,
    u?.sup === 10 && u?.eva === 15 && ['CO', 'H2S', 'O2'].every((g) => gasesMN.includes(g)));
  const [fu] = await sql`SELECT count(*)::int AS n FROM gas_lectura_fuentes f JOIN gas_lecturas l ON l.id = f.lectura_id
    WHERE f.tenant_id <> l.tenant_id`;
  registra('CP-309', 'B: ninguna fuente de lectura apunta a otro tenant', '0', String(fu.n), fu.n === 0);

  const tz = await trazabilidad(sql);
  const k = (t, a) => tz.find((f) => f.tabla === t && f.accion === a)?.n ?? 0;
  writeFileSync(join(EV, 'EV-CP-310_trazabilidad_B.json'), JSON.stringify(tz, null, 2));
  registra('CP-310', 'B: la trazabilidad distingue copiada, fusionada y conservada',
    'lecturas fusionada 25 · umbral H2S conservada 1 · detector QA-SS15-001 conservado 1',
    `fusionada ${k('gas_lecturas', 'fusionada')} · umbrales conservada ${k('gas_umbrales', 'conservada')} · detectores conservada ${k('gas_detectores', 'conservada')}`,
    k('gas_lecturas', 'fusionada') === 25 && k('gas_umbrales', 'conservada') === 1 && k('gas_detectores', 'conservada') === 1);

  const nTz = tz.reduce((s, f) => s + f.n, 0);
  const ap2 = comando(base, ['--apply'], 'CP-311_apply_2_B');
  const c2 = await conteos(sql); const nTz2 = (await trazabilidad(sql)).reduce((s, f) => s + f.n, 0);
  registra('CP-311', 'B: segundo --apply no duplica datos ni trazabilidad', `exit 0 · iguales · ${nTz}`,
    `exit ${ap2.status} · iguales ${JSON.stringify(c) === JSON.stringify(c2)} · ${nTz2}`,
    ap2.status === 0 && JSON.stringify(c) === JSON.stringify(c2) && nTz === nTz2);

  const vis = await visibilidad(sql);
  const gab = vis.find((v) => v.rol === 'gabinete');
  writeFileSync(join(EV, 'EV-CP-314_visibilidad_B.json'), JSON.stringify(vis, null, 2));
  registra('CP-314', 'B: el veto de gabinete configurado por Minsur se conserva', 'gabinete visible=false',
    `gabinete visible=${gab?.visible}`, gab?.visible === false);
  writeFileSync(join(EV, 'EV-CP-309-311_escenario_B.json'), JSON.stringify({ antes: antes.conteos, despues: c, trazabilidad: tz }, null, 2));
  await sql.end();
}

async function reversionB() {
  const antes = leer('EV-SS15-siembra_minsur.json').estado;
  const base = 'sigma_ss15';
  const sql = conectar(base);
  let error = null;
  try { await sql.begin((tx) => tx.unsafe(readFileSync(DOWN, 'utf8'))); } catch (e) { error = e.message; }
  const c = await conteos(sql);
  const hCV = await huellas(sql, 'CV'); const hMN = await huellas(sql, 'MINSUR');
  const cvIgual = TABLAS.every((t) => hCV[t] === antes.huellas.CV[t]);
  const mnIgual = TABLAS.every((t) => hMN[t] === antes.huellas.MINSUR[t]);
  const difCV = TABLAS.filter((t) => hCV[t] !== antes.huellas.CV[t]);
  const difMN = TABLAS.filter((t) => hMN[t] !== antes.huellas.MINSUR[t]);
  registra('CP-313', 'reversión manual 0130 sobre B: se ejecuta sin error de FK', 'sin error', error ?? 'sin error', !error);
  registra('CP-313', 'reversión: CV vuelve exactamente a su estado previo', 'huellas CV = antes',
    cvIgual ? 'iguales' : `distintas en ${difCV}`, cvIgual);
  registra('CP-313', 'reversión: MINSUR vuelve a sus datos propios (límite 10/15 y lecturas propias intactas)', 'huellas MINSUR = antes',
    mnIgual ? 'iguales' : `distintas en ${difMN}`, mnIgual);
  writeFileSync(join(EV, 'EV-CP-313_reversion_B.json'), JSON.stringify({ error, antes: antes.conteos, despues: c, difCV, difMN }, null, 2));
  await sql.end();
}

try {
  anota(`# SS-15 (SS HU-08) · migración · fase ${fase} · ${new Date().toISOString()} · comando de develop ${COMANDO.replace(/.*scratchpad/, '<wt>')}`);
  if (fase === 'a') await escenarioA();
  else if (fase === 'b') await escenarioB();
  else await reversionB();
} catch (e) {
  anota(`ERROR de ejecución QA: ${e.stack}`);
  process.exitCode = 2;
} finally {
  const pre = join(EV, `EV-SS15-migracion_${fase}`);
  writeFileSync(`${pre}.log`, log.join('\n') + '\n');
  writeFileSync(`${pre}.json`, JSON.stringify({ fase, resultados, salidas }, null, 2));
}
if (resultados.some((r) => r.resultado !== 'Aprobado')) process.exitCode = process.exitCode || 1;
