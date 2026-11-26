// SS-42 · auditoría propia de RLS conectando como sigma_app (base con datos locales y la cadena completa).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const postgres = createRequire('C:/Proyectos/Sigma/backend/')('postgres');
const BD = process.env.BD, K = readFileSync('../ss43/.k', 'utf8').trim();
const own = postgres({ host: 'localhost', port: 5436, user: 'qa', database: BD, max: 2, onnotice: () => {} });
const app = postgres({ host: 'localhost', port: 5436, user: 'sigma_app', password: K, database: BD, max: 1, onnotice: () => {} });
const R = []; const anota = (id, desc, ok, d) => { R.push({ id, desc, ok: !!ok, detalle: String(d) }); console.log(ok ? 'OK ' : 'MAL', id, desc, '|', String(d).slice(0, 360)); };
const caso = async (id, desc, fn) => { try { const [ok, d] = await fn(); anota(id, desc, ok, d); } catch (e) { anota(id, desc, false, 'ERROR ' + e.message.slice(0, 200)); } };
const enTx = (fn) => app.begin(async (tx) => { const r = await fn(tx); throw Object.assign(new Error('deshacer'), { r }); }).catch((e) => { if (e.message === 'deshacer') return e.r; throw e; });
const ctx = (tx, t) => tx`SELECT set_config('app.tenant_id', ${t}, true)`;

const tablas = (await own`SELECT c.relname t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY 1`).map((x) => x.t);
let T2 = null; for (const t of ['clientes', 'proyectos', 'personal', 'equipos', 'sedes_mineras', 'agentes_monitoreo', 'catalogo_opciones', 'gas_lecturas', 'fichas_monitoreo']) { const f = await own.unsafe(`SELECT tenant_id t, count(*)::int n FROM public.${t} GROUP BY 1 ORDER BY 2 DESC`); if (f.length >= 2) { T2 = { tabla: t, f }; break; } }
const tenants = T2.f.map((x) => x.t); const TT = T2.tabla;
const progs = await own`SELECT id, codigo FROM programas`; const cod = Object.fromEntries(progs.map((p) => [p.id, p.codigo]));
const [TA, TB] = [tenants[0], tenants[1]];

