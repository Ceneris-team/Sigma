/**
 * HT-34-T01 · CA1 «BullMQ/Redis con reintentos y dead-letter».
 *
 * Reglas de la cola probadas con el motor en línea (mismo contrato que el de
 * BullMQ). La prueba contra Redis real está en cola-trabajos.redis.spec.ts.
 */
import {
  ConfigColaTrabajos,
  esperaReintento,
  esRedisUrlValida,
  idTrabajo,
  leerConfigColaTrabajos,
} from './cola-trabajos.config';
import { ColaTrabajosService } from './cola-trabajos.service';
import { ErrorPermanente, SobreTrabajo } from './cola-trabajos.tipos';
import { MotorEnLinea } from './motor-en-linea';
import { Test } from '@nestjs/testing';
import { ColaTrabajosModule } from './cola-trabajos.module';

const CONFIG: ConfigColaTrabajos = {
  redisUrl: null,
  prefijo: 'prueba',
  intentos: 3,
  esperaBaseMs: 10,
  concurrencia: 2,
  retencionCompletadosSeg: 60,
  retencionFallidosSeg: 60,
};

function sobre(tipo: string, clave: string, datos: unknown = {}): SobreTrabajo {
  return {
    tipo,
    version: 1,
    programaId: 'prog-1',
    usuarioId: 'usr-1',
    claveIdempotencia: clave,
    datos,
  };
}

function crear() {
  const motor = new MotorEnLinea(CONFIG);
  const cola = new ColaTrabajosService(CONFIG, motor);
  return { cola, motor };
}

describe('HT-34-T01 configuración de la cola', () => {
  it('sin REDIS_URL queda en modo en línea con valores por defecto', () => {
    const c = leerConfigColaTrabajos({});
    expect(c).toMatchObject({
      redisUrl: null,
      prefijo: 'sigma',
      intentos: 5,
      esperaBaseMs: 5000,
      concurrencia: 2,
    });
    expect(new ColaTrabajosService(c).modo).toBe('en-linea');
  });

  it('con REDIS_URL elige BullMQ y respeta los ajustes del entorno', () => {
    const c = leerConfigColaTrabajos({
      REDIS_URL: 'redis://redis:6379',
      COLA_TRABAJOS_INTENTOS: '7',
      COLA_TRABAJOS_ESPERA_MS: '250',
      COLA_TRABAJOS_CONCURRENCIA: '4',
    });
    expect(c).toMatchObject({
      intentos: 7,
      esperaBaseMs: 250,
      concurrencia: 4,
    });
    expect(new ColaTrabajosService(c).modo).toBe('redis');
  });

  it('valores fuera de rango vuelven al defecto y una URL inválida se rechaza', () => {
    expect(
      leerConfigColaTrabajos({ COLA_TRABAJOS_INTENTOS: '0' }).intentos,
    ).toBe(5);
    expect(
      leerConfigColaTrabajos({ COLA_TRABAJOS_INTENTOS: 'x' }).intentos,
    ).toBe(5);
    expect(() =>
      leerConfigColaTrabajos({ REDIS_URL: 'localhost:6379' }),
    ).toThrow('REDIS_URL no es válida');
    expect(esRedisUrlValida('rediss://u:p@h:6380/1')).toBe(true);
    expect(esRedisUrlValida('http://h')).toBe(false);
  });

  it('el backoff es exponencial: base, 2·base, 4·base', () => {
    expect([1, 2, 3, 4].map((n) => esperaReintento(100, n))).toEqual([
      100, 200, 400, 800,
    ]);
  });

  it('el id deriva de tipo + clave, sin «:» y sin colisiones al limpiar', () => {
    expect(idTrabajo('excel.base-datos', 'abc-123')).toBe(
      'excel.base-datos--abc-123',
    );
    const a = idTrabajo('pdf', 'a:b');
    const b = idTrabajo('pdf', 'a_b');
    expect(a).not.toContain(':');
    expect(a).not.toBe(b);
    expect(idTrabajo('pdf', 'a:b')).toBe(a);
  });
});

