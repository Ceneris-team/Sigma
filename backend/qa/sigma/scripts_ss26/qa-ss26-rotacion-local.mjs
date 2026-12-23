// QA SS-26 / HT-10 · ronda 2: ejercita scripts/verificar-accesos-rotacion.mjs
// (la CLI real, sin adaptadores) contra servicios LOCALES desechables:
//   - PostgreSQL: rota la contraseña de un rol creado para la prueba.
//   - API de SIGMA (dist/): dos arranques con JWT_SECRET distinto.
//   - SMTP con STARTTLS y certificado propio.
// No usa credenciales reales ni acredita la rotación de ningún ambiente: prueba
// que la herramienta distingue «rotada y revocada» de «la anterior sigue viva».
//
//   DATABASE_URL=<base desechable con «qa» en el nombre> QA_TLS_DIR=<cert.pem, key.pem>
//   (desde backend/) node qa/sigma/scripts_ss26/qa-ss26-rotacion-local.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join } from 'node:path';
import tls from 'node:tls';

const requerir = createRequire(import.meta.url);
const postgres = requerir('postgres');
const { hash } = requerir('bcrypt');

const baseUrl = new URL(process.env.DATABASE_URL ?? 'postgres://x');
if (!/qa/i.test(baseUrl.pathname) || baseUrl.hostname !== '127.0.0.1') {
  console.error('DATABASE_URL debe ser una base local desechable con «qa» en el nombre.');
  process.exit(2);
}
const TLS_DIR = process.env.QA_TLS_DIR;
const API = Number(process.env.QA_API_PORT || 3926);
const SMTP = Number(process.env.QA_SMTP_PORT || 3925);
const clave = () => randomBytes(24).toString('hex');
const secretos = [];
const secreto = () => { const c = clave(); secretos.push(c); return c; };
let fallos = 0;

/** Corre la CLI real y compara el código de salida y los dos accesos. */
function cli(familia, datos) {
  const env = { ...process.env, NODE_EXTRA_CA_CERTS: join(TLS_DIR, 'cert.pem') };
  for (const [k, v] of Object.entries(datos)) env[`SS26_STAGING_${k}`] = String(v);
  return new Promise((listo) => {
    const p = spawn(process.execPath, ['scripts/verificar-accesos-rotacion.mjs', 'staging', familia], { env, windowsHide: true });
    let salida = '';
    p.stdout.on('data', (d) => (salida += d));
    p.stderr.on('data', (d) => (salida += d));
    p.on('close', (codigo) => listo({ codigo, salida }));
  });
}
async function caso(cp, titulo, familia, datos, esperado) {
  const { codigo, salida } = await cli(familia, datos);
  let j = {};
  try { j = JSON.parse(salida); } catch { /* código 2: mensaje de uso */ }
  const fuga = secretos.some((s) => salida.includes(s));
  const pasa = codigo === esperado.codigo && !fuga &&
    (esperado.nuevo === undefined || j.accesoNuevo === esperado.nuevo) &&
    (esperado.anterior === undefined || j.accesoAnterior === esperado.anterior);
  if (!pasa) fallos++;
  console.log(`${pasa ? 'PASA' : 'FALLA'}  ${cp} · ${familia} · ${titulo}\n      salida ${codigo} (esperada ${esperado.codigo}) · nueva ${j.accesoNuevo ?? '—'} · anterior ${j.accesoAnterior ?? '—'} · secretos en la salida: ${fuga ? 'SÍ' : 'no'}`);
}

