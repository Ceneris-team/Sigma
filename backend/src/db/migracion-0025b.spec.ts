/**
 * SS-33 · la 0025b reasigna al azar la sede de los proyectos vigentes. Solo
 * puede actuar cuando le toca en la cadena: repetida sobre una base que ya
 * tiene migraciones posteriores no debe mover ningún proyecto.
 *
 * Usa tablas temporales dentro de una transacción que se deshace: no toca
 * datos de la base. Sin DATABASE_URL se omite.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';
import postgres from 'postgres';

config({ quiet: true });

const ARCHIVO = '0025b_reasignar_sedes_proyectos_activos.sql';
const SQL = readFileSync(
  join(__dirname, '..', '..', 'drizzle', ARCHIVO),
  'utf8',
).replace(/--.*$/gm, '');
const URL_BASE = process.env.DATABASE_URL;

class Deshacer extends Error {}

/** Ejecuta la 0025b con `registro` aplicado y devuelve la sede del proyecto. */
async function sedeTras(registro: string[] | null): Promise<string> {
  const sql = postgres(URL_BASE as string, { max: 1, onnotice: () => {} });
  let sede = '';
  try {
    await sql.begin(async (tx) => {
      await tx.unsafe(`
        CREATE TEMP TABLE sedes_mineras (id text, nombre text, activa boolean);
        CREATE TEMP TABLE proyectos (
          id text, estado text, sede_minera_id text, updated_at timestamptz
        );
        INSERT INTO sedes_mineras VALUES
          ('inicial', 'Sede del proyecto', TRUE), ('catalogo', 'Tarma', TRUE);
        INSERT INTO proyectos VALUES ('p1', 'activo', 'inicial', now());
        CREATE TEMP TABLE _manual_migrations (filename text PRIMARY KEY);
      `);
      for (const filename of registro ?? []) {
        await tx`INSERT INTO _manual_migrations ${tx({ filename })}`;
      }
      await tx.unsafe(SQL);
      const [fila] = await tx<
        { sede: string }[]
      >`SELECT sede_minera_id AS sede FROM proyectos`;
      sede = fila.sede;
      throw new Deshacer();
    });
  } catch (e) {
    if (!(e instanceof Deshacer)) throw e;
  } finally {
    await sql.end();
  }
  return sede;
}

(URL_BASE ? describe : describe.skip)('SS-33 · 0025b no se repite', () => {
  it('actúa cuando le toca en la cadena', async () => {
    expect(
      await sedeTras([
        '0024_proyecto_dias_traslado_induccion.sql',
        '0025_traslado_dias_individuales.sql',
      ]),
    ).toBe('catalogo');
  });

  it.each([
    ['la siguiente de la cadena', '0026_ficha_codigo_cadena.sql'],
    ['una reciente', '0146_lmp_excedencias.sql'],
    ['una que este código no conoce', '0154_bajas_organizacion.sql'],
  ])('no mueve proyectos si ya está aplicada %s', async (_caso, posterior) => {
    expect(await sedeTras([posterior])).toBe('inicial');
  });

  it('con el registro vacío actúa como en una base nueva', async () => {
    expect(await sedeTras(null)).toBe('catalogo');
  });
});
