/**
 * Arnés compartido de las pruebas de QA del MIN Sprint 2 (no es un spec: Jest
 * solo ejecuta `*.spec.ts`). Cada historia tiene su propio archivo para poder
 * correrla sola; todos usan esto:
 *
 * - `conectarBase()` abre la conexión en un beforeAll y la cierra en un afterAll.
 * - `enTransaccion()` corre el caso dentro de una transacción que SIEMPRE se
 *   deshace: no queda ni el programa de usar y tirar, ni una lectura, ni una fila
 *   de auditoría, tampoco cuando la prueba falla.
 * - `restos()` comprueba al final que de verdad no quedó nada (marco §6).
 *
 * Sin DATABASE_URL los casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import {
  AnalisisDatosService,
  type GuardarUmbralInput,
} from './analisis-datos.service';

dotenv.config({ quiet: true });

export const hayBase = !!process.env.DATABASE_URL;
export const describeBase = hayBase ? describe : describe.skip;
let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;

/** Abre la base para el archivo que lo llama. `casos` va al aviso si no hay base. */
export function conectarBase(casos: string): void {
  if (!hayBase) {
    console.warn(`Sin DATABASE_URL: ${casos} quedan omitidos, no aprobados.`);
    return;
  }
  beforeAll(() => {
    cx = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
    db = drizzle(cx);
  });
  afterAll(async () => {
    if (cx) await cx.end();
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Harness

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Señal para que `db.transaction` haga ROLLBACK devolviendo lo que midió el caso. */
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de QA del MIN Sprint 2');
  }
}

/** Corre `fn` dentro de una transacción que se deshace siempre. */
export async function enTransaccion<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      throw new Deshacer(await fn(tx));
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

export const filas = async <R>(
  tx: Tx,
  q: ReturnType<typeof sql>,
): Promise<R[]> => (await tx.execute(q)) as unknown as R[];

/** Un programa de usar y tirar dentro de la transacción. */
export async function programa(
  tx: Tx,
  prefijo: string,
  esDemo = false,
): Promise<{ id: string; codigo: string }> {
  const codigo = `${prefijo}-${randomUUID().slice(0, 8)}`.toUpperCase();
  const [p] = await filas<{ id: string }>(
    tx,
    sql`INSERT INTO programas (nombre, codigo, es_demo)
        VALUES (${`QA ${prefijo}`}, ${codigo}, ${esDemo}) RETURNING id`,
  );
  return { id: p.id, codigo };
}

/** El servicio de producción apuntando a la transacción y a un programa fijo. */
export const analisisDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    {
      db: tx,
      programaId: () => Promise.resolve(programaId),
      logger: { log: () => {}, warn: () => {} },
    },
  );

/** Las lecturas de un día para un programa, con un `hash` que no choca entre programas. */
export async function sembrarLecturas(
  tx: Tx,
  programaId: string,
  equipo: string,
  gas: string,
  unidad: string,
  lecturas: Array<[string, number, { prueba?: boolean; evento?: string }?]>,
): Promise<void> {
  const [imp] = await filas<{ id: string }>(
    tx,
    sql`INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programaId}, 'qa-sprint2.xlsx') RETURNING id`,
  );
  const valores = lecturas.map(
    ([t, v, o], i) =>
      sql`(${programaId}, ${imp.id}, ${gas}, ${equipo}, ${t}::timestamp, ${v},
           ${unidad}, ${o?.prueba ?? false}, ${o?.evento ?? null},
           ${`${programaId.slice(0, 8)}${gas}${String(i).padStart(6, '0')}`.slice(0, 40)})`,
  );
  await tx.execute(sql`
    INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                              valor, unidad, es_prueba, evento, hash)
    VALUES ${sql.join(valores, sql`, `)}
  `);
}

/** `n` lecturas desde `inicio` (local, sin zona), cada `paso` segundos. */
export const cada = (inicio: string, n: number, paso: number, valor: number) =>
  Array.from({ length: n }, (_, i): [string, number] => [
    new Date(new Date(`${inicio}Z`).getTime() + i * paso * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' '),
    valor,
  ]);

/** El umbral de H₂S del estándar, como lo siembra la primera importación. */
export async function umbralH2S(tx: Tx, programaId: string): Promise<void> {
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_superior, evacuacion,
                              stel, twa, umbral_cambio, fuente_norma)
    VALUES (${programaId}, 'H2S', 'ppm', 10, 15, 15, 10, 1, 'SSOst0026 6.1.5.A')
  `);
}

export const H2S_EDITADO: GuardarUmbralInput = {
  limiteInferior: null,
  limiteSuperior: 8,
  evacuacion: 15,
  holgura: null,
  stel: 15,
  twa: 10,
  umbralCambio: 1,
};

/** Cuántas filas de QA de este sprint quedaron fuera de la transacción. Tiene que ser 0. */
export async function restos(prefijos: string[]): Promise<number> {
  const like = sql.join(
    prefijos.map((p) => sql`codigo LIKE ${`${p}-%`}`),
    sql` OR `,
  );
  const [r] = (await db.execute(
    sql`SELECT count(*)::int AS n FROM programas WHERE ${like}`,
  )) as unknown as { n: number }[];
  return r.n;
}

// ─────────────────────────────────────────────────────────────────────────────
