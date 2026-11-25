import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { programaContextoStorage } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { UsuariosService } from '../usuarios/usuarios.service';
import { CatalogosService } from './catalogos.service';
import { exportarFilas, leerFilas } from './libro-catalogos';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const describeSql = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  ? describe : describe.skip;

describeSql('SIG-85 · catálogos maestros en PostgreSQL', () => {
  it('conserva las referencias, controla el Excel por organización y registra las operaciones', async () => {
    const cx = postgres(url!, { max: 1, connect_timeout: 5 });
    const db = drizzle(cx, { schema });
    const rollback = new Error('Rollback SIG-85');
    try {
      await db.transaction(async (tx) => {
        const [p, otro] = await tx.insert(schema.programas).values(['QA', 'Otro'].map((nombre) => ({
          nombre, codigo: `QA-${randomUUID().slice(0, 8)}`,
        }))).returning();
        const [rol] = await tx.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.nombre, 'administrador'));
        const [admin] = await tx.insert(schema.usuarios).values({
          programaId: p.id, rolId: rol.id, nombres: 'Admin', apellidos: 'QA',
          email: `${randomUUID()}@sigma.test`, passwordHash: 'solo-qa',
        }).returning();
        const ctx = { id: p.id, codigo: p.codigo, esDemo: false, plantillaCodigo: null };
        const actor = { sub: admin.id, rolNombre: 'administrador', programaId: p.id };
        const cat = new CatalogosService(tx);
        const cuentas = new UsuariosService(tx);
        await programaContextoStorage.run(ctx, async () => {
          const [sheet, cols] = ['Catálogos', ['ID', 'Campo', 'Valor', 'Orden', 'Activo']] as const;
          const inicial = await exportarFilas(sheet, [...cols], [[null, 'cv_actividad', 'Inspección', 1, 'Sí']]);
          expect(await cat.importar(inicial, actor.sub)).toEqual({ creadas: 1, actualizadas: 0 });
          const [opcion] = await cat.listarPorCampo('cv_actividad');
          const cambia = await exportarFilas(sheet, [...cols], [[opcion.id, opcion.campo, 'Inspección en campo', 1, 'Sí']]);
          expect(await cat.importar(cambia, actor.sub)).toEqual({ creadas: 0, actualizadas: 1 });
          await cat.eliminar(opcion.id, actor.sub);
          expect(await cat.listarPorCampo(opcion.campo)).toEqual([]);
          const exportado = await leerFilas(await cat.exportar(actor.sub), sheet, ['id'], ['id', 'campo', 'valor', 'orden', 'activo'], 500);
          expect(exportado[0].datos).toMatchObject({ id: opcion.id, activo: 'No', valor: 'Inspección en campo' });

          const invalido = await exportarFilas(sheet, [...cols], [
            [null, 'cv_area', 'Planta', 0, 'Sí'], [randomUUID(), 'cv_area', 'Inválida', 0, 'Sí'],
          ]);
          await expect(cat.importar(invalido, actor.sub)).rejects.toThrow('Fila 3');
          expect(await cat.listarPorCampo('cv_area')).toEqual([]);

          await programaContextoStorage.run({ ...ctx, id: otro.id }, async () => {
            expect(await cat.listarTodos()).toEqual([]);
            await expect(cat.eliminar(opcion.id, actor.sub)).rejects.toThrow('Opción de catálogo no encontrada');
          });

          const correo = `${randomUUID()}@sigma.test`;
          const columnas = ['ID', 'Rol', 'Nombres', 'Apellidos', 'Email', 'DNI', 'Activo', 'Contrasena'];
          const alta = await exportarFilas('Personal', columnas, [
            [null, 'monitorista', 'Luisa', 'QA', correo, '08011223', 'Sí', 'clave-ínicial-de-qa'],
            [null, 'supervisor', 'Mario', 'QA', `${randomUUID()}@sigma.test`, null, 'Sí', 'clave-de-prueba-temporal'],
          ]);
          expect(await cuentas.importarMaestros(alta, actor)).toEqual({ creadas: 2, actualizadas: 0, errores: [] });
          const [persona] = await tx.select().from(schema.usuarios).where(eq(schema.usuarios.email, correo));
          const [sesion] = await tx.insert(schema.sesiones).values({
            usuarioId: persona.id, tokenHash: randomUUID(), programaId: p.id,
            expiraEn: new Date(Date.now() + 3600000).toISOString(),
          }).returning();
          const cambio = await exportarFilas('Personal', columnas, [
            [persona.id, 'monitorista', 'Luisa Ana', 'QA', correo, null, 'No', null],
          ]);
          expect(await cuentas.importarMaestros(cambio, actor)).toEqual({ creadas: 0, actualizadas: 1, errores: [] });
          const [baja] = await tx.select().from(schema.usuarios).where(eq(schema.usuarios.id, persona.id));
          expect(baja).toMatchObject({ activo: false, personalId: persona.personalId, nombres: 'Luisa Ana' });
          const [cerrada] = await tx.select().from(schema.sesiones).where(eq(schema.sesiones.id, sesion.id));
          expect(cerrada).toMatchObject({ activa: false, motivoCierre: 'desactivacion_admin' });
          const salida = await leerFilas(await cuentas.exportarMaestros(actor), 'Personal', ['id'],
            columnas.map((s) => s.toLowerCase()), 500);
          expect(salida.find((r) => r.datos.id === persona.id)?.datos).toMatchObject({ activo: 'No', contrasena: '' });
          const eventos = await tx.select().from(schema.auditoriaAcciones).where(and(eq(schema.auditoriaAcciones.usuarioId, actor.sub)));
          expect(eventos.map((e) => e.accion)).toEqual(expect.arrayContaining([
            'catalogos.crear', 'catalogos.modificar', 'catalogos.desactivar', 'catalogos.importar', 'catalogos.exportar',
            'personal_maestro.crear', 'personal_maestro.desactivar', 'personal_maestro.importar', 'personal_maestro.exportar',
          ]));
          expect(JSON.stringify(eventos)).not.toContain(persona.passwordHash);
        });
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    } finally {
      await cx.end();
    }
  }, 30000);
});
