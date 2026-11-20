import { readFileSync } from 'fs';
import { join } from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

dotenv.config();
const describeBase = process.env.DATABASE_URL ? describe : describe.skip;

describeBase('SIG-29 · migración del permiso de configuración', () => {
  it('es idempotente, conserva configuradores y no habilita a los lectores; rollback reversible', async () => {
    const cx = postgres(process.env.DATABASE_URL!, { max: 1 });
    const rollback = new Error('rollback de tablas temporales de QA');
    const bloques = (nombre: string) =>
      readFileSync(join(__dirname, '../../..', 'drizzle', nombre), 'utf8')
        .split(/-->\s*statement-breakpoint/)
        .filter((s) => s.trim());
    try {
      await expect(
        cx.begin(async (tx) => {
          // Las tablas temporales ocultan las permanentes solo en esta conexión.
          await tx.unsafe(`
          CREATE TEMP TABLE roles (id serial PRIMARY KEY, nombre text UNIQUE);
          CREATE TEMP TABLE permisos (id serial PRIMARY KEY, modulo text, accion text, descripcion text, UNIQUE(modulo, accion));
          CREATE TEMP TABLE roles_permisos (rol_id int, permiso_id int, PRIMARY KEY(rol_id, permiso_id));
          INSERT INTO roles (nombre) VALUES ('administrador'), ('lider_proyecto'), ('supervisor'), ('configurador_personalizado');
          INSERT INTO permisos (modulo, accion) VALUES ('campo', 'umbrales_editar'), ('campo', 'fichas_revisar');
          INSERT INTO roles_permisos SELECT r.id, p.id FROM roles r CROSS JOIN permisos p
          WHERE (r.nombre = 'configurador_personalizado' AND p.accion = 'umbrales_editar')
             OR (r.nombre = 'supervisor' AND p.accion = 'fichas_revisar');
        `);
          for (let i = 0; i < 2; i++) {
            for (const bloque of bloques('0109_permiso_gases_configurar.sql'))
              await tx.unsafe(bloque);
          }
          const asignados = await tx`
          SELECT r.nombre FROM roles r JOIN roles_permisos rp ON rp.rol_id = r.id
          JOIN permisos p ON p.id = rp.permiso_id WHERE p.accion = 'gases_configurar' ORDER BY r.nombre
        `;
          expect(asignados.map((r) => r.nombre)).toEqual([
            'administrador',
            'configurador_personalizado',
            'lider_proyecto',
          ]);
          for (const bloque of bloques(
            '0109_permiso_gases_configurar.down.sql',
          ))
            await tx.unsafe(bloque);
          expect(
            await tx`SELECT * FROM permisos WHERE accion = 'gases_configurar'`,
          ).toHaveLength(0);
          expect(await tx`SELECT * FROM roles_permisos`).toHaveLength(2);
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await cx.end();
    }
  });
});
