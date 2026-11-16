/**
 * HT-21 (SIG-259): los dos clientes de BD del backend fijan el contexto de RLS
 * (contexto-rls.ts) en cada conexión que toman, antes de la consulta.
 *
 *  - pg (`db` de client.ts): PoolRls sobrescribe connect(), que también usa
 *    pool.query() por dentro. Recuerda lo último fijado en cada conexión y no
 *    repite el viaje si no cambió.
 *  - postgres-js (token DB, la mayoría de servicios): drizzle solo llama a
 *    unsafe(), begin() y lee options. El envoltorio reserva una conexión,
 *    fija el contexto y ejecuta la consulta en ella. postgres-js no expone
 *    qué conexión física devuelve reserve(), así que aquí se fija siempre
 *    (un viaje extra por consulta fuera de transacción).
 */
import { Pool, type PoolClient, type PoolConfig } from 'pg';
import type postgres from 'postgres';
import {
  SQL_FIJAR_CONTEXTO,
  contextoRlsActual,
  parametrosContexto,
} from './contexto-rls';

type CallbackConnect = (
  err: Error | undefined,
  client?: PoolClient,
  done?: (release?: unknown) => void,
) => void;

export class PoolRls extends Pool {
  private readonly fijado = new WeakMap<PoolClient, string>();

  constructor(config?: PoolConfig) {
    super(config);
  }

  connect(): Promise<PoolClient>;
  connect(callback: CallbackConnect): void;
  connect(callback?: CallbackConnect): Promise<PoolClient> | void {
    // El contexto se captura AL PEDIR la conexión, en la petición que la pide.
    const params = parametrosContexto(contextoRlsActual());
    const promesa = super.connect().then(async (client) => {
      const clave = params.join('|');
      if (this.fijado.get(client) !== clave) {
        try {
          await client.query(SQL_FIJAR_CONTEXTO, params);
        } catch (e) {
          // Conexión en estado dudoso: se descarta en vez de devolverla al pool.
          this.fijado.delete(client);
          client.release(e as Error);
          throw e;
        }
        this.fijado.set(client, clave);
      }
      return client;
    });
    if (!callback) return promesa;
    promesa.then(
      (c) => callback(undefined, c, (r?: unknown) => c.release(r as Error)),
      (e: Error) => callback(e),
    );
  }
}

type Sql = postgres.Sql;

/** Resultado perezoso compatible con lo que drizzle hace con unsafe(). */
function consultaPerezosa<T>(ejecutar: (valores: boolean) => Promise<T>) {
  let filas: Promise<T> | undefined;
  const objetos = () => (filas ??= ejecutar(false));
  return {
    values: () => ejecutar(true),
    then: <A, B>(
      ok?: ((v: T) => A | PromiseLike<A>) | null,
      error?: ((e: unknown) => B | PromiseLike<B>) | null,
    ) => objetos().then(ok, error),
    catch: <B>(error?: ((e: unknown) => B | PromiseLike<B>) | null) =>
      objetos().catch(error),
    finally: (f?: (() => void) | null) => objetos().finally(f),
  };
}

/**
 * Cliente postgres-js para drizzle con el contexto de RLS por consulta.
 * Las transacciones lo fijan una vez, como primera sentencia.
 */
export function postgresJsConRls(sql: Sql): Sql {
  const envoltorio = {
    options: sql.options,
    parameters: sql.parameters,
    unsafe(query: string, params?: unknown[], opciones?: object) {
      const ctx = parametrosContexto(contextoRlsActual());
      return consultaPerezosa(async (valores) => {
        const reservada = await sql.reserve();
        try {
          await reservada.unsafe(SQL_FIJAR_CONTEXTO, ctx);
          const q = reservada.unsafe(
            query,
            params as postgres.ParameterOrJSON<never>[],
            opciones,
          );
          return valores ? await q.values() : await q;
        } finally {
          reservada.release();
        }
      });
    },
    begin(...args: unknown[]) {
      const ctx = parametrosContexto(contextoRlsActual());
      const fn = args.pop() as (tx: postgres.TransactionSql) => unknown;
      const conContexto = async (tx: postgres.TransactionSql) => {
        await tx.unsafe(SQL_FIJAR_CONTEXTO, ctx);
        return fn(tx);
      };
      return (sql.begin as (...a: unknown[]) => unknown)(...args, conContexto);
    },
    end: (o?: { timeout?: number }) => sql.end(o),
  };
  return envoltorio as unknown as Sql;
}
