import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { db } from '../../db/client';
import { AuthService } from './auth.service';
import { hashToken } from './sesiones';

jest.mock('../../db/client', () => ({ db: {} }));

describe('Recuperacion atomica en PostgreSQL', () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  const enviar = jest.fn().mockResolvedValue(undefined);
  const service = new AuthService(
    {} as never,
    { enviarAvisoContrasenaCambiada: enviar } as never,
  );
  const token = 'enlace-de-prueba';
  const cambiar = () => service.restablecerContrasena(token, 'Prueba2026!');

  beforeAll(async () => {
    await client.connect();
    const local = drizzle(client);
    Object.assign(db, {
      select: local.select.bind(local) as unknown,
      transaction: local.transaction.bind(local) as unknown,
    });
    await client.query(`
      CREATE TEMP TABLE usuarios AS SELECT * FROM public.usuarios WITH NO DATA;
      CREATE TEMP TABLE sesiones AS SELECT * FROM public.sesiones WITH NO DATA;
      SET search_path TO pg_temp;
    `);
  });
  afterAll(async () => {
    await client.end();
  });
  beforeEach(async () => {
    enviar.mockClear();
    await client.query('TRUNCATE pg_temp.usuarios, pg_temp.sesiones');
    await client.query(
      `INSERT INTO usuarios (id, nombres, email, password_hash, activo, token_reset, token_reset_expira)
      VALUES (gen_random_uuid(), 'Test', 'qa@example.test', 'original', true, $1, now() + interval '1 hour')`,
      [hashToken(token)],
    );
    await client.query(
      'INSERT INTO sesiones (usuario_id, activa) SELECT id, true FROM usuarios',
    );
  });

  it('revierte incluso el cierre de sesiones si falla la marca final', async () => {
    await client.query(
      'ALTER TABLE pg_temp.usuarios ADD CONSTRAINT fallo CHECK (sesiones_revocadas_en IS NULL)',
    );
    try {
      await expect(cambiar()).rejects.toThrow();
      const { rows } = await client.query(
        'SELECT password_hash, token_reset, activa FROM usuarios CROSS JOIN sesiones',
      );
      expect(rows).toEqual([
        {
          password_hash: 'original',
          token_reset: hashToken(token),
          activa: true,
        },
      ]);
      expect(enviar).not.toHaveBeenCalled();
    } finally {
      await client.query('ALTER TABLE pg_temp.usuarios DROP CONSTRAINT fallo');
    }
  });

  it('consume una sola vez y revoca la sesion', async () => {
    await cambiar();
    await expect(cambiar()).rejects.toThrow();
    const { rows } = await client.query(
      'SELECT token_reset, activa, sesiones_revocadas_en FROM usuarios CROSS JOIN sesiones',
    );
    expect(rows).toEqual([
      {
        token_reset: null,
        activa: false,
        sesiones_revocadas_en: expect.any(Date) as unknown,
      },
    ]);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('rechaza enlaces expirados', async () => {
    await client.query(
      "UPDATE pg_temp.usuarios SET token_reset_expira = now() - interval '1 hour'",
    );
    await expect(cambiar()).rejects.toThrow();
    expect(enviar).not.toHaveBeenCalled();
  });
});
