import { ComplementosGasesService } from '../configuracion-espacio/complementos-gases.service';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import * as s from '../../db/schema';
import { comoTenant } from '../../db/contexto-rls';
import { postgresJsConRls } from '../../db/pools-rls';
import { IdentidadService } from './identidad.service';
import { IdentidadDto } from './identidad.dto';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { ModulosActivosService } from '../configuracion-espacio/modulos-activos.service';
import { PDFDocument } from 'pdf-lib';
const adminUrl = process.env.HU30_TEST_ADMIN_URL,
  appUrl = process.env.HU30_TEST_APP_URL;
const local = (u?: string) =>
  u &&
  new URL(u).hostname === '127.0.0.1' &&
  new URL(u).pathname === '/sigma_hu30_test';
const suite = local(adminUrl) && local(appUrl) ? describe : describe.skip;
suite('HU-30 persistencia y aislamiento con PostgreSQL/RLS', () => {
  it('persiste marca por organización, conserva otras opciones, audita y no modifica bytes sin identidad', async () => {
    const adminSql = postgres(adminUrl!, { max: 1, onnotice: () => {} });
    const appSql = postgres(appUrl!, { max: 4, onnotice: () => {} });
    const admin = drizzle(adminSql, { schema: s }),
      db = drizzle(postgresJsConRls(appSql), { schema: s });
    try {
      const [perfil] =
        await appSql`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
      expect(perfil).toMatchObject({ rolsuper: false, rolbypassrls: false });
      const [a, b] = await admin
        .insert(s.programas)
        .values(
          ['A', 'B'].map((n) => ({
            nombre: 'QA30 ' + n,
            codigo: 'QA30-' + randomUUID().slice(0, 8).toUpperCase(),
          })),
        )
        .returning();
      const [rol] = await admin
        .select()
        .from(s.roles)
        .where(eq(s.roles.nombre, 'administrador'));
      const [user] = await admin
        .insert(s.usuarios)
        .values({
          programaId: a.id,
          rolId: rol.id,
          nombres: 'QA',
          apellidos: 'Identidad',
          email: randomUUID() + '@qa.invalid',
          passwordHash: 'solo-qa',
        })
        .returning();
      await admin
        .update(s.organizaciones)
        .set({ configuracion: { otraOpcion: 'conservar' } })
        .where(eq(s.organizaciones.id, a.id));
      const service = new IdentidadService(db);
      const config = new ConfiguracionEspacioService(
        service,
        db,
        new ModulosActivosService(db, new ComplementosGasesService(db)),
        new ComplementosGasesService(db),
      );
      const actor = {
        sub: user.id,
        rolNombre: 'administrador',
        programaId: a.id,
      };
      const datos = Object.assign(new IdentidadDto(), {
        encabezado: 'Identidad A',
        pie: 'Pie A',
      });
      await comoTenant(a.id, async () => {
        expect((await config.programaAdministrable(a.codigo, actor)).id).toBe(
          a.id,
        );
        await expect(
          config.programaAdministrable(b.codigo, actor),
        ).rejects.toThrow();
        await expect(
          config.programaAdministrable(a.codigo, {
            ...actor,
            rolNombre: 'monitorista',
          }),
        ).rejects.toThrow();
        expect(await service.obtener(a.id)).toBeNull();
        expect((await service.guardar(a.id, datos, user.id)).encabezado).toBe(
          'Identidad A',
        );
        expect((await new IdentidadService(db).obtener(a.id))?.pie).toBe(
          'Pie A',
        );
        await expect(service.obtener(b.id)).rejects.toThrow();
        await expect(service.guardar(b.id, datos, user.id)).rejects.toThrow();
      });
      await comoTenant(b.id, async () =>
        expect(await service.obtener(b.id)).toBeNull(),
      );
      const [org] = await admin
        .select()
        .from(s.organizaciones)
        .where(eq(s.organizaciones.id, a.id));
      expect(org.configuracion.otraOpcion).toBe('conservar');
      const audit = await admin
        .select()
        .from(s.auditoriaAcciones)
        .where(eq(s.auditoriaAcciones.registroId, a.id));
      expect(
        audit.filter((r) => r.accion === 'identidad_visual_actualizada'),
      ).toHaveLength(1);
      const doc = await PDFDocument.create();
      doc.addPage();
      const original = Buffer.from(await doc.save());
      await comoTenant(a.id, async () => {
        const buffer = await service.aplicar(original, 'nuevo.pdf', a.id);
        expect(
          (await PDFDocument.load(buffer)).getPage(0).getHeight(),
        ).toBeGreaterThan(
          (await PDFDocument.load(original)).getPage(0).getHeight(),
        );
      });
      await comoTenant(b.id, async () =>
        expect(await service.aplicar(original, 'nuevo.pdf', b.id)).toBe(
          original,
        ),
      );
      await expect(service.obtener(a.id)).rejects.toThrow();
    } finally {
      await Promise.all([adminSql.end(), appSql.end()]);
    }
  }, 60000);
});
