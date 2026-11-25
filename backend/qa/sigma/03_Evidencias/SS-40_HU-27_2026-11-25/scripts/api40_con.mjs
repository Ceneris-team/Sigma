// SS-40 · HU-27: bloqueo temporal, API real de develop (:3011 normal, :3012 con bloqueo de 1 min), base sigma_ss40.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const req = createRequire('C:/Proyectos/Sigma/backend/');
const postgres = req('postgres');
const sql = postgres({ host: 'localhost', port: 5435, user: 'qa', database: 'sigma_ss40', max: 2 });
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const MALA = 'Equivocada!1';
const A = 'http://localhost:3013', B = 'http://localhost:3014';
const R = [];
const anota = (id, desc, ok, detalle) => { R.push({ id, desc, ok: !!ok, detalle: String(detalle) }); console.log(ok ? 'OK ' : 'MAL', id, desc, '|', String(detalle).slice(0, 220)); };
const caso = async (id, desc, fn) => { try { const [ok, d] = await fn(); anota(id, desc, ok, d); } catch (e) { anota(id, desc, false, 'ERROR ' + e.message); } };
let ipn = 10; const ip = () => `203.0.113.${ipn++}`;
const login = async (email, password, dir = ip(), base = A) => {
  const r = await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': dir }, body: JSON.stringify({ email, password }) });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* texto */ }
  return { s: r.status, m: j.message, j, cookies: r.headers.getSetCookie() };
};
const est = async (email) => { const [f] = await sql`SELECT intentos_fallidos i, bloqueado_hasta b, round(extract(epoch FROM bloqueado_hasta-now())) seg FROM usuarios WHERE email=${email}`; return { i: f.i, b: f.b, seg: f.seg === null ? null : Number(f.seg) }; };
const cero = (email) => sql`UPDATE usuarios SET intentos_fallidos=0, bloqueado_hasta=NULL, activo=true WHERE email=${email}`;
const ck = (r) => r.cookies.map((c) => c.split(';')[0]).join('; ');
const yo = async (cookie, base = A) => (await fetch(base + '/auth/me', { headers: { cookie } })).status;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// datos: cuentas propias con la contraseña local de la semilla
for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
  await sql`INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, activo)
    SELECT (SELECT id FROM roles WHERE nombre='supervisor'), m.programa_id, 'QA', ${'Bloqueo ' + n}, ${'qa.ss40.' + n + '@local.test'}, m.password_hash, true
    FROM usuarios m WHERE m.email='minsur.admin@local.test' ON CONFLICT (email) DO NOTHING`;
  await cero(`qa.ss40.${n}@local.test`);
}
const U = (n) => `qa.ss40.${n}@local.test`;

