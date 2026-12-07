/**
 * SS-274 · QA del límite de login por IP compartido en Redis (OBS-152).
 *   CP-226  con 2 instancias, el intento 31 de la misma IP da 429 en cualquiera.
 *   CA-02   el límite sobrevive a un reinicio.
 * Levanta instancias REALES del backend (procesos aparte, cada una con su puerto)
 * contra una base de PRUEBA y mide por HTTP.
 *
 *   SIGMA_APP_DB_PASSWORD=… DATABASE_URL_ADMIN=postgres://…/sigma_xxx_test \
 *   REDIS_URL_QA=redis://127.0.0.1:6391/0 npx ts-node scripts/qa-ss274-limite-ip.ts
 * Salida 0 = todo correcto, 1 = algún criterio falla.
 */
import { ChildProcess, spawn } from 'child_process';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import IORedis from 'ioredis';

const admin = process.env.DATABASE_URL_ADMIN!;
if (!admin || !/test/i.test(admin))
  throw new Error('Usa una base de prueba (con «test» en el nombre).');
const u = new URL(admin);
u.username = 'sigma_app';
u.password = encodeURIComponent(process.env.SIGMA_APP_DB_PASSWORD!);
const REDIS_QA = process.env.REDIS_URL_QA!;
const LIMITE = 30;

function fijarEntorno(redisUrl: string) {
  return {
    ...process.env,
    DATABASE_URL: u.toString(),
    DATABASE_URL_ADMIN: admin,
    NODE_ENV: 'test',
    TZ: 'America/Lima',
    JWT_SECRET: process.env.JWT_SECRET ?? 'qa-solo-pruebas',
    REDIS_URL: redisUrl,
    LOGIN_LIMITE_IP: String(LIMITE),
    LOGIN_VENTANA_SEG: '300',
    TS_NODE_TRANSPILE_ONLY: 'true',
  };
}

/** Modo hijo: una instancia del backend escuchando en un puerto. */
async function servir(puerto: number) {
  Object.assign(process.env, fijarEntorno(process.env.REDIS_URL ?? ''));
  process.chdir(mkdtempSync(join(tmpdir(), 'sigma-ss274-')));

  /* eslint-disable @typescript-eslint/no-require-imports -- después de fijar el entorno: db/client lee DATABASE_URL al importarse */
  const { arrancarApp } =
    require('./ht22/arrancar-app') as typeof import('./ht22/arrancar-app');
  const app = await arrancarApp();
  // Igual que src/arranque.ts: sin esto req.ip sería siempre 127.0.0.1.
  const { trustProxy } =
    require('../src/modules/auth/limite-login') as typeof import('../src/modules/auth/limite-login');
  /* eslint-enable @typescript-eslint/no-require-imports */
  app.set('trust proxy', trustProxy());
  await app.listen(puerto, '127.0.0.1');
  console.log(`INSTANCIA LISTA ${puerto}`);
}

const hijos: ChildProcess[] = [];
function lanzar(puerto: number, redisUrl: string): Promise<ChildProcess> {
  const h = spawn(
    process.execPath,
    [require.resolve('ts-node/dist/bin.js'), __filename, `--servir=${puerto}`],
    { env: fijarEntorno(redisUrl), stdio: ['ignore', 'pipe', 'pipe'] },
  );
  hijos.push(h);
  let log = '';
  h.stdout.on('data', (d) => (log += d));
  h.stderr.on('data', (d) => (log += d));
  (h as ChildProcess & { log: () => string }).log = () => log;
  return new Promise((res, rej) => {
    const t = setInterval(() => {
      if (log.includes(`INSTANCIA LISTA ${puerto}`)) {
        clearInterval(t);
        res(h);
      }
    }, 500);
    h.on('exit', () => {
      clearInterval(t);
      rej(new Error(`La instancia ${puerto} terminó:\n${log.slice(-800)}`));
    });
    setTimeout(
      () => rej(new Error(`La instancia ${puerto} no arrancó en 120 s`)),
      120_000,
    );
  });
}
const matar = (h: ChildProcess) =>
  new Promise<void>((res) => {
    h.once('exit', () => res());
    h.kill();
    setTimeout(res, 3000);
  });