await caso('R-01', 'Todas las tablas con tenant_id tienen RLS y las dos políticas', async () => {
  const f = await own`SELECT c.relname, c.relrowsecurity rls, c.relforcerowsecurity forzada, (SELECT count(*) FROM pg_policies p WHERE p.tablename=c.relname AND p.policyname IN ('tenant_aislamiento','plataforma_total'))::int pol FROM pg_class c WHERE c.relname = ANY(${tablas}) AND c.relkind IN ('r','p')`;
  const mal = f.filter((x) => !x.rls || x.pol < 2); return [mal.length === 0, `${f.length} tablas; sin RLS o sin políticas: ${mal.map((x) => x.relname).join(', ') || 'ninguna'}; con FORCE: ${f.filter((x) => x.forzada).length}`];
});
await caso('R-02', 'Sin contexto, sigma_app no ve filas de ninguna tabla con tenant_id', async () => {
  const vistas = []; let tot = 0; for (const t of tablas) { const [{ n }] = await app.unsafe(`SELECT count(*)::int n FROM public."${t}"`); if (n) vistas.push(`${t}(${n})`); const [{ m }] = await own.unsafe(`SELECT count(*)::int m FROM public."${t}"`); tot += m; } return [vistas.length === 0, `0 de ${tot} filas en ${tablas.length} tablas${vistas.length ? '; visibles: ' + vistas.join(', ') : ''}`];
});
await caso('R-03', `Con el contexto de ${cod[TA]} ve exactamente sus filas, tabla por tabla`, async () => {
  const dif = []; let n1 = 0; await enTx(async (tx) => { await ctx(tx, TA); for (const t of tablas) { const [{ a }] = await tx.unsafe(`SELECT count(*)::int a FROM public."${t}"`); const [{ b }] = await own.unsafe(`SELECT count(*)::int b FROM public."${t}" WHERE tenant_id='${TA}'`); const [{ x }] = await tx.unsafe(`SELECT count(*)::int x FROM public."${t}" WHERE tenant_id<>'${TA}'`); n1 += a; if (a !== b || x) dif.push(`${t} ${a}/${b}${x ? ' ajenas ' + x : ''}`); } });
  return [dif.length === 0 && n1 > 0, `${n1} filas propias, 0 ajenas${dif.length ? '; diferencias: ' + dif.join(', ') : ''}`];
});
await caso('R-04', `Escribir en otro tenant con el contexto de ${cod[TA]}: insertar, mover, cambiar y borrar`, async () => {
  const [cb] = await own.unsafe(`SELECT id FROM public.${TT} WHERE tenant_id='${TB}' LIMIT 1`); const [ca] = await own.unsafe(`SELECT id FROM public.${TT} WHERE tenant_id='${TA}' LIMIT 1`); const out = [];
  for (const [nom, q] of [['INSERT con tenant ajeno', `INSERT INTO clientes (razon_social, programa_id, tenant_id) VALUES ('QA ajeno', '${TB}', '${TB}')`], ['mover fila propia a otro tenant', `UPDATE public.${TT} SET tenant_id='${TB}', programa_id='${TB}' WHERE id='${ca.id}'`]]) {
    try { await enTx(async (tx) => { await ctx(tx, TA); await tx.unsafe(q); }); out.push(`${nom}: ACEPTADO`); } catch (e) { out.push(`${nom}: rechazado (${e.code})`); } }
  const n = await enTx(async (tx) => { await ctx(tx, TA); const u = await tx.unsafe(`UPDATE public.${TT} SET updated_at=now() WHERE id='${cb.id}'`); const d = await tx.unsafe(`DELETE FROM public.${TT} WHERE id='${cb.id}'`); return [u.count, d.count]; });
  out.push(`tabla ${TT}: UPDATE ajeno ${n[0]} filas, DELETE ajeno ${n[1]} filas`); return [!out.some((x) => x.includes('ACEPTADO')) && n[0] === 0 && n[1] === 0, out.join('; ')];
});
await caso('R-05', 'Vistas: ninguna expone filas sin contexto', async () => {
  const v = await own`SELECT c.relname, coalesce(array_to_string(c.reloptions, ','), '') op FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('v','m')`; const fug = [];
  for (const x of v) { try { const [{ n }] = await app.unsafe(`SELECT count(*)::int n FROM public."${x.relname}"`); if (n) fug.push(`${x.relname}(${n})`); } catch (e) { /* sin permiso: no expone */ } }
  return [fug.length === 0, `${v.length} vistas (${v.map((x) => x.relname + (x.op ? ' [' + x.op + ']' : '')).join(', ')}); con filas sin contexto: ${fug.join(', ') || 'ninguna'}`];
});
await caso('R-06', 'Funciones SECURITY DEFINER que sigma_app puede ejecutar', async () => {
  const f = await own`SELECT p.proname, pg_get_function_result(p.oid) r, p.prorettype::regtype::text t FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('sigma_app', p.oid, 'EXECUTE')`;
  const devuelven = f.filter((x) => !['trigger', 'boolean', 'void', 'uuid'].includes(x.t)); return [devuelven.length === 0, `${f.length}: ${f.map((x) => `${x.proname}→${x.t}`).join(', ')}`];
});
await caso('R-07', 'Tablas sin tenant_id que sigma_app lee sin contexto (datos globales)', async () => {
  const g = await own`SELECT c.relname t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity AND has_table_privilege('sigma_app', c.oid, 'SELECT') ORDER BY 1`;
  const sens = []; for (const { t } of g) { const cols = (await own`SELECT column_name c FROM information_schema.columns WHERE table_name=${t} AND column_name ~ '(password|hash|token|secret|clave)'`).map((x) => x.c); if (cols.length) { const [{ n }] = await app.unsafe(`SELECT count(*)::int n FROM public."${t}"`); sens.push(`${t}.${cols.join('/')} (${n} filas)`); } }
  return [true, `${g.length} tablas globales legibles; con columnas sensibles: ${sens.join('; ') || 'ninguna'}`];
});
const intenta = async (q, ctxT) => { try { await enTx(async (tx) => { if (ctxT) await ctx(tx, ctxT); await tx.unsafe(q); }); return 'permitido'; } catch (e) { return `rechazado ${e.code}`; } };
await caso('R-08', 'Escapar de RLS desde una conexión de sigma_app', async () => {
  const pr = { 'SET ROLE qa (dueño)': 'SET LOCAL ROLE qa', 'SET SESSION AUTHORIZATION': 'SET SESSION AUTHORIZATION qa', 'desactivar RLS': 'ALTER TABLE clientes DISABLE ROW LEVEL SECURITY', 'crear política': 'CREATE POLICY qa ON clientes USING (true)', 'borrar política': 'DROP POLICY tenant_aislamiento ON clientes', 'crear función': 'CREATE FUNCTION public.qa_f() RETURNS int LANGUAGE sql AS $$ select 1 $$', 'TRUNCATE': 'TRUNCATE clientes', 'dar BYPASSRLS': 'ALTER ROLE sigma_app BYPASSRLS', 'leer archivos del servidor': "SELECT pg_read_file('postgresql.conf')" };
  const r = {}; for (const [k, q] of Object.entries(pr)) r[k] = await intenta(q); const ok = Object.values(r).every((x) => x.startsWith('rechazado'));
  return [ok, Object.entries(r).map(([k, v]) => `${k}: ${v}`).join('; ')];
});
await caso('R-09', 'Por diseño, quien ejecute SQL como sigma_app puede elegir tenant o ser plataforma', async () => {
  const otro = await enTx(async (tx) => { await ctx(tx, TB); return (await tx.unsafe(`SELECT count(*)::int n FROM public.${TT}`))[0].n; });
  const plat = await enTx(async (tx) => { await tx`SET LOCAL ROLE sigma_plataforma`; return (await tx.unsafe(`SELECT count(*)::int n FROM public.${TT}`))[0].n; });
  return [true, `fijando app.tenant_id ve ${otro} filas de ${TT} de otro tenant; con SET ROLE sigma_plataforma ve ${plat}. Solo es explotable con inyección SQL: la defensa es el código`];
});
await caso('R-10', 'Con la conexión del dueño de las tablas RLS no aplica (estado actual de producción)', async () => {
  const [{ n }] = await own.begin(async (tx) => { await tx`SELECT set_config('app.tenant_id', ${TA}, true)`; return tx.unsafe(`SELECT count(*)::int n FROM public.${TT}`); }); const [{ m }] = await own.unsafe(`SELECT count(*)::int m FROM public.${TT}`);
  return [n === m && n > (T2.f[0].n), `el dueño, con el contexto de ${cod[TA]}, ve ${n} de ${m} filas de ${TT}: RLS no lo filtra (no hay FORCE)`];
});
writeFileSync(`rls42_${BD}.json`, JSON.stringify(R, null, 1)); console.log(R.filter((x) => x.ok).length, 'de', R.length);
await app.end(); await own.end();
