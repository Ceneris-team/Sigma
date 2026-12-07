/**
 * SS-274 (OBS-152): límite de login por IP compartido en Redis.
 * Con un Redis falso (siempre corre) y contra Redis real si hay REDIS_URL_PRUEBAS
 * (p. ej. redis://127.0.0.1:6391/0): `REDIS_URL_PRUEBAS=... npx jest limite-login-redis`.
 */
import { randomUUID } from 'crypto';
import IORedis from 'ioredis';
import { AlmacenLimiteLogin, FabricaRedis } from './limite-login-redis';

type Registro = Awaited<ReturnType<AlmacenLimiteLogin['increment']>>;
type Ventanas = Map<string, { n: number; vence: number }>;

const LIMITE = 30;
const TTL = 60_000;

/** Redis falso con el mismo contrato que el script Lua: INCR + PEXPIRE + PTTL. */
function redisFalso(compartido: Ventanas) {
  const eval_ = jest.fn(
    (_s: string, _k: number, clave: string, ttl: string) => {
      const ahora = Date.now();
      let r = compartido.get(clave);
      if (!r || r.vence <= ahora) r = { n: 0, vence: ahora + Number(ttl) };
      r.n += 1;
      compartido.set(clave, r);
      return Promise.resolve([r.n, r.vence - ahora]);
    },
  );
  const cliente = {
    eval: eval_,
    on: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
  };
  const fabrica: FabricaRedis = () => cliente as unknown as IORedis;
  return { cliente, fabrica };
}

const golpear = async (a: AlmacenLimiteLogin, ip: string, veces: number) => {
  let r: Registro | undefined;
  for (let i = 0; i < veces; i++)
    r = await a.increment(ip, TTL, LIMITE, 0, 'login');
  return r!;
};

describe('Límite de login por IP en Redis (SS-274)', () => {
  it('sin REDIS_URL cuenta en memoria del proceso (como antes)', async () => {
    const a = new AlmacenLimiteLogin({});
    expect(a.usaRedis).toBe(false);
    expect((await golpear(a, 'ip-a', LIMITE)).isBlocked).toBe(false);
    expect((await golpear(a, 'ip-a', 1)).isBlocked).toBe(true);
  });

  it('CA-01: dos instancias comparten el conteo; el intento 31 es 429 en cualquiera', async () => {
    const { fabrica } = redisFalso(new Map());
    const env = { REDIS_URL: 'redis://x:6379' };
    const a = new AlmacenLimiteLogin(env, fabrica);
    const b = new AlmacenLimiteLogin(env, fabrica);
    expect(a.usaRedis).toBe(true);
    await golpear(a, 'ip-1', 20);
    const r30 = await golpear(b, 'ip-1', 10);
    expect(r30.totalHits).toBe(30);
    expect(r30.isBlocked).toBe(false); // el 30 todavía pasa
    expect((await golpear(a, 'ip-1', 1)).isBlocked).toBe(true); // el 31, en A
    expect((await golpear(b, 'ip-1', 1)).isBlocked).toBe(true); // y también en B
    expect((await golpear(b, 'ip-2', 1)).isBlocked).toBe(false); // otra IP no
  });

  it('CA-02: el conteo sobrevive a un reinicio (instancia nueva, mismo Redis)', async () => {
    const compartido: Ventanas = new Map();
    const env = { REDIS_URL: 'redis://x:6379' };
    const antes = new AlmacenLimiteLogin(env, redisFalso(compartido).fabrica);
    await golpear(antes, 'ip-r', LIMITE);
    await antes.onModuleDestroy();
    const despues = new AlmacenLimiteLogin(env, redisFalso(compartido).fabrica);
    expect((await golpear(despues, 'ip-r', 1)).isBlocked).toBe(true);
  });

  it('si Redis falla, el login no falla: usa la memoria del proceso', async () => {
    const { cliente, fabrica } = redisFalso(new Map());
    cliente.eval.mockRejectedValue(new Error('ECONNREFUSED'));
    const a = new AlmacenLimiteLogin({ REDIS_URL: 'redis://x:6379' }, fabrica);
    const r = await golpear(a, 'ip-f', 3);
    expect(r.totalHits).toBe(3);
    expect(r.isBlocked).toBe(false);
    expect((await golpear(a, 'ip-f', LIMITE)).isBlocked).toBe(true);
  });

  it('usa un prefijo propio y la ventana configurada', async () => {
    const { cliente, fabrica } = redisFalso(new Map());
    const a = new AlmacenLimiteLogin({ REDIS_URL: 'redis://x:6379' }, fabrica);
    await a.increment('k', 45_000, LIMITE, 0, 'login');
    expect(cliente.eval.mock.calls[0][2]).toBe('sigma:limite:login:k');
    expect(cliente.eval.mock.calls[0][3]).toBe('45000');
  });
});

const URL_PRUEBAS = process.env.REDIS_URL_PRUEBAS;
(URL_PRUEBAS ? describe : describe.skip)('contra Redis real (SS-274)', () => {
  const env = { REDIS_URL: URL_PRUEBAS };
  const ips: string[] = [];
  const ip = () => {
    const x = `ss274-${randomUUID()}`;
    ips.push(x);
    return x;
  };
  afterAll(async () => {
    const r = new IORedis(URL_PRUEBAS!);
    await r.del(...ips.map((i) => `sigma:limite:login:${i}`));
    await r.quit();
  });

  it('dos instancias comparten el conteo y el 31 es bloqueado en ambas', async () => {
    const a = new AlmacenLimiteLogin(env);
    const b = new AlmacenLimiteLogin(env);
    const x = ip();
    await golpear(a, x, 20);
    expect((await golpear(b, x, 10)).isBlocked).toBe(false);
    expect((await golpear(a, x, 1)).isBlocked).toBe(true);
    expect((await golpear(b, x, 1)).isBlocked).toBe(true);
    await a.onModuleDestroy();
    await b.onModuleDestroy();
  });

  it('sobrevive a un reinicio y la ventana vence sola', async () => {
    const x = ip();
    const a = new AlmacenLimiteLogin(env);
    await a.increment(x, 1500, 2, 0, 'login');
    await a.increment(x, 1500, 2, 0, 'login');
    await a.onModuleDestroy();
    const b = new AlmacenLimiteLogin(env);
    expect((await b.increment(x, 1500, 2, 0, 'login')).isBlocked).toBe(true);
    await new Promise((r) => setTimeout(r, 1700));
    const libre = await b.increment(x, 1500, 2, 0, 'login');
    expect(libre.totalHits).toBe(1);
    expect(libre.isBlocked).toBe(false);
    await b.onModuleDestroy();
  });
});