let seq = 0;
const nuevaIp = () => `10.27.4.${(++seq % 250) + 1}`;
const intento = async (puerto: number, ip: string) =>
  (
    await fetch(`http://127.0.0.1:${puerto}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({
        email: 'no-existe-ss274@ss274.test',
        password: 'Incorrecta-1!',
      }),
    })
  ).status;
async function ráfaga(puerto: number, ip: string, n: number) {
  const estados: number[] = [];
  for (let i = 0; i < n; i++) estados.push(await intento(puerto, ip));
  return estados;
}

let fallos = 0;
const verifica = (ok: boolean, texto: string) => {
  console.log(`${ok ? 'OK ' : '!! '} ${texto}`);
  if (!ok) fallos++;
};

async function main() {
  const redis = new IORedis(REDIS_QA);
  const claves = await redis.keys('sigma:limite:*');
  if (claves.length) await redis.del(...claves);
  try {
    // ── ANTES: sin Redis cada instancia cuenta aparte ──
    console.log('\n[1] Sin REDIS_URL (comportamiento anterior): 2 instancias');
    const a0 = await lanzar(3741, '');
    const b0 = await lanzar(3742, '');
    const ip0 = nuevaIp();
    const r0 = await ráfaga(3741, ip0, LIMITE + 1);
    verifica(
      r0[LIMITE] === 429,
      `instancia A: el intento ${LIMITE + 1} da 429 (${r0[LIMITE]})`,
    );
    const e0 = await intento(3742, ip0);
    verifica(
      e0 === 401,
      `instancia B NO conoce esos intentos y deja pasar (HTTP ${e0}) → el defecto de OBS-152`,
    );
    await matar(a0);
    await matar(b0);

    // ── DESPUÉS: con Redis compartido ──
    console.log('\n[2] Con REDIS_URL compartido: 2 instancias (CP-226)');
    const a = await lanzar(3743, REDIS_QA);
    const b = await lanzar(3744, REDIS_QA);
    const ip = nuevaIp();
    const rA = await ráfaga(3743, ip, 20);
    const rB = await ráfaga(3744, ip, 10);
    verifica(
      [...rA, ...rB].every((s) => s === 401),
      '30 intentos repartidos entre A (20) y B (10): todos pasan al login (401)',
    );
    const e31 = await intento(3743, ip);
    verifica(e31 === 429, `el intento 31, en A: 429 (HTTP ${e31})`);
    const e32 = await intento(3744, ip);
    verifica(
      e32 === 429,
      `el siguiente, en B: 429 (HTTP ${e32}) → B vio los intentos de A`,
    );
    const otra = await intento(3744, nuevaIp());
    verifica(otra === 401, `otra IP no se ve afectada (HTTP ${otra})`);

    console.log('\n[3] Reinicio de las dos instancias (CA-02)');
    await matar(a);
    await matar(b);
    const c = await lanzar(3745, REDIS_QA);
    const tras = await intento(3745, ip);
    verifica(
      tras === 429,
      `instancia nueva, misma IP: sigue en 429 (HTTP ${tras})`,
    );
    await matar(c);

    console.log('\n[4] Redis caído: el login NO debe dar 5xx');
    const d = await lanzar(3746, 'redis://127.0.0.1:6399/0');
    const t = Date.now();
    const caido = await ráfaga(3746, nuevaIp(), 3);
    verifica(
      caido.every((s) => s === 401),
      `con Redis inexistente responde 401, no 5xx (${caido.join(',')}) en ${Date.now() - t} ms`,
    );
    await matar(d);
  } finally {
    for (const h of hijos) h.kill();
    const sobra = await redis.keys('sigma:limite:*');
    if (sobra.length) await redis.del(...sobra);
    await redis.quit();
  }
  console.log(
    fallos
      ? `\n${fallos} criterio(s) FALLAN`
      : '\nTodos los criterios se cumplen',
  );
  process.exit(fallos ? 1 : 0);
}

const servirArg = process.argv.find((a) => a.startsWith('--servir='));
(servirArg ? servir(Number(servirArg.split('=')[1])) : main()).catch((e) => {
  console.error(e);
  process.exit(1);
});
