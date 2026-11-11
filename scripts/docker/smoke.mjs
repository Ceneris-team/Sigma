/** HT-30: prueba real de Compose, login, semillas, proxy y dependencias nativas. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.env.HT30_REPORT_DIR || '.artifacts/ht30');
mkdirSync(directory, { recursive: true });
const base = `http://127.0.0.1:${process.env.SIGMA_WEB_PORT || 3000}`;
const checks = [];
const compose = (...args) => execFileSync('docker', ['compose', ...args], { encoding: 'utf8', timeout: 120_000 });
async function request(url, options = {}) {
  return fetch(base + url, { ...options, signal: AbortSignal.timeout(15_000) });
}
function record(name) { checks.push({ name, passed: true }); console.log(`OK ${name}`); }

try {
  const page = await request('/login');
  assert.equal(page.status, 200);
  const html = await page.text();
  const asset = html.match(/src="([^\"]*\/_next\/static\/[^\"]+\.js[^\"]*)"/);
  assert.ok(asset, 'El login debe referenciar su JavaScript de producción');
  assert.equal((await request(asset[1].replaceAll('&amp;', '&'))).status, 200);
  record('Login y assets estáticos del servidor standalone');

  const health = await request('/api/health');
  assert.equal(health.status, 200);
  const status = await health.json();
  assert.equal(status.estado, 'ok');
  assert.equal(status.baseDatos, true);
  record('Proxy del frontend al backend y conexión a PostgreSQL');
  assert.equal((await request('/api/auth/me')).status, 401);
  record('API privada rechaza solicitudes sin sesión');
  const worker = await request('/sw.js');
  assert.equal(worker.status, 200);
  assert.match(worker.headers.get('cache-control'), /no-store/);
  record('Service worker disponible sin caché HTTP');

  const password = compose('exec', '-T', 'backend', 'node', '-e',
    "process.stdout.write(require('fs').readFileSync('/run/sigma-secrets/demo-password','utf8').trim())").trim();
  for (const account of ['owner', 'sm', 'cv', 'minsur']) {
    const login = await request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${account}@local.sigma.test`, password }) });
    assert.equal(login.status, 200, `Login ${account}`);
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie, 'Cookie de sesión ausente');
    assert.match(login.headers.get('set-cookie'), /httponly/i);
    const profile = await request('/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(profile.status, 200);
    record(`Sesión válida de la cuenta ficticia ${account}`);
  }

  const query = `SELECT json_build_object('organizaciones',(SELECT count(*) FROM organizaciones), 'programas',(SELECT count(*) FROM programas), 'usuarios',(SELECT count(*) FROM usuarios), 'agentes',(SELECT count(*) FROM agentes_monitoreo), 'proyectos',(SELECT count(*) FROM proyectos))`;
  const counts = () => JSON.parse(compose('exec', '-T', 'postgres', 'psql', '-U', 'sigma', '-d', 'sigma_local', '-At', '-c', query));
  const before = counts();
  assert.deepEqual(before, { organizaciones: 3, programas: 3, usuarios: 4, agentes: 51, proyectos: 3 });
  record('Semilla: tres espacios, cuatro usuarios, 51 agentes y tres proyectos ficticios');
  compose('run', '--rm', '--no-deps', 'bootstrap');
  assert.deepEqual(counts(), before);
  record('Repetir bootstrap no borra ni duplica la semilla');
  assert.equal(compose('exec', '-T', 'redis', 'redis-cli', 'ping').trim(), 'PONG');
  record('Redis disponible');

  const native = "const assert=require('node:assert/strict');const c=require('canvas').createCanvas(16,16);assert(c.toBuffer('image/png').length>0);require('node:child_process').execFileSync('pdftoppm',['-v'],{stdio:'ignore'});require('sharp')({create:{width:8,height:8,channels:3,background:'white'}}).png().toBuffer().then(b=>assert(b.length>0)).catch(()=>process.exit(1));";
  compose('exec', '-T', 'backend', 'node', '-e', native);
  record('Canvas, Sharp y Poppler funcionan dentro de la imagen final');
  const ps = compose('ps', '--format', 'json');
  writeFileSync(path.join(directory, 'arranque-local.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), passed: true, baseUrl: base,
    checks, seedCounts: before, containers: ps.trim().split('\n').map(l => JSON.parse(l)),
  }, null, 2));
} catch (error) {
  writeFileSync(path.join(directory, 'arranque-local.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), passed: false, checks,
    error: error instanceof Error ? error.message : 'Fallo de verificación',
  }, null, 2));
  throw error;
}
