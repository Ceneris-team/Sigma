import { drizzle } from 'drizzle-orm/node-postgres';
import * as dotenv from 'dotenv';
import * as schema from './schema';
import { PoolRls } from './pools-rls';

// Cargar .env explícitamente antes de crear el pool
dotenv.config();

// Prueba de estrés del 14/10/2026 (SIG:DEF-01, meta 2c): con 50 logins a la vez,
// bcrypt ocupa los 4 hilos de libuv y la autenticación de cada conexión nueva
// con PostgreSQL espera detrás de ellos. Con 5 s de tope esos logins devolvían
// 500. Ahora espera 15 s, y las conexiones abiertas no se cierran por estar
// ociosas (idleTimeoutMillis: 0): las que abre `calentarPool` al arrancar siguen
// listas en el próximo cambio de guardia en vez de abrirse todas a la vez.
// HT-21: PoolRls fija app.tenant_id y el rol en cada conexión que entrega (RLS).
const pool = new PoolRls({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 0,
  connectionTimeoutMillis: 15_000,
  keepAlive: true,
});

/**
 * Abre `n` conexiones del pool y las devuelve en seguida, para que el primer
 * pico de logins no tenga que abrirlas. Un fallo aquí no impide arrancar: el
 * pool las abrirá cuando se pidan, como antes.
 */
export async function calentarPool(n = 10): Promise<void> {
  const clientes = await Promise.allSettled(Array.from({ length: Math.min(n, 20) }, () => pool.connect()));
  for (const c of clientes) if (c.status === 'fulfilled') c.value.release();
  const fallidas = clientes.filter((c) => c.status === 'rejected').length;
  if (fallidas) console.error(`calentarPool: ${fallidas} de ${clientes.length} conexiones no se pudieron abrir`);
}

// Sin este handler, un error en una conexión ociosa puede tumbar el proceso.
// Aquí solo lo registramos; pg descarta la conexión mala y la próxima query abre una nueva.
pool.on('error', (err) => {
  console.error('Error inesperado en cliente ocioso de PG:', err.message);
});

export const db = drizzle(pool, { schema });
export type Db = typeof db;