/**
 * HT-34-T01 · CA1 contra Redis real (BullMQ).
 *
 * Solo corre con `REDIS_URL_PRUEBAS` (p. ej. redis://127.0.0.1:6379/15); usa un
 * prefijo aleatorio y lo borra al terminar. Sin la variable, se omite.
 *   docker compose up -d redis   (o cualquier Redis local)
 *   REDIS_URL_PRUEBAS=redis://127.0.0.1:6379/15 npx jest cola-trabajos.redis
 */
import IORedis from 'ioredis';
import { randomUUID } from 'crypto';
import { ConfigColaTrabajos } from './cola-trabajos.config';
import { ColaTrabajosService } from './cola-trabajos.service';
import {
  ErrorPermanente,
  EstadoTrabajo,
  SobreTrabajo,
} from './cola-trabajos.tipos';
import { MotorBullmq } from './motor-bullmq';

const URL_PRUEBAS = process.env.REDIS_URL_PRUEBAS;
const describir = URL_PRUEBAS ? describe : describe.skip;

function sobre(tipo: string, clave: string): SobreTrabajo {
  return {
    tipo,
    version: 1,
    programaId: 'prog-1',
    usuarioId: 'usr-1',
    claveIdempotencia: clave,
    datos: { clave },
  };
}

async function esperar<T>(
  leer: () => Promise<T>,
  listo: (v: T) => boolean,
  ms = 10_000,
): Promise<T> {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await leer();
    if (listo(v) || Date.now() > fin) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
}