await caso('BL-01', 'Credenciales válidas: entra, cookies HttpOnly y sin token en el cuerpo', async () => {
  const r = await login(U('a'), CLAVE); const ho = r.cookies.length > 0 && r.cookies.every((c) => /httponly/i.test(c));
  return [r.s === 200 && ho && !JSON.stringify(r.j).match(/eyJ[A-Za-z0-9_-]{10}/) && (await yo(ck(r))) === 200, `${r.s}, ${r.cookies.length} cookies HttpOnly, /auth/me 200`];
});
await caso('BL-02', 'Contraseña incorrecta: 401 y el contador sube de 0 a 1', async () => {
  const a = await est(U('a')); const r = await login(U('a'), MALA); const d = await est(U('a'));
  return [r.s === 401 && a.i === 0 && d.i === 1 && !d.b, `${r.s} «${r.m}», contador ${a.i} → ${d.i}`];
});
await caso('BL-03', 'Valor límite: fallos 2, 3 y 4 solo cuentan; el 5.º bloquea 15 minutos', async () => {
  const c = []; for (let k = 0; k < 4; k++) c.push(await login(U('a'), MALA)); const d = await est(U('a'));
  return [c.slice(0, 3).every((x) => x.s === 401) && c[3].s === 403 && d.i === 5 && Math.abs(d.seg - 900) <= 5, `${c.map((x) => x.s)}; contador ${d.i}, bloqueo ${d.seg} s; «${c[3].m}»`];
});
await caso('BL-04', 'Durante el bloqueo ni la contraseña correcta entra, y no lo alarga', async () => {
  const x = await est(U('a')); const r = await login(U('a'), CLAVE); const r2 = await login(U('a'), MALA); const y = await est(U('a'));
  return [r.s === 403 && r2.s === 403 && !r.cookies.length && y.i === 5 && String(x.b) === String(y.b), `correcta ${r.s}, incorrecta ${r2.s}, sin cookies, contador ${y.i} y vencimiento sin cambio`];
});
await caso('BL-05', 'El correo en mayúsculas o con espacios es la misma cuenta', async () => {
  await cero(U('b')); const r1 = await login(U('b').toUpperCase(), MALA); const r2 = await login(' ' + U('b') + ' ', MALA); const d = await est(U('b')); const r3 = await login(U('a').toUpperCase(), CLAVE);
  return [r1.s === 401 && d.i >= 1 && r3.s === 403, `mayúsculas ${r1.s}, con espacios ${r2.s}, contador ${d.i}; bloqueada en mayúsculas ${r3.s}`];
});
await caso('BL-06', 'Acceso correcto antes del bloqueo: contador a 0 y la serie empieza otra vez en 1', async () => {
  await cero(U('b')); for (let k = 0; k < 4; k++) await login(U('b'), MALA); const x = await est(U('b')); const ok = await login(U('b'), CLAVE); const y = await est(U('b')); await login(U('b'), MALA); const z = await est(U('b'));
  return [x.i === 4 && ok.s === 200 && y.i === 0 && z.i === 1 && !z.b, `4 fallos → entra ${ok.s} → ${y.i} → siguiente fallo ${z.i}`];
});
await caso('BL-07', 'Fin real del bloqueo (instancia con 1 minuto): bloqueada antes, entra después', async () => {
  for (let k = 0; k < 5; k++) await login(U('c'), MALA, ip(), B); const x = await est(U('c')); const antes = await login(U('c'), CLAVE, ip(), B); await espera((x.seg + 2) * 1000); const d = await login(U('c'), CLAVE, ip(), B); const y = await est(U('c'));
  return [x.seg >= 55 && x.seg <= 60 && antes.s === 403 && d.s === 200 && y.i === 0 && !y.b, `bloqueo ${x.seg} s; dentro ${antes.s}; al vencer ${d.s}; contador ${y.i}`];
});
await caso('BL-08', 'Vencido el bloqueo, un fallo cuenta 1 y no vuelve a bloquear', async () => {
  await sql`UPDATE usuarios SET intentos_fallidos=5, bloqueado_hasta=now()-interval '1 second' WHERE email=${U('c')}`; const r = await login(U('c'), MALA); const d = await est(U('c'));
  return [r.s === 401 && d.i === 1 && !d.b, `${r.s}, contador ${d.i}, sin bloqueo`];
});
await caso('BL-09', 'Concurrencia: 20 fallos a la vez desde 20 IP; no se pierde ninguno', async () => {
  await cero(U('d')); const r = await Promise.all(Array.from({ length: 20 }, () => login(U('d'), MALA))); const d = await est(U('d')); const n = (s) => r.filter((x) => x.s === s).length;
  const evaluados = d.i;
  return [d.b && d.i >= 5 && !r.some((x) => x.s >= 500), `401: ${n(401)}, 403: ${n(403)}; contador ${evaluados}; bloqueada ${d.seg} s`];
});
// carrera: contraseña correcta mezclada en una ráfaga con más fallos que el máximo
const rafaga = async (malas) => {
  await cero(U('e')); const orden = [...Array.from({ length: malas }, () => login(U('e'), MALA)), login(U('e'), CLAVE)];
  const r = await Promise.all(orden); const d = await est(U('e'));
  return { correcta: r.at(-1).s, r401: r.filter((x) => x.s === 401).length, r403: r.filter((x) => x.s === 403).length, i: d.i, b: !!d.b };
};
await caso('BL-10', 'Ráfaga: 29 incorrectas y al final la correcta, a la vez. Con más de 5 fallos no debería entrar', async () => {
  const v = []; for (let k = 0; k < 15; k++) v.push(await rafaga(29));
  const pasa = v.filter((x) => x.correcta === 200).length;
  return [pasa === 0, `entró en ${pasa} de 15 ráfagas; ` + v.map((x) => `[correcta ${x.correcta}, 401×${x.r401}, 403×${x.r403}, contador ${x.i}, bloqueada ${x.b}]`).join(' ')];
});
await caso('BL-10b', 'La misma ráfaga desde una sola IP', async () => {
  const v = []; for (let k = 0; k < 3; k++) { await cero(U('e')); const dir = ip(); const r = await Promise.all([...Array.from({ length: 28 }, () => login(U('e'), MALA, dir)), login(U('e'), CLAVE, dir)]); const d = await est(U('e')); v.push({ c: r.at(-1).s, f: r.filter((x) => x.s === 401).length, i: d.i, b: !!d.b }); }
  const pasa = v.filter((x) => x.c === 200).length;
  return [pasa === 0, `entró en ${pasa} de 3; ` + JSON.stringify(v)];
});
await caso('BL-10c', 'La misma ráfaga en secuencia (control): la correcta no entra', async () => {
  await cero(U('e')); const s = []; for (let k = 0; k < 6; k++) s.push((await login(U('e'), MALA)).s); const r = await login(U('e'), CLAVE);
  return [r.s === 403, `${s} → correcta ${r.s}`];
});
await caso('BL-11', 'Límite por IP: 30 por minuto; el 31.º responde 429 y otra IP sigue entrando', async () => {
  const dir = '198.51.100.40'; const c = []; let ult; for (let k = 0; k < 31; k++) { ult = await login('no.existe@local.test', 'x', dir); c.push(ult.s); } const o = await login(U('b'), CLAVE, '198.51.100.41');
  return [c.slice(0, 30).every((x) => x === 401) && c[30] === 429 && o.s === 200, `30 × 401, luego ${c[30]} «${ult.m}»; otra IP ${o.s}`];
});
await caso('BL-12', 'Limitada la IP, el intento no toca la cuenta ni con la contraseña correcta', async () => {
  await cero(U('f')); const r = await login(U('f'), MALA, '198.51.100.40'); const r2 = await login(U('f'), CLAVE, '198.51.100.40'); const d = await est(U('f'));
  return [r.s === 429 && r2.s === 429 && d.i === 0, `${r.s}/${r2.s}, contador ${d.i}`];
});
await caso('BL-13', 'No se elude cambiando X-Forwarded-For: cuenta la IP que agrega el proxy', async () => {
  const c = []; for (let k = 0; k < 31; k++) c.push((await login('no.existe@local.test', 'x', `10.9.8.${k}, 198.51.100.77`)).s);
  return [c[30] === 429, `31.º con 31 valores falsos distintos: ${c[30]}`];
});
await caso('BL-14', 'Pasada la ventana de 1 minuto, la IP vuelve a entrar', async () => {
  await espera(61000); const r = await login(U('f'), CLAVE, '198.51.100.40'); return [r.s === 200, `a los 61 s: ${r.s}`];
});
await caso('BL-15', 'El bloqueo no cierra las sesiones ya abiertas', async () => {
  await cero(U('g')); const s = await login(U('g'), CLAVE); for (let k = 0; k < 5; k++) await login(U('g'), MALA); const n = await login(U('g'), CLAVE); const y = await yo(ck(s));
  return [n.s === 403 && y === 200, `login nuevo ${n.s}; sesión abierta ${y}`];
});
await caso('BL-16', 'Mismo mensaje si el correo no existe o si la contraseña es incorrecta', async () => {
  await cero(U('f')); const a = await login('no.existe@local.test', MALA); const b = await login(U('f'), MALA); await cero(U('f'));
  return [a.s === 401 && b.s === 401 && a.m === b.m, `«${a.m}» / «${b.m}»`];
});
const med = async (email, n = 15) => { const t = []; for (let k = 0; k < n; k++) { const i = performance.now(); await login(email, MALA); t.push(performance.now() - i); await cero(U('f')); } return t.sort((x, y) => x - y)[Math.floor(n / 2)]; };
await caso('BL-17', 'Tiempo de respuesta: un correo inexistente no se distingue de uno real', async () => {
  const a = await med('no.existe@local.test'), b = await med(U('f')); return [b < a * 2, `mediana inexistente ${a.toFixed(0)} ms, real ${b.toFixed(0)} ms`];
});
await caso('BL-18', 'Cuerpos inválidos: 400, nunca 500, y no cuentan como intento', async () => {
  await cero(U('f')); const c = []; for (const body of [{ email: U('f') }, { email: U('f'), password: '' }, { email: U('f'), password: 123 }, { email: 'no-es-correo', password: 'x' }, { email: { $ne: null }, password: 'x' }, { email: [U('f')], password: 'x' }, {}]) {
    const r = await fetch(A + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip() }, body: JSON.stringify(body) }); c.push(r.status); }
  const d = await est(U('f')); return [c.every((x) => x === 400) && d.i === 0, `${c}; contador ${d.i}`];
});
// rotación por el mecanismo autorizado
await caso('BL-19', 'Rotación (PATCH /usuarios/:id/contrasena): la vieja 401, la nueva entra, sesiones viejas cerradas y cuenta desbloqueada', async () => {
  const u = U('h'); await cero(u); await sql`UPDATE usuarios SET password_hash=(SELECT password_hash FROM usuarios WHERE email='minsur.admin@local.test') WHERE email=${u}`;
  const s = await login(u, CLAVE); const antes = await yo(ck(s)); for (let k = 0; k < 5; k++) await login(u, MALA); const bl = await est(u);
  const ad = await login('minsur.admin@local.test', CLAVE); const [{ id }] = await sql`SELECT id FROM usuarios WHERE email=${u}`; const nueva = 'Qa!' + randomBytes(9).toString('base64url') + '7a';
  const [{ n: au0 }] = await sql`SELECT count(*)::int n FROM auditoria_acciones`;
  const p = await fetch(A + `/usuarios/${id}/contrasena`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: ck(ad), 'x-programa': 'MINSUR' }, body: JSON.stringify({ contrasena: nueva }) }); const pt = await p.text();
  const vieja = await login(u, CLAVE); const nv = await login(u, nueva); const desp = await yo(ck(s)); const y = await est(u);
  const aud = await sql`SELECT accion, (coalesce(datos_antes::text,'')||coalesce(datos_despues::text,'')) t FROM auditoria_acciones ORDER BY created_at DESC LIMIT 3`.catch(async () => sql`SELECT accion, '' t FROM auditoria_acciones LIMIT 0`);
  const [{ n: au1 }] = await sql`SELECT count(*)::int n FROM auditoria_acciones`;
  const fuga = pt.includes(nueva) || /password_?hash|\$2[aby]\$/i.test(pt) || aud.some((x) => x.t.includes(nueva) || /\$2[aby]\$/.test(x.t));
  return [antes === 200 && bl.i === 5 && p.status === 200 && vieja.s === 401 && nv.s === 200 && desp === 401 && !fuga, `bloqueada (${bl.i}) → PATCH ${p.status}; vieja ${vieja.s}; nueva ${nv.s}; sesión vieja ${antes} → ${desp}; registros de auditoría nuevos ${au1 - au0}; sin fuga de la clave`];
});
await caso('BL-20', 'Solo quien tiene permiso rota: un supervisor no puede cambiar la clave de otro', async () => {
  const s = await login(U('b'), CLAVE); const [{ id }] = await sql`SELECT id FROM usuarios WHERE email='minsur.admin@local.test'`;
  const p = await fetch(A + `/usuarios/${id}/contrasena`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: ck(s), 'x-programa': 'MINSUR' }, body: JSON.stringify({ contrasena: 'OtraClave!2026' }) });
  const sin = await fetch(A + `/usuarios/${id}/contrasena`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contrasena: 'OtraClave!2026' }) }); const sigue = await login('minsur.admin@local.test', CLAVE);
  return [s.s === 200 && p.status === 403 && sin.status === 401 && sigue.s === 200, `supervisor ${p.status}; sin sesión ${sin.status}; la clave del administrador sigue valiendo ${sigue.s}`];
});
await caso('BL-21', 'Regresión: entrar, renovar la sesión y salir', async () => {
  const s = await login(U('b'), CLAVE); const c = ck(s); const rf = await fetch(A + '/auth/refresh', { method: 'POST', headers: { cookie: c } }); const c2 = rf.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); const m = await yo(c2); const lo = await fetch(A + '/auth/logout', { method: 'POST', headers: { cookie: c2 } }); const f = await yo(c2);
  return [s.s === 200 && rf.status === 200 && m === 200 && lo.status < 300 && f === 401, `login ${s.s}, renovar ${rf.status}, /me ${m}, salir ${lo.status}, después ${f}`];
});
await caso('BL-22', 'El límite por IP se lleva por proceso: otra instancia no lo conoce', async () => {
  const dir = '198.51.100.90'; for (let k = 0; k < 31; k++) await login('no.existe@local.test', 'x', dir); const a = await login('no.existe@local.test', 'x', dir); const b = await login('no.existe@local.test', 'x', dir, B);
  return [a.s === 429 && b.s === 429, `instancia 1: ${a.s}; instancia 2: ${b.s}`];
});
writeFileSync('api40_con.json', JSON.stringify(R, null, 1)); console.log(R.filter((x) => x.ok).length, 'de', R.length);
await sql.end();
