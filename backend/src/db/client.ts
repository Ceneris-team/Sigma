import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import * as schema from './schema';

// Cargar .env explícitamente antes de crear el pool
dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  keepAlive: true,
});

// Sin este handler, un error en una conexión ociosa puede tumbar el proceso.
// Aquí solo lo registramos; pg descarta la conexión mala y la próxima query abre una nueva.
pool.on('error', (err) => {
  console.error('Error inesperado en cliente ocioso de PG:', err.message);
});

export const db = drizzle(pool, { schema });
export type Db = typeof db;