describir('HT-34-T01 cola BullMQ sobre Redis real', () => {
  jest.setTimeout(30_000);
  const prefijo = `sigma-prueba-${randomUUID().slice(0, 8)}`;
  const config: ConfigColaTrabajos = {
    redisUrl: URL_PRUEBAS ?? null,
    prefijo,
    intentos: 3,
    esperaBaseMs: 50,
    concurrencia: 2,
    retencionCompletadosSeg: 600,
    retencionFallidosSeg: 600,
  };
  let cola: ColaTrabajosService;
  let llamadas: Record<string, number>;
  let arreglado: boolean;
  const terminado = (e: EstadoTrabajo | null) =>
    !!e && (e.estado === 'completado' || e.estado === 'fallido');

  beforeAll(async () => {
    llamadas = {};
    arreglado = false;
    cola = new ColaTrabajosService(config, new MotorBullmq(config));
    const contar = (t: string) => (llamadas[t] = (llamadas[t] ?? 0) + 1);
    cola.registrar('eco', async (s, ctx) => {
      contar('eco');
      await ctx.actualizarAvance(40);
      return { eco: s.datos };
    });
    cola.registrar('inestable', (_s, ctx) => {
      contar('inestable');
      return ctx.intento < 3
        ? Promise.reject(new Error('falla'))
        : Promise.resolve('ok');
    });
    cola.registrar('roto', () => {
      contar('roto');
      return arreglado
        ? Promise.resolve('reparado')
        : Promise.reject(new Error('caído'));
    });
    cola.registrar('invalido', () => {
      contar('invalido');
      return Promise.reject(new ErrorPermanente('payload v9'));
    });
    await cola.iniciar();
  });

  afterAll(async () => {
    await cola?.onModuleDestroy();
    const r = new IORedis(URL_PRUEBAS!);
    const claves = await r.keys(`${prefijo}:*`);
    if (claves.length) await r.del(...claves);
    await r.quit();
  });

  it('completa el trabajo y guarda resultado y avance', async () => {
    const { id, modo } = await cola.encolar(sobre('eco', 'k1'));
    expect(modo).toBe('redis');
    const e = await esperar(() => cola.estado(id), terminado);
    expect(e).toMatchObject({
      estado: 'completado',
      resultado: { eco: { clave: 'k1' } },
    });
    expect(e!.avance).toBe(40);
  });

  it('reintenta con backoff exponencial y termina bien al tercer intento', async () => {
    const { id } = await cola.encolar(sobre('inestable', 'k1'));
    const e = await esperar(() => cola.estado(id), terminado);
    expect(e).toMatchObject({
      estado: 'completado',
      intentosHechos: 3,
      resultado: 'ok',
    });
    expect(llamadas.inestable).toBe(3);
  });

  it('agotados los intentos va a la cola de fallos y se puede reintentar', async () => {
    const { id } = await cola.encolar(sobre('roto', 'k1'));
    const e = await esperar(() => cola.estado(id), terminado);
    expect(e).toMatchObject({
      estado: 'fallido',
      intentosHechos: 3,
      error: 'caído',
    });
    const fallidos = await esperar(
      () => cola.listarFallidos(),
      (l) => l.some((f) => f.id === id),
    );
    expect(fallidos.find((f) => f.id === id)).toMatchObject({
      permanente: false,
      intentosHechos: 3,
      sobre: sobre('roto', 'k1'),
    });

    arreglado = true;
    expect(await cola.reintentarFallido(id)).toMatchObject({ id });
    const otra = await esperar(
      () => cola.estado(id),
      (x) => x?.estado === 'completado',
    );
    expect(otra).toMatchObject({
      estado: 'completado',
      resultado: 'reparado',
      intentosHechos: 1,
    });
    expect((await cola.listarFallidos()).some((f) => f.id === id)).toBe(false);
  });

  it('ErrorPermanente va a la cola de fallos sin reintentar', async () => {
    const { id } = await cola.encolar(sobre('invalido', 'k1'));
    const fallidos = await esperar(
      () => cola.listarFallidos(),
      (l) => l.some((f) => f.id === id),
    );
    expect(fallidos.find((f) => f.id === id)).toMatchObject({
      permanente: true,
      intentosHechos: 1,
    });
    expect(llamadas.invalido).toBe(1);
  });

  it('la clave de idempotencia evita duplicados', async () => {
    const a = await cola.encolar(sobre('eco', 'mismo'));
    const b = await cola.encolar(sobre('eco', 'mismo'));
    expect(b).toMatchObject({ id: a.id, nuevo: false });
  });

  it('un trabajo pendiente sobrevive al reinicio del consumidor', async () => {
    const otroPrefijo = `${prefijo}-reinicio`;
    const cfg = { ...config, prefijo: otroPrefijo };
    const primero = new ColaTrabajosService(cfg, new MotorBullmq(cfg));
    const { id } = await primero.encolar(sobre('eco', 'durable'), {
      retrasoMs: 400,
    });
    await primero.onModuleDestroy(); // el proceso «cae» antes de ejecutarlo

    const segundo = new ColaTrabajosService(cfg, new MotorBullmq(cfg));
    segundo.registrar('eco', (s) =>
      Promise.resolve({ recuperado: s.claveIdempotencia }),
    );
    await segundo.iniciar();
    const e = await esperar(() => segundo.estado(id), terminado);
    expect(e).toMatchObject({
      estado: 'completado',
      resultado: { recuperado: 'durable' },
    });
    await segundo.onModuleDestroy();

    const r = new IORedis(URL_PRUEBAS!);
    const claves = await r.keys(`${otroPrefijo}:*`);
    if (claves.length) await r.del(...claves);
    await r.quit();
  });
});

describe('HT-34-T01 Redis caído', () => {
  it('encolar falla rápido con ColaNoDisponibleError en vez de colgar la petición', async () => {
    const cfg: ConfigColaTrabajos = {
      redisUrl: 'redis://127.0.0.1:1/0', // nadie escucha en el puerto 1
      prefijo: 'sigma-caido',
      intentos: 1,
      esperaBaseMs: 10,
      concurrencia: 1,
      retencionCompletadosSeg: 60,
      retencionFallidosSeg: 60,
    };
    const cola = new ColaTrabajosService(cfg, new MotorBullmq(cfg));
    const inicio = Date.now();
    await expect(cola.encolar(sobre('eco', 'k'))).rejects.toThrow(
      'La cola de trabajos no está disponible',
    );
    expect(Date.now() - inicio).toBeLessThan(5_000);
    await cola.onModuleDestroy();
  });
});
