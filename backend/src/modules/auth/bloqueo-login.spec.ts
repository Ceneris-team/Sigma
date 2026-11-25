/**
 * HU-15 (SIG-36): bloqueo temporal por intentos fallidos de inicio de sesión.
 *
 * Las reglas puras se prueban siempre. Las que dependen del UPDATE atómico se
 * prueban contra PostgreSQL de verdad, con un usuario de prueba que se crea y
 * se borra en la misma suite: lo que interesa es justamente lo que hace la
 * base con peticiones simultáneas, no una copia en memoria.
 *
 * Sin DATABASE_URL esos casos quedan omitidos.
 */
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { roles, usuarios } from '../../db/schema';
import {
  POLITICA_BLOQUEO_POR_DEFECTO,
  estaBloqueado,
  mensajeCuentaBloqueada,
  minutosRestantes,
  politicaBloqueo,
  registrarFalloLogin,
  registrarLoginExitoso,
} from './bloqueo-login';

dotenv.config({ quiet: true });
const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;

describe('Política de bloqueo (HU-15)', () => {
  it('por defecto bloquea a los 5 fallos durante 15 minutos', () => {
    expect(POLITICA_BLOQUEO_POR_DEFECTO).toEqual({
      maxIntentos: 5,
      minutos: 15,
    });
    expect(politicaBloqueo({})).toEqual({ maxIntentos: 5, minutos: 15 });
  });

  it('se configura por entorno', () => {
    expect(
      politicaBloqueo({ LOGIN_MAX_INTENTOS: '3', LOGIN_BLOQUEO_MINUTOS: '30' }),
    ).toEqual({
      maxIntentos: 3,
      minutos: 30,
    });
  });

  it('ignora valores inválidos y vuelve al valor por defecto', () => {
    expect(
      politicaBloqueo({
        LOGIN_MAX_INTENTOS: '0',
        LOGIN_BLOQUEO_MINUTOS: 'abc',
      }),
    ).toEqual({
      maxIntentos: 5,
      minutos: 15,
    });
    expect(
      politicaBloqueo({
        LOGIN_MAX_INTENTOS: '-2',
        LOGIN_BLOQUEO_MINUTOS: '2.5',
      }),
    ).toEqual({
      maxIntentos: 5,
      minutos: 15,
    });
  });

  it('un bloqueo vigente bloquea; uno vencido o ausente no', () => {
    const ahora = new Date('2026-10-22T12:00:00Z');
    expect(estaBloqueado('2026-10-22T12:10:00Z', ahora)).toBe(true);
    expect(estaBloqueado('2026-10-22T11:59:00Z', ahora)).toBe(false);
    expect(estaBloqueado(null, ahora)).toBe(false);
  });

  it('informa los minutos que faltan, redondeando hacia arriba', () => {
    const ahora = new Date('2026-10-22T12:00:00Z');
    expect(minutosRestantes('2026-10-22T12:14:01Z', ahora)).toBe(15);
    expect(minutosRestantes('2026-10-22T12:00:20Z', ahora)).toBe(1);
    expect(mensajeCuentaBloqueada('2026-10-22T12:15:00Z', ahora)).toBe(
      'Cuenta bloqueada por varios intentos fallidos. Intenta nuevamente en 15 minuto(s).',
    );
  });

  it('OBS-20: un desfase de pocos segundos entre la base y Node no muestra 16 minutos', () => {
    const ahora = new Date('2026-10-22T12:00:00.000Z');
    // La base va 250 ms y 3 s adelantada respecto de Node al asignar el bloqueo.
    expect(minutosRestantes('2026-10-22T12:15:00.250Z', ahora)).toBe(15);
    expect(minutosRestantes('2026-10-22T12:15:03.000Z', ahora)).toBe(15);
    // Con otra duración configurada, el tope es esa duración.
    expect(minutosRestantes('2026-10-22T12:30:00.250Z', ahora, 30)).toBe(30);
    expect(mensajeCuentaBloqueada('2026-10-22T12:15:00.250Z', ahora)).toBe(
      'Cuenta bloqueada por varios intentos fallidos. Intenta nuevamente en 15 minuto(s).',
    );
  });
});

