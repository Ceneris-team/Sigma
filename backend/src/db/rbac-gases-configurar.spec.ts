import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { sembrarRbacBase } from '../../scripts/rbac-sembrar';

dotenv.config({ quiet: true });
const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
if (!process.env.DATABASE_URL) {
  console.warn(
    'SIG-29 T01: siembra RBAC omitida sin DATABASE_URL, no aprobada.',
  );
}

/** Ejecuta la siembra de producción; todas las tablas son temporales. */
describeBase('SIG-29 · HU-05-T01 gases_configurar en la siembra RBAC', () => {
  let cx: ReturnType<typeof postgres>;
  beforeAll(() => {
    cx = postgres(process.env.DATABASE_URL!, { max: 1 });
  });
  afterAll(async () => {
    if (cx) await cx.end();
  });

  async function conRbac(fn: (tx: postgres.Sql) => Promise<void>) {
    const rollback = new Error('rollback de QA RBAC');
    await expect(
      cx.begin(async (conexion) => {
        await conexion.unsafe(`
        CREATE TEMP TABLE roles (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text UNIQUE,
          etiqueta text, descripcion text
        );
        CREATE TEMP TABLE permisos (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(), modulo text, accion text,
          descripcion text, UNIQUE (modulo, accion)
        );
        CREATE TEMP TABLE roles_permisos (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rol_id uuid, permiso_id uuid,
          UNIQUE (rol_id, permiso_id)
        );
        INSERT INTO roles (nombre) VALUES ('lector_personalizado');
        INSERT INTO permisos (modulo, accion) VALUES ('campo', 'fichas_revisar');
        INSERT INTO roles_permisos (rol_id, permiso_id)
          SELECT r.id, p.id FROM roles r CROSS JOIN permisos p;
      `);
        await fn(conexion as unknown as postgres.Sql);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  }

  const configuradores = (tx: postgres.Sql) => tx`
    SELECT r.nombre FROM roles r JOIN roles_permisos rp ON rp.rol_id = r.id
    JOIN permisos p ON p.id = rp.permiso_id
    WHERE p.modulo = 'campo' AND p.accion = 'gases_configurar' ORDER BY r.nombre
  `;
  const comprobarPersonalizado = async (tx: postgres.Sql) => {
    const permisos = await tx`
      SELECT p.accion FROM roles r JOIN roles_permisos rp ON rp.rol_id = r.id
      JOIN permisos p ON p.id = rp.permiso_id WHERE r.nombre = 'lector_personalizado'
    `;
    expect(permisos.map((p) => p.accion)).toEqual(['fichas_revisar']);
  };

  it('crea gases_configurar y lo asigna solo a administrador y líder, conservando al lector', async () => {
    await conRbac(async (tx) => {
      await sembrarRbacBase(tx);
      expect(
        await tx`SELECT id FROM permisos WHERE modulo = 'campo' AND accion = 'gases_configurar'`,
      ).toHaveLength(1);
      expect((await configuradores(tx)).map((r) => r.nombre)).toEqual([
        'administrador',
        'lider_proyecto',
      ]);
      await comprobarPersonalizado(tx);
    });
  });

  it('repetir la siembra no duplica permisos ni asignaciones', async () => {
    await conRbac(async (tx) => {
      await sembrarRbacBase(tx);
      expect(await sembrarRbacBase(tx)).toEqual({
        roles: 0,
        permisos: 0,
        asignaciones: 0,
      });
      expect((await configuradores(tx)).map((r) => r.nombre)).toEqual([
        'administrador',
        'lider_proyecto',
      ]);
      await comprobarPersonalizado(tx);
    });
  });

  it('repone la asignación faltante de configuración sin alterar permisos ajenos', async () => {
    await conRbac(async (tx) => {
      await sembrarRbacBase(tx);
      await tx`DELETE FROM roles_permisos WHERE rol_id IN (SELECT id FROM roles WHERE nombre = 'lider_proyecto')
        AND permiso_id IN (SELECT id FROM permisos WHERE modulo = 'campo' AND accion = 'gases_configurar')`;
      expect(await sembrarRbacBase(tx)).toEqual({
        roles: 0,
        permisos: 0,
        asignaciones: 1,
      });
      expect((await configuradores(tx)).map((r) => r.nombre)).toEqual([
        'administrador',
        'lider_proyecto',
      ]);
      await comprobarPersonalizado(tx);
    });
  });
});
