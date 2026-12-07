/**
 * SS-274 (OBS-152): el límite de intentos de login por IP (HU-15) guardado en
 * Redis, para que lo compartan todas las instancias del backend.
 *
 * Con el contador en la memoria de cada proceso, N instancias detrás de un
 * balanceador dejarían pasar N veces el límite, y un reinicio lo pondría a 0.
 * Con `REDIS_URL` el conteo vive en Redis: la petición 31 de una misma IP recibe
 * 429 en cualquier instancia y el conteo sobrevive a un reinicio. Sin
 * `REDIS_URL` todo sigue como antes (memoria del proceso), que es lo correcto
 * con una sola instancia y no exige nada nuevo en producción.
 *
 * Ventana fija: el primer intento de una IP abre la ventana (`ventanaSeg`) y
 * Redis la cierra solo con su vencimiento. El incremento y el vencimiento van en
 * un script Lua, así que son atómicos entre instancias.
 *
 * Si Redis no responde, el login NO falla: se usa el contador en memoria y se
 * avisa en el log. Un 5xx haría que el frontend crea que no hay conexión y abra
 * el login offline (ver limite-login.ts).
 */
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import IORedis, { RedisOptions } from 'ioredis';

type Registro = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/** Lo justo de `new IORedis(...)` que se usa; permite sustituirlo en pruebas. */
export type FabricaRedis = (url: string, opciones: RedisOptions) => IORedis;
const fabricaPorDefecto: FabricaRedis = (url, opciones) =>
  new IORedis(url, opciones);

export const PREFIJO_LIMITE_REDIS = 'sigma:limite:';

const SCRIPT_INCREMENTO = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local t = redis.call('PTTL', KEYS[1])
if t < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); t = tonumber(ARGV[1]) end
return {n, t}
`;

@Injectable()
export class AlmacenLimiteLogin implements ThrottlerStorage, OnModuleDestroy {
  private readonly logger = new Logger('LimiteLogin');
  private readonly local = new ThrottlerStorageService();
  private readonly redis?: IORedis;
  private ultimoAviso = 0;

  constructor(
    env: NodeJS.ProcessEnv = process.env,
    fabrica: FabricaRedis = fabricaPorDefecto,
  ) {
    const url = env.REDIS_URL?.trim();
    if (!url) {
      this.logger.log(
        'Límite de login por IP en memoria del proceso (sin REDIS_URL): con varias instancias cada una cuenta aparte.',
      );
      return;
    }
    // Una petición de login no espera a Redis más de 1 s: pasado ese tiempo
    // (o si no hay conexión) se usa la memoria del proceso. Se deja la cola
    // offline activa para que el primer intento tras arrancar espere a que la
    // conexión termine de abrirse en vez de fallar.
    this.redis = fabrica(url, {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      commandTimeout: 1000,
    });
    this.redis.on('error', (e: Error) => this.avisar(e));
    this.logger.log('Límite de login por IP compartido en Redis.');
  }

  /** `true` si el conteo se guarda en Redis; `false` si es solo en memoria. */
  get usaRedis(): boolean {
    return !!this.redis;
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<Registro> {
    if (!this.redis) {
      return this.local.increment(
        key,
        ttl,
        limit,
        blockDuration,
        throttlerName,
      );
    }
    try {
      const [totalHits, pttl] = (await this.redis.eval(
        SCRIPT_INCREMENTO,
        1,
        `${PREFIJO_LIMITE_REDIS}${throttlerName}:${key}`,
        String(ttl),
      )) as [number, number];
      const segundos = Math.max(1, Math.ceil(pttl / 1000));
      const bloqueado = totalHits > limit;
      return {
        totalHits,
        timeToExpire: segundos,
        isBlocked: bloqueado,
        timeToBlockExpire: bloqueado ? segundos : 0,
      };
    } catch (e) {
      this.avisar(e as Error);
      return this.local.increment(
        key,
        ttl,
        limit,
        blockDuration,
        throttlerName,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }

  private avisar(e: Error) {
    const ahora = Date.now();
    if (ahora - this.ultimoAviso < 30_000) return;
    this.ultimoAviso = ahora;
    this.logger.warn(
      `Redis no responde (${e.message}): el límite de login por IP usa la memoria de este proceso hasta que vuelva.`,
    );
  }
}
