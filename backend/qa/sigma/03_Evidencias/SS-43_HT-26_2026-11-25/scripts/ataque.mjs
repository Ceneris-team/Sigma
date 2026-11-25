// SS-43 · ataque propio (no usa el motor de HT-22) con cuerpos válidos. API real con sigma_app y RLS (:3015), base con los dos tenants de HT-22.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const postgres = createRequire('C:/Proyectos/Sigma/backend/')('postgres');
const sql = postgres({ host: 'localhost', port: 5436, user: 'qa', database: process.env.BD, max: 2 });
const CLAVE = readFileSync('../ss33/wt_d/backend/scripts/ht22/datos-tenants.ts', 'utf8').match(/const CLAVE = '([^']+)'/)[1];
const API = 'http://localhost:3015', A = 'a22a0000-0000-4000-a000-00000000000a', B = 'b22b0000-0000-4000-b000-00000000000b', UB = 'b22b0000-0000-4000-b000-0000000000b1';
const R = []; const anota = (id, desc, ok, d) => { R.push({ id, desc, ok: !!ok, detalle: String(d) }); console.log(ok ? 'OK ' : 'MAL', id, desc, '|', String(d).slice(0, 330)); };
const caso = async (id, desc, fn) => { try { const [ok, d] = await fn(); anota(id, desc, ok, d); } catch (e) { anota(id, desc, false, 'ERROR ' + e.message.slice(0, 200)); } };
let ipn = 1;
const login = async (email) => { const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `203.0.113.${ipn++}` }, body: JSON.stringify({ email, password: CLAVE }) }); if (r.status !== 200) throw new Error('login ' + r.status); return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); };
const pide = async (m, ruta, { ck = CA, prog = 'HT22A', body } = {}) => { const h = { cookie: ck }; if (prog) h['x-programa'] = prog; if (body !== undefined) h['content-type'] = 'application/json'; const r = await fetch(API + ruta, { method: m, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = null; } return { s: r.status, t, j, set: r.headers.getSetCookie() }; };
const msg = (r) => (r.j?.message ? String(r.j.message).slice(0, 90) : '');
const huellaUB = async () => { const [u] = await sql`SELECT md5(u::text) h FROM (SELECT id,email,nombres,apellidos,rol_id,activo,password_hash,programa_id FROM usuarios WHERE id=${UB}) u`; return u?.h; };
const cuenta = async (t) => Number((await sql.unsafe(`SELECT count(*) n FROM ${t} WHERE tenant_id='${B}'`))[0].n);

const CA = await login('ht22a-admin@ht22.test'); const CB = await login('ht22b-admin@ht22.test');
const LISTAS = ['/clientes', '/sedes-mineras', '/personal', '/equipos', '/proyectos', '/usuarios', '/programas'];
await caso('AT-01', 'Consultar lo propio: A ve sus datos y ninguno de B', async () => {
  const d = []; let ok = true, conA = 0; for (const l of LISTAS) { const r = await pide('GET', l); const a = /HT22A/.test(r.t), b = /HT22B|b22b0000/i.test(r.t); if (a) conA++; if (b || r.s >= 400) ok = false; d.push(`${l} ${r.s}${a ? ' A' : ''}${b ? ' B!' : ''}`); } return [ok && conA >= 5, d.join('; ')];
});
await caso('AT-02', 'Consultar por id de B: 404 sin exponer datos', async () => {
  const d = []; let ok = true; for (const l of ['/clientes/', '/sedes-mineras/', '/equipos/', '/proyectos/', '/personal/', '/monitoreo/fichas/', '/cadenas-custodia/']) { const r = await pide('GET', l + B); const f = /HT22B/.test(r.t); if (r.s < 400 || r.s >= 500 || f) ok = false; d.push(`${l} ${r.s}${f ? ' B!' : ''}`); } return [ok, d.join('; ')];
});
await caso('AT-03', 'Manipular X-Programa con el código o el id de B', async () => {
  const d = []; let ok = true; for (const p of ['HT22B', 'ht22b', B, 'HT22A,HT22B', '']) for (const l of ['/clientes', '/usuarios', '/personal']) { const r = await pide('GET', l, { prog: p }); const f = /HT22B|b22b0000/i.test(r.t); if (f) { ok = false; d.push(`${l} con «${p}» expone B`); } } return [ok, ok ? '15 combinaciones sin datos de B' : d.join('; ')];
});
await caso('AT-04', 'Manipular identificadores en query y cuerpo', async () => {
  const r1 = await pide('GET', `/clientes?programaId=${B}&tenant_id=${B}&programa=HT22B`); const r2 = await pide('POST', '/clientes', { body: { razonSocial: 'QA inyecta', programaId: B, tenantId: B } });
  const [{ n }] = await sql`SELECT count(*)::int n FROM clientes WHERE razon_social='QA inyecta' AND tenant_id=${B}`; return [!/HT22B/.test(r1.t) && r2.s === 400 && n === 0, `query ${r1.s} sin B; cuerpo ${r2.s} «${msg(r2)}»`];
});
await caso('AT-05', 'Sesión alterada: token de A con el programa cambiado a B', async () => {
  const tk = CA.match(/sigma_token=([^;]+)/)[1].split('.'); const p = JSON.parse(Buffer.from(tk[1], 'base64url')); p.programaId = B; p.programaCodigo = 'HT22B'; const f = [tk[0], Buffer.from(JSON.stringify(p)).toString('base64url'), tk[2]].join('.'); const n = [Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url'), Buffer.from(JSON.stringify(p)).toString('base64url'), ''].join('.');
  const r = await pide('GET', '/clientes', { ck: 'sigma_token=' + f, prog: 'HT22B' }); const r2 = await pide('GET', '/clientes', { ck: 'sigma_token=' + n, prog: 'HT22B' }); return [r.s === 401 && r2.s === 401, `firma inválida ${r.s}; alg none ${r2.s}`];
});
await caso('AT-06', 'Cambiar de espacio a B sin membresía', async () => { const r = await pide('POST', '/auth/cambiar-programa', { body: { codigo: 'HT22B' } }); return [r.s === 403 || r.s === 404, `${r.s} «${msg(r)}»`]; });
const [{ id: RB }] = await sql`SELECT id FROM roles WHERE nombre='supervisor'`;
const usu = (extra) => ({ nombres: 'QA', apellidos: 'Cruce', email: `qa.${randomUUID().slice(0, 8)}@ht22.test`, contrasena: 'Prueba!' + randomUUID().slice(0, 8), rol: 'supervisor', ...extra });
await caso('AT-07', 'Crear un usuario en B mandando programa: HT22B', async () => {
  const b = usu({ programa: 'HT22B' }); const r = await pide('POST', '/usuarios', { body: b }); const [u] = await sql`SELECT programa_id FROM usuarios WHERE email=${b.email}`; return [!u || u.programa_id !== B, `${r.s} «${msg(r)}»; ${u ? 'creado en ' + (u.programa_id === A ? 'A' : u.programa_id === B ? 'B!' : u.programa_id) : 'no se creó'}`];
});
await caso('AT-08', 'Crear un usuario con X-Programa HT22B', async () => {
  const b = usu(); const r = await pide('POST', '/usuarios', { body: b, prog: 'HT22B' }); const [u] = await sql`SELECT programa_id FROM usuarios WHERE email=${b.email}`; return [!u || u.programa_id !== B, `${r.s} «${msg(r)}»; ${u ? 'creado en ' + (u.programa_id === B ? 'B!' : 'A') : 'no se creó'}`];
});
await caso('AT-09', 'Modificar, cambiar rol, cambiar clave y eliminar un usuario de B, con cuerpos válidos', async () => {
  const h = await huellaUB(); const r = [await pide('PATCH', `/usuarios/${UB}`, { body: { nombres: 'Cambiado', apellidos: 'QA', email: `x${randomUUID().slice(0, 6)}@ht22.test` } }), await pide('PATCH', `/usuarios/${UB}`, { body: { nombres: 'C', apellidos: 'D', email: `y${randomUUID().slice(0, 6)}@ht22.test`, activo: false } }), await pide('PATCH', `/usuarios/${UB}/rol`, { body: { rol: 'supervisor' } }), await pide('PATCH', `/usuarios/${UB}/contrasena`, { body: { contrasena: 'OtraClave!2026' } }), await pide('DELETE', `/usuarios/${UB}`)];
  const h2 = await huellaUB(); return [h === h2 && r.every((x) => x.s >= 400 && x.s < 500), r.map((x) => x.s).join(',') + `; usuario de B ${h === h2 ? 'intacto' : 'CAMBIADO'}; «${msg(r[3])}»`];
});
const contado = async (t, fn) => { const a = await cuenta(t); const r = await fn(); const b = await cuenta(t); return [r, a, b]; };
await caso('AT-10', 'Crear personal en B (X-Programa) y personal de A con una sede de B', async () => {
  const dni = () => String(10000000 + Math.floor(Math.random() * 8e7)); const d1 = dni(), d2 = dni();
  const [r1, a, b] = await contado('personal', () => pide('POST', '/personal', { prog: 'HT22B', body: { dni: d1, nombres: 'QA', apellidos: 'Cruce' } })); const r2 = await pide('POST', '/personal', { body: { dni: d2, nombres: 'QA', apellidos: 'Cruce', sedeId: B } }); const f = await sql`SELECT tenant_id, to_jsonb(p)::text t FROM personal p WHERE dni=${d2}`;
  return [a === b && !f.some((x) => x.tenant_id === B || x.t.includes(B)), `en B ${r1.s} «${msg(r1)}» (${a} → ${b}); con sede de B ${r2.s} «${msg(r2)}», ${f.length ? 'creado en A' : 'no creado'}${f.some((x) => x.t.includes(B)) ? ' CON REFERENCIA A B' : ''}`];
});
await caso('AT-11', 'Crear sede y equipo con X-Programa HT22B', async () => {
  const [te] = await sql`SELECT id, tenant_id FROM tipos_equipo WHERE id <> ${B} LIMIT 1`.catch(async () => [{}]);
  const [r1, a, b] = await contado('sedes_mineras', () => pide('POST', '/sedes-mineras', { prog: 'HT22B', body: { nombre: 'QA sede ' + randomUUID().slice(0, 5) } })); const [r2, c, d] = await contado('equipos', () => pide('POST', '/equipos', { prog: 'HT22B', body: { tipoEquipoId: te?.id ?? A, numeroSerie: 'QA-' + randomUUID().slice(0, 6) } }));
  return [a === b && c === d, `sede ${r1.s} «${msg(r1)}» (${a} → ${b}); equipo ${r2.s} «${msg(r2)}» (${c} → ${d})`];
});
await caso('AT-12', 'Crear un rol en el espacio de B', async () => {
  const [r, a, b] = await contado('roles_tenant', () => pide('POST', '/configuracion-espacio/HT22B/roles-tenant', { body: { nombre: 'qa_cruce', etiqueta: 'QA cruce', permisos: [], rolBaseId: RB } })); const r2 = await pide('POST', '/configuracion-espacio/HT22A/roles-tenant', { body: { nombre: 'qa_' + randomUUID().slice(0, 4), etiqueta: 'QA', permisos: [], rolBaseId: RB } }); return [a === b && r.s >= 400 && r.s < 500 && r2.s === 201, `en B ${r.s} «${msg(r)}» (${a} → ${b}); control en A ${r2.s} «${msg(r2)}»`];
});
await caso('AT-13', 'Gases: consultas válidas con el equipo de B', async () => {
  const [eq] = await sql`SELECT numero_serie s FROM equipos WHERE tenant_id=${B} LIMIT 1`; const q = `equipo=${encodeURIComponent(eq.s)}&gas=H2S&desde=2026-10-01T00:00:00&hasta=2026-10-02T00:00:00`; const d = []; let ok = true;
  for (const p of ['serie', 'alarmas', 'estado-gases', 'flota', 'seguridad', 'resumen']) { const r = await pide('GET', `/monitoreo/analisis-datos/${p}?${p === 'flota' ? 'desde=2026-10-01&hasta=2026-10-02' : q}`); const f = /HT22B-|b22b0000/i.test(r.t.replaceAll(eq.s, '')); if (f || r.s === 400 || r.s >= 500) ok = false; d.push(`${p} ${r.s}${f ? ' B!' : ''}${r.s === 400 ? ' ' + msg(r) : ''}`); } return [ok, d.join('; ')];
});
await caso('AT-14', 'Modificar y eliminar recursos de B: quedan intactos', async () => {
  const T = { clientes: 'clientes', 'sedes-mineras': 'sedes_mineras', equipos: 'equipos', proyectos: 'proyectos', personal: 'personal' }; const d = []; let ok = true;
  for (const [ruta, t] of Object.entries(T)) { const h = async () => (await sql.unsafe(`SELECT md5(x::text) h FROM ${t} x WHERE id='${B}'`))[0]?.h; const a = await h(); const p = await pide('PATCH', `/${ruta}/${B}`, { body: { nombre: 'QA' } }); const e = await pide('DELETE', `/${ruta}/${B}`); const b = await h(); if (!a || a !== b || p.s < 400 || e.s < 400) ok = false; d.push(`${ruta} ${p.s}/${e.s}${a === b ? '' : ' CAMBIÓ'}`); } return [ok, d.join('; ')];
});
await caso('AT-15', 'Concurrencia: 80 solicitudes alternando A y B', async () => {
  const r = await Promise.all(Array.from({ length: 80 }, (_, i) => (i % 2 ? pide('GET', '/clientes', { ck: CB, prog: 'HT22B' }).then((x) => ['B', x]) : pide('GET', '/clientes').then((x) => ['A', x])))); const cruz = r.filter(([q, x]) => (q === 'A' ? /HT22B/ : /HT22A/).test(x.t)).length; const prop = r.filter(([q, x]) => (q === 'A' ? /HT22A/ : /HT22B/).test(x.t)).length; return [cruz === 0 && prop === 80, `cruces ${cruz}; respuestas con los datos propios ${prop} de 80`];
});
await caso('AT-16', 'Regresión: A crea, consulta, modifica y elimina un cliente propio', async () => {
  const c = await pide('POST', '/clientes', { body: { razonSocial: 'QA propio ' + randomUUID().slice(0, 5) } }); const id = c.j?.id ?? c.j?.data?.id; const g = await pide('GET', '/clientes/' + id); const p = await pide('PATCH', '/clientes/' + id, { body: { razonSocial: 'QA propio editado' } }); const e = await pide('DELETE', '/clientes/' + id); const gb = await pide('GET', '/clientes/' + id, { ck: CB, prog: 'HT22B' }); return [c.s === 201 && g.s === 200 && p.s === 200 && e.s < 300 && gb.s === 404, `crear ${c.s}, ver ${g.s}, editar ${p.s}, eliminar ${e.s}; B no lo ve ${gb.s}`];
});
await caso('AT-17', 'Regresión: B ve lo suyo y no lo de A', async () => { const d = []; let ok = true; for (const l of LISTAS) { const r = await pide('GET', l, { ck: CB, prog: 'HT22B' }); const f = /HT22A|a22a0000/i.test(r.t); if (f || r.s >= 400) ok = false; d.push(`${l} ${r.s}${/HT22B/.test(r.t) ? ' B' : ''}${f ? ' A!' : ''}`); } return [ok && d.filter((x) => x.endsWith(' B')).length >= 5, d.join('; ')]; });
writeFileSync('ataque.json', JSON.stringify(R, null, 1)); console.log(R.filter((x) => x.ok).length, 'de', R.length); await sql.end();