const sql = postgres(baseUrl.href, { max: 1, onnotice: () => {} });
const procesos = [];
let servidor;
try {
  // ---- PostgreSQL (postgres, ceneris, emos-retirado) ----
  const rol = `qa_ss26_${randomBytes(3).toString('hex')}`;
  const url = (p, r = rol) => { const u = new URL(baseUrl); u.username = r; u.password = p; return u.href; };
  const [a, b] = [secreto(), secreto()];
  const rolB = `${rol}_b`;
  await sql.unsafe(`CREATE ROLE ${rol} LOGIN PASSWORD '${a}'; CREATE ROLE ${rolB} LOGIN PASSWORD '${b}'`);
  await caso('CP-396', 'la anterior aún entra', 'postgres', { POSTGRES_ACTUAL: url(b, rolB), POSTGRES_ANTERIOR: url(a) }, { codigo: 1, nuevo: 'ACEPTADA', anterior: 'ACEPTADA' });
  await caso('CP-398', 'el acceso histórico aún entra', 'emos-retirado', { EMOS_ANTERIOR: url(a) }, { codigo: 1, anterior: 'ACEPTADA' });
  await sql.unsafe(`ALTER ROLE ${rol} PASSWORD '${b}'`);
  await caso('CP-396', 'rotada: nueva entra y anterior no', 'postgres', { POSTGRES_ACTUAL: url(b), POSTGRES_ANTERIOR: url(a) }, { codigo: 0, nuevo: 'ACEPTADA', anterior: 'RECHAZADA' });
  await caso('CP-398', 'cuenta Ceneris rotada', 'ceneris', { CENERIS_ACTUAL: url(b), CENERIS_ANTERIOR: url(a) }, { codigo: 0, nuevo: 'ACEPTADA', anterior: 'RECHAZADA' });
  await caso('CP-398', 'acceso histórico revocado', 'emos-retirado', { EMOS_ANTERIOR: url(a) }, { codigo: 0, anterior: 'RECHAZADA' });
  const caida = (p) => { const u = new URL(url(p)); u.port = '1'; return u.href; };
  await caso('CP-396', 'servidor caído no acredita revocación', 'postgres', { POSTGRES_ACTUAL: caida(b), POSTGRES_ANTERIOR: caida(a) }, { codigo: 1, nuevo: 'INCONCLUSA', anterior: 'INCONCLUSA' });
  await caso('CP-396', 'falta la credencial anterior', 'postgres', { POSTGRES_ACTUAL: url(b) }, { codigo: 2 });
  await sql.unsafe(`DROP ROLE ${rol}; DROP ROLE ${rolB}`);

  // ---- JWT contra la API real de SIGMA ----
  const email = `qa-ss26-${randomBytes(3).toString('hex')}@sigma.test`;
  const pass = secreto();
  await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash)
            SELECT id, 'QA', 'SS26', ${email}, ${await hash(pass, 10)} FROM roles WHERE nombre = 'administrador'`;
  const arrancar = async (jwtSecret) => {
    const p = spawn(process.execPath, ['dist/src/main.js'], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_ENV: 'production', PORT: String(API), JWT_SECRET: jwtSecret, REDIS_URL: '', CENERIS_DB_URL: '', SMTP_USER: '', SMTP_PASS: '', AWS_SECRET_ID: '' },
    });
    let log = '';
    p.stdout.on('data', (d) => (log = (log + d).slice(-3000)));
    p.stderr.on('data', (d) => (log = (log + d).slice(-3000)));
    procesos.push(p);
    for (let i = 0; i < 120; i++) {
      if (p.exitCode !== null) throw Error(`La API se cerró: ${log}`);
      const r = await fetch(`http://127.0.0.1:${API}/health`).catch(() => null);
      if (r?.status === 200) return p;
      await new Promise((s) => setTimeout(s, 500));
    }
    throw Error(`La API no respondió: ${log}`);
  };
  const parar = (p) => new Promise((s) => { p.on('exit', s); p.kill(); });
  const entrar = async () => {
    const r = await fetch(`http://127.0.0.1:${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
    assert.equal(r.status, 200, `login ${r.status}`);
    const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
    const token = cookies.find((c) => c.split('=')[1]?.split('.').length === 3).split('=')[1];
    secretos.push(token);
    return { token, cookies: cookies.join('; ') };
  };
  const endpoint = { JWT_ENDPOINT: `http://127.0.0.1:${API}/auth/me` };
  let api = await arrancar(secreto());
  const vieja = await entrar();
  const otra = await entrar();
  await caso('CP-395', 'sin rotar: ambos accesos valen', 'jwt', { ...endpoint, JWT_ACTUAL: otra.token, JWT_ANTERIOR: vieja.token }, { codigo: 1, nuevo: 'ACEPTADA', anterior: 'ACEPTADA' });
  await parar(api);
  api = await arrancar(secreto());
  const nueva = await entrar();
  await caso('CP-395', 'JWT_SECRET rotado: el acceso anterior no vale', 'jwt', { ...endpoint, JWT_ACTUAL: nueva.token, JWT_ANTERIOR: vieja.token }, { codigo: 0, nuevo: 'ACEPTADA', anterior: 'RECHAZADA' });
  const refresco = await fetch(`http://127.0.0.1:${API}/auth/refresh`, { method: 'POST', headers: { Cookie: vieja.cookies } });
  console.log(`DATO   CP-395 · /auth/refresh con la sesión anterior a la rotación responde ${refresco.status} (la guía avisa que rotar JWT no cierra por sí solo las sesiones)`);
  await parar(api);

  // ---- SMTP con STARTTLS ----
  const [sa, sb] = [secreto(), secreto()];
  let aceptadas = [sa, sb];
  const contexto = tls.createSecureContext({ cert: readFileSync(join(TLS_DIR, 'cert.pem')), key: readFileSync(join(TLS_DIR, 'key.pem')) });
  const atender = (s, seguro) => {
    let paso = '';
    s.on('error', () => {});
    s.on('data', (d) => {
      const l = d.toString().trim();
      const validar = (b64) => {
        const partes = Buffer.from(b64, 'base64').toString().split('\0');
        s.write(aceptadas.includes(partes.at(-1)) ? '235 OK\r\n' : '535 5.7.8 Authentication failed\r\n');
      };
      if (paso === 'plain') { paso = ''; return validar(l); }
      if (/^EHLO|^HELO/i.test(l)) return s.write(seguro ? '250-local\r\n250 AUTH PLAIN\r\n' : '250-local\r\n250 STARTTLS\r\n');
      if (/^STARTTLS/i.test(l)) {
        s.removeAllListeners('data');
        return s.write('220 Ready\r\n', () => atender(new tls.TLSSocket(s, { isServer: true, secureContext: contexto }), true));
      }
      if (/^AUTH PLAIN$/i.test(l)) { paso = 'plain'; return s.write('334 \r\n'); }
      if (/^AUTH PLAIN /i.test(l)) return validar(l.slice(11));
      if (/^QUIT/i.test(l)) { s.write('221 Bye\r\n'); return s.end(); }
      s.write('250 OK\r\n');
    });
  };
  servidor = net.createServer((s) => { s.write('220 local ESMTP\r\n'); atender(s, false); });
  await new Promise((r) => servidor.listen(SMTP, '127.0.0.1', r));
  const smtp = { SMTP_HOST: 'localhost', SMTP_PORT: SMTP, SMTP_USER_ACTUAL: 'qa', SMTP_PASS_ACTUAL: sb, SMTP_USER_ANTERIOR: 'qa', SMTP_PASS_ANTERIOR: sa };
  await caso('CP-397', 'la anterior aún entra', 'smtp', smtp, { codigo: 1, nuevo: 'ACEPTADA', anterior: 'ACEPTADA' });
  aceptadas = [sb];
  await caso('CP-397', 'rotada: nueva entra y anterior no', 'smtp', smtp, { codigo: 0, nuevo: 'ACEPTADA', anterior: 'RECHAZADA' });
} catch (e) {
  fallos++;
  console.error(`FALLA  ${e.message}`);
} finally {
  for (const p of procesos) if (p.exitCode === null) p.kill();
  servidor?.close();
  await sql.end({ timeout: 2 });
}
console.log(`\n${fallos ? `${fallos} FALLAS` : 'TODO PASA'} · servicios locales desechables; no acredita staging ni producción`);
process.exit(fallos ? 1 : 0);