describeBase('Bloqueo atómico contra PostgreSQL (HU-15)', () => {
  let pool: Pool;
  let db: Db;
  let usuarioId: string;

  const estado = async () => {
    const [fila] = await db
      .select({
        intentos: usuarios.intentosFallidos,
        bloqueadoHasta: usuarios.bloqueadoHasta,
      })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId));
    return fila;
  };
  const reiniciar = () =>
    db
      .update(usuarios)
      .set({ intentosFallidos: 0, bloqueadoHasta: null })
      .where(eq(usuarios.id, usuarioId));

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
    db = drizzle(pool) as unknown as Db;
    const [rol] = await db.select({ id: roles.id }).from(roles).limit(1);
    const [creado] = await db
      .insert(usuarios)
      .values({
        rolId: rol.id,
        nombres: 'QA',
        apellidos: 'HU-15',
        email: `qa-hu15-${randomUUID()}@prueba.local`,
        passwordHash: 'no-se-usa',
      })
      .returning({ id: usuarios.id });
    usuarioId = creado.id;
  });

  afterAll(async () => {
    if (usuarioId) await db.delete(usuarios).where(eq(usuarios.id, usuarioId));
    if (pool) await pool.end();
  });

  beforeEach(() => reiniciar());

  it('CA1: los primeros 4 fallos solo cuentan; el 5º asigna bloqueadoHasta = ahora + 15 min', async () => {
    for (let i = 1; i <= 4; i++) {
      const r = await registrarFalloLogin(db, usuarioId);
      expect(r.intentos).toBe(i);
      expect(r.bloqueadoHasta).toBeNull();
    }
    const quinto = await registrarFalloLogin(db, usuarioId);
    expect(quinto.intentos).toBe(5);
    expect(estaBloqueado(quinto.bloqueadoHasta)).toBe(true);
    const minutos =
      (new Date(quinto.bloqueadoHasta!).getTime() - Date.now()) / 60_000;
    expect(minutos).toBeGreaterThan(14.5);
    expect(minutos).toBeLessThanOrEqual(15.05);
  });

  it('CA1: la cantidad de intentos y la duración son configurables', async () => {
    const politica = { maxIntentos: 3, minutos: 2 };
    await registrarFalloLogin(db, usuarioId, politica);
    await registrarFalloLogin(db, usuarioId, politica);
    const tercero = await registrarFalloLogin(db, usuarioId, politica);
    expect(estaBloqueado(tercero.bloqueadoHasta)).toBe(true);
    const minutos =
      (new Date(tercero.bloqueadoHasta!).getTime() - Date.now()) / 60_000;
    expect(minutos).toBeGreaterThan(1.5);
    expect(minutos).toBeLessThanOrEqual(2.05);
  });

  it('CA2: 20 fallos simultáneos se cuentan los 20, sin perder ninguno', async () => {
    const resultados = await Promise.all(
      Array.from({ length: 20 }, () => registrarFalloLogin(db, usuarioId)),
    );
    const final = await estado();
    expect(final.intentos).toBe(20);
    // Cada petición vio un valor distinto: ninguna leyó y escribió sobre la misma base.
    expect(new Set(resultados.map((r) => r.intentos)).size).toBe(20);
    expect(estaBloqueado(final.bloqueadoHasta)).toBe(true);
  });

  it('CA3: un login correcto deja el contador en 0', async () => {
    for (let i = 0; i < 4; i++) await registrarFalloLogin(db, usuarioId);

    expect(await registrarLoginExitoso(db, usuarioId)).toBeNull();
    const final = await estado();
    expect(final.intentos).toBe(0);
    expect(final.bloqueadoHasta).toBeNull();
  });

  it('CA3: vencido el bloqueo, un login correcto lo quita', async () => {
    await db
      .update(usuarios)
      .set({
        intentosFallidos: 5,
        bloqueadoHasta: sql`now() - interval '1 minute'`,
      })
      .where(eq(usuarios.id, usuarioId));

    expect(await registrarLoginExitoso(db, usuarioId)).toBeNull();
    const final = await estado();
    expect(final.intentos).toBe(0);
    expect(final.bloqueadoHasta).toBeNull();
  });

  it('SS-40: con el bloqueo vigente, un login correcto no entra ni lo quita', async () => {
    for (let i = 0; i < 5; i++) await registrarFalloLogin(db, usuarioId);
    const antes = await estado();

    const bloqueo = await registrarLoginExitoso(db, usuarioId);
    expect(estaBloqueado(bloqueo)).toBe(true);
    expect(await estado()).toEqual(antes);
  });

  it('SS-40: si la cuenta se bloquea mientras espera la fila, el login correcto no entra', async () => {
    for (let i = 0; i < 4; i++) await registrarFalloLogin(db, usuarioId);
    const otra = await pool.connect();
    try {
      await otra.query('BEGIN');
      await otra.query(
        `UPDATE usuarios SET intentos_fallidos = 5, bloqueado_hasta = now() + interval '15 minutes' WHERE id = $1`,
        [usuarioId],
      );
      // Queda esperando la fila que tiene tomada la otra conexión.
      const login = registrarLoginExitoso(db, usuarioId);
      await new Promise((r) => setTimeout(r, 200));
      await otra.query('COMMIT');
      expect(estaBloqueado(await login)).toBe(true);
    } finally {
      otra.release();
    }
    expect((await estado()).intentos).toBe(5);
  });

  it('vencido el bloqueo, el siguiente fallo cuenta desde 1 (no vuelve a bloquear de inmediato)', async () => {
    await db
      .update(usuarios)
      .set({
        intentosFallidos: 5,
        bloqueadoHasta: sql`now() - interval '1 minute'`,
      })
      .where(eq(usuarios.id, usuarioId));

    const r = await registrarFalloLogin(db, usuarioId);
    expect(r.intentos).toBe(1);
    expect(r.bloqueadoHasta).toBeNull();
  });

  it('un fallo con el bloqueo todavía vigente no lo acorta', async () => {
    for (let i = 0; i < 5; i++) await registrarFalloLogin(db, usuarioId);
    const antes = (await estado()).bloqueadoHasta!;
    const r = await registrarFalloLogin(db, usuarioId);
    expect(r.intentos).toBe(6);
    expect(new Date(r.bloqueadoHasta!).getTime()).toBeGreaterThanOrEqual(
      new Date(antes).getTime(),
    );
  });
});