describe('HT-34-T01 reintentos y cola de fallos (motor en línea)', () => {
  it('un trabajo exitoso queda completado con su resultado y avance 100', async () => {
    const { cola, motor } = crear();
    const vistos: SobreTrabajo[] = [];
    cola.registrar('eco', async (s, ctx) => {
      vistos.push(s);
      await ctx.actualizarAvance(50);
      return { ok: true };
    });
    const { id, nuevo, modo } = await cola.encolar(
      sobre('eco', 'k1', { n: 1 }),
    );
    expect({ nuevo, modo }).toEqual({ nuevo: true, modo: 'en-linea' });
    await motor.esperarInactividad();

    const e = await cola.estado(id);
    expect(e).toMatchObject({
      estado: 'completado',
      avance: 100,
      intentosHechos: 1,
      resultado: { ok: true },
      programaId: 'prog-1',
      usuarioId: 'usr-1',
    });
    expect(vistos[0].datos).toEqual({ n: 1 });
    await cola.onModuleDestroy();
  });

  it('reintenta con backoff y se recupera si un intento posterior funciona', async () => {
    const { cola, motor } = crear();
    const momentos: number[] = [];
    cola.registrar('inestable', (_s, ctx) => {
      momentos.push(Date.now());
      if (ctx.intento < 3)
        return Promise.reject(new Error(`falla ${ctx.intento}`));
      return Promise.resolve('listo');
    });
    const { id } = await cola.encolar(sobre('inestable', 'k1'));
    await motor.esperarInactividad();

    expect(momentos).toHaveLength(3);
    // Espera ≥ base (10 ms) y luego ≥ 2·base (20 ms); margen por el temporizador.
    expect(momentos[1] - momentos[0]).toBeGreaterThanOrEqual(8);
    expect(momentos[2] - momentos[1]).toBeGreaterThanOrEqual(18);
    expect(await cola.estado(id)).toMatchObject({
      estado: 'completado',
      intentosHechos: 3,
    });
    expect(await cola.listarFallidos()).toEqual([]);
    await cola.onModuleDestroy();
  });

  it('agotados los intentos, el trabajo va a la cola de fallos con su sobre y error', async () => {
    const { cola, motor } = crear();
    let llamadas = 0;
    cola.registrar('roto', () => {
      llamadas++;
      return Promise.reject(new Error('timeout del generador'));
    });
    const s = sobre('roto', 'k1', { informe: 9 });
    const { id } = await cola.encolar(s);
    await motor.esperarInactividad();

    expect(llamadas).toBe(3);
    expect(await cola.estado(id)).toMatchObject({
      estado: 'fallido',
      intentosHechos: 3,
      error: 'timeout del generador',
    });
    const fallidos = await cola.listarFallidos();
    expect(fallidos).toHaveLength(1);
    expect(fallidos[0]).toMatchObject({
      id,
      sobre: s,
      error: 'timeout del generador',
      intentosHechos: 3,
      permanente: false,
    });
    await cola.onModuleDestroy();
  });

  it('ErrorPermanente no se reintenta: pasa directo a la cola de fallos', async () => {
    const { cola, motor } = crear();
    let llamadas = 0;
    cola.registrar('invalido', () => {
      llamadas++;
      return Promise.reject(new ErrorPermanente('versión 9 desconocida'));
    });
    await cola.encolar(sobre('invalido', 'k1'));
    await motor.esperarInactividad();

    expect(llamadas).toBe(1);
    const [f] = await cola.listarFallidos();
    expect(f).toMatchObject({ permanente: true, intentosHechos: 1 });
    await cola.onModuleDestroy();
  });

  it('un tipo sin procesador es un fallo permanente', async () => {
    const { cola, motor } = crear();
    await cola.encolar(sobre('desconocido', 'k1'));
    await motor.esperarInactividad();
    const [f] = await cola.listarFallidos();
    expect(f).toMatchObject({ permanente: true });
    expect(f.error).toContain('No hay procesador registrado');
    await cola.onModuleDestroy();
  });

  it('reintentar desde la cola de fallos vuelve a ejecutar con intentos en cero', async () => {
    const { cola, motor } = crear();
    let arreglado = false;
    cola.registrar('dependiente', () =>
      arreglado
        ? Promise.resolve('ok')
        : Promise.reject(new Error('servicio caído')),
    );
    const { id } = await cola.encolar(sobre('dependiente', 'k1'), {
      intentos: 2,
    });
    await motor.esperarInactividad();
    expect(await cola.listarFallidos()).toHaveLength(1);

    arreglado = true;
    expect(await cola.reintentarFallido(id)).toMatchObject({ id, nuevo: true });
    await motor.esperarInactividad();
    expect(await cola.estado(id)).toMatchObject({
      estado: 'completado',
      intentosHechos: 1,
    });
    expect(await cola.listarFallidos()).toEqual([]);
    expect(await cola.reintentarFallido('no-existe')).toBeNull();
    await cola.onModuleDestroy();
  });

  it('la misma clave de idempotencia no duplica el trabajo', async () => {
    const { cola, motor } = crear();
    let llamadas = 0;
    cola.registrar('unico', () => {
      llamadas++;
      return Promise.resolve();
    });
    const a = await cola.encolar(sobre('unico', 'exp-42'));
    const b = await cola.encolar(sobre('unico', 'exp-42'));
    await motor.esperarInactividad();
    expect(a.id).toBe(b.id);
    expect(b.nuevo).toBe(false);
    expect(llamadas).toBe(1);
    await cola.onModuleDestroy();
  });

  it('respeta la concurrencia configurada', async () => {
    const { cola, motor } = crear();
    let enParalelo = 0;
    let maximo = 0;
    cola.registrar('lento', async () => {
      enParalelo++;
      maximo = Math.max(maximo, enParalelo);
      await new Promise((r) => setTimeout(r, 15));
      enParalelo--;
    });
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) => cola.encolar(sobre('lento', `k${n}`))),
    );
    await motor.esperarInactividad();
    expect(maximo).toBe(CONFIG.concurrencia);
    await cola.onModuleDestroy();
  });

  it('rechaza sobres sin la identidad que exige ADR-004', async () => {
    const { cola } = crear();
    await expect(
      cola.encolar({ ...sobre('x', ''), version: 0 }),
    ).rejects.toThrow('falta version, claveIdempotencia');
    const sinPrograma = { ...sobre('x', 'k') } as Partial<SobreTrabajo>;
    delete sinPrograma.programaId;
    await expect(cola.encolar(sinPrograma as SobreTrabajo)).rejects.toThrow(
      'programaId',
    );
    await expect(
      cola.encolar(sobre('x', 'k'), { intentos: 0 }),
    ).rejects.toThrow('intentos');
    expect(() => {
      cola.registrar('dup', () => Promise.resolve());
      cola.registrar('dup', () => Promise.resolve());
    }).toThrow('Ya hay un procesador');
    await cola.onModuleDestroy();
  });
});

describe('HT-34-T01 el módulo se carga en Nest', () => {
  const previo = process.env.REDIS_URL;
  afterEach(() => {
    if (previo === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = previo;
  });

  it('ColaTrabajosModule expone el servicio global y arranca en línea sin REDIS_URL', async () => {
    delete process.env.REDIS_URL;
    const app = await Test.createTestingModule({
      imports: [ColaTrabajosModule],
    }).compile();
    await app.init();
    const cola = app.get(ColaTrabajosService);
    expect(cola.modo).toBe('en-linea');
    cola.registrar('eco', (s) => Promise.resolve(s.datos));
    const { id } = await cola.encolar(sobre('eco', 'nest', 7));
    await new Promise((r) => setTimeout(r, 20));
    expect(await cola.estado(id)).toMatchObject({
      estado: 'completado',
      resultado: 7,
    });
    await app.close();
  });
});
