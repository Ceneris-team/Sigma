import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { CodigosFichaService } from './codigos-ficha.service';
import { MonitoreoEstresTermicoFrioService } from './monitoreo-estres-termico-frio.service';

const url =
  process.env.HIGIENE_TEST_DATABASE_URL ??
  (process.env.CI === 'true' ? process.env.DATABASE_URL : undefined);
const suite = url ? describe : describe.skip;

suite('Segundo equipo de Estrés Térmico por Frío', () => {
  let cx: ReturnType<typeof postgres>;
  beforeAll(() => {
    cx = postgres(url!, { max: 1 });
  });
  afterAll(async () => {
    await cx.end();
  });

  it('se guarda, se conserva al editar y se puede quitar', async () => {
    const rollback = new Error('Fin de prueba');
    try {
      await drizzle(cx, { schema }).transaction(async (tx) => {
        const codigo = randomUUID().slice(0, 8);
        const [{ id }] = await tx
          .insert(schema.programas)
          .values({ codigo: 'E' + codigo, nombre: codigo, esDemo: true })
          .returning();
        const contexto = {
          id,
          codigo: 'E' + codigo,
          esDemo: true,
          plantillaCodigo: null,
        };
        await programaContextoStorage.run(contexto, async () => {
          const uno = async (consulta: ReturnType<typeof sql>) =>
            (await tx.execute<{ id: string }>(consulta))[0].id;
          const cliente = await uno(
            sql`INSERT INTO clientes (razon_social, programa_id) VALUES ('QA', ${id}) RETURNING id`,
          );
          const sede = await uno(
            sql`INSERT INTO sedes_mineras (nombre, programa_id) VALUES ('QA', ${id}) RETURNING id`,
          );
          const proyectoId = await uno(
            sql`INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, programa_id, fecha_inicio, fecha_fin)
              VALUES ('QA', ${cliente}, ${sede}, ${id}, '2026-01-01', '2026-12-31') RETURNING id`,
          );
          const agenteId = await uno(
            sql`INSERT INTO agentes_monitoreo (nombre, clave, programa_id) VALUES ('Estrés Térmico por Frío', ${'c' + codigo}, ${id}) RETURNING id`,
          );
          const tipo = await uno(
            sql`INSERT INTO tipos_equipo (nombre, programa_id) VALUES ('Equipo QA', ${id}) RETURNING id`,
          );
          const equipo = (n: number) =>
            uno(
              sql`INSERT INTO equipos (numero_serie, tipo_equipo_id, programa_id) VALUES (${codigo + n}, ${tipo}, ${id}) RETURNING id`,
            );
          const equipoId = await equipo(1);
          const equipoId2 = await equipo(2);

          const servicio = new MonitoreoEstresTermicoFrioService(
            tx,
            new CodigosFichaService(tx),
          );
          const dto = {
            accion: 'borrador' as const,
            proyectoId,
            agenteId,
            equipoId,
            equipoId2,
            fechaCampo: '2026-05-10',
            horaInicio: '07:00',
            horaFin: '19:00',
            datosAgente: { lugarActividad: 'Planta' },
          };
          const leer = async (fichaId: string) => {
            const [ficha] = await tx
              .select({
                equipoId: schema.fichasMonitoreo.equipoId,
                datos: schema.fichasMonitoreo.datosAgente,
              })
              .from(schema.fichasMonitoreo)
              .where(eq(schema.fichasMonitoreo.id, fichaId));
            return ficha;
          };

          const { fichaId } = await servicio.guardar(dto);
          const guardada = {
            equipoId,
            datos: { equipo2Id: equipoId2, lugarActividad: 'Planta' },
          };
          expect(await leer(fichaId)).toMatchObject(guardada);
          await servicio.guardar({ ...dto, fichaId });
          expect(await leer(fichaId)).toMatchObject(guardada);
          await servicio.guardar({ ...dto, fichaId, equipoId2: undefined });
          expect(await leer(fichaId)).toMatchObject({
            equipoId,
            datos: { equipo2Id: null },
          });
        });
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
