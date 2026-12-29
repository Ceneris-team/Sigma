import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { CodigosFichaService } from './codigos-ficha.service';
import { MonitoreoEstresTermicoCalorService } from './monitoreo-estres-termico-calor.service';
import { MonitoreoEstresTermicoFrioService } from './monitoreo-estres-termico-frio.service';
import { MonitoreoGasesService } from './monitoreo-gases.service';
import { MonitoreoIluminacionService } from './monitoreo-iluminacion.service';
import { MonitoreoPsicosocialService } from './monitoreo-psicosocial.service';
import { MonitoreoRadiacionUvService } from './monitoreo-radiacion-uv.service';
import { MonitoreoSiliceService } from './monitoreo-silice.service';
import { MonitoreoSonometriaService } from './monitoreo-sonometria.service';
import { MonitoreoUsoPantallasService } from './monitoreo-uso-pantallas.service';
import { MonitoreoVibracionCuerpoCompletoService } from './monitoreo-vibracion-cuerpo-completo.service';
import { MonitoreoVibracionManoBrazoService } from './monitoreo-vibracion-mano-brazo.service';

const url =
  process.env.HIGIENE_TEST_DATABASE_URL ??
  (process.env.CI === 'true' ? process.env.DATABASE_URL : undefined);
const suite = url ? describe : describe.skip;

interface ServicioFicha {
  obtenerPrefill(...args: unknown[]): Promise<{ codigoCadena: string }>;
  guardar(dto: unknown): Promise<{ fichaId?: string; codigoCadena: string }>;
}

suite('El código de evaluación se asigna al guardar', () => {
  let cx: ReturnType<typeof postgres>;
  beforeAll(() => {
    cx = postgres(url!, { max: 1 });
  });
  afterAll(async () => {
    await cx.end();
  });

  it.each([
    ['Sonometría', '02', MonitoreoSonometriaService, []],
    ['Vibración Mano Brazo', '03', MonitoreoVibracionManoBrazoService, []],
    [
      'Vibración Cuerpo Completo',
      '04',
      MonitoreoVibracionCuerpoCompletoService,
      [],
    ],
    ['Estrés Térmico por Frío', '05', MonitoreoEstresTermicoFrioService, []],
    ['Estrés Térmico por Calor', '06', MonitoreoEstresTermicoCalorService, []],
    ['Radiación UV', '07', MonitoreoRadiacionUvService, []],
    ['Iluminación', '08', MonitoreoIluminacionService, []],
    ['Sílice', '11', MonitoreoSiliceService, ['Sílice']],
    ['Gases', '12', MonitoreoGasesService, []],
    ['F. Psicosociales', '17', MonitoreoPsicosocialService, []],
    [
      'Uso de Pantallas de Visualización',
      '18',
      MonitoreoUsoPantallasService,
      [],
    ],
  ] as const)('%s', async (nombre, numero, Servicio, argumentos) => {
    const rollback = new Error('Fin de prueba');
    try {
      await drizzle(cx, { schema }).transaction(async (tx) => {
        const codigo = randomUUID().slice(0, 8);
        const [espacio] = await tx
          .insert(schema.programas)
          .values({ codigo: 'C' + codigo, nombre: codigo, esDemo: true })
          .returning();
        await programaContextoStorage.run(
          {
            id: espacio.id,
            codigo: espacio.codigo,
            esDemo: true,
            plantillaCodigo: null,
          },
          async () => {
            const id = espacio.id;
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
              sql`INSERT INTO agentes_monitoreo (nombre, clave, programa_id) VALUES (${nombre}, ${'c' + codigo}, ${id}) RETURNING id`,
            );
            const tiposEquipo: Record<string, string> = {
              Sonometría: 'Sonómetro',
              'Vibración Mano Brazo': 'Vibrómetro',
              'Vibración Cuerpo Completo': 'Vibrómetro',
              'Radiación UV': 'Medidor de radiación UV',
              Iluminación: 'Luxómetro',
              Sílice: 'Bomba de muestreo',
            };
            const tipoEquipo = tiposEquipo[nombre] ?? 'Equipo QA';
            const equipoId = await uno(
              sql`WITH tipo AS (INSERT INTO tipos_equipo (nombre, programa_id) VALUES (${tipoEquipo}, ${id}) RETURNING id)
                INSERT INTO equipos (numero_serie, tipo_equipo_id, programa_id) SELECT ${codigo}, id, ${id} FROM tipo RETURNING id`,
            );
            await tx.execute(
              sql`INSERT INTO proyecto_equipos (proyecto_id, equipo_id, fecha_asignacion) VALUES (${proyectoId}, ${equipoId}, '2026-05-10')`,
            );

            const servicio = new Servicio(
              tx,
              new CodigosFichaService(tx),
            ) as unknown as ServicioFicha;
            const contadores = () =>
              tx
                .select({
                  subtipo: schema.contadoresCodigoFicha.subtipo,
                  contador: schema.contadoresCodigoFicha.contador,
                })
                .from(schema.contadoresCodigoFicha)
                .where(eq(schema.contadoresCodigoFicha.proyectoId, proyectoId));

            const inicial = await servicio.obtenerPrefill(
              proyectoId,
              ...argumentos,
            );
            expect(inicial.codigoCadena).toBe('');
            expect(await contadores()).toEqual([]);

            // Un cliente antiguo aún envía el código que reservó la precarga.
            const dto = {
              accion: 'borrador',
              proyectoId,
              agenteId,
              equipoId,
              codigoCadena: `GLO.SM.99-${numero}-26-999`,
              fechaCampo: '2026-05-10',
              horaInicio: '07:00',
              horaFin: '19:00',
              datosAgente: {},
            };
            const patron = (n: string) =>
              new RegExp(`^GLO\\.SM\\.\\d{2,}-${numero}-\\d{2}-${n}$`);
            const primera = await servicio.guardar(dto);
            const segunda = await servicio.guardar(dto);
            expect(primera.codigoCadena).toMatch(patron('001'));
            expect(segunda.codigoCadena).toMatch(patron('002'));
            expect(segunda.fichaId).not.toBe(primera.fichaId);

            // La edición conserva el código persistido, también si es histórico.
            const historico = 'QA-HISTORICO-CON-MAS-DE-30-CARACTERES';
            await tx
              .update(schema.fichasMonitoreo)
              .set({ codigoCadena: historico })
              .where(eq(schema.fichasMonitoreo.id, primera.fichaId!));
            const editada = await servicio.guardar({
              ...dto,
              fichaId: primera.fichaId,
            });
            expect(editada).toMatchObject({
              fichaId: primera.fichaId,
              codigoCadena: historico,
            });
            const [fila] = await tx
              .select({ codigo: schema.fichasMonitoreo.codigoCadena })
              .from(schema.fichasMonitoreo)
              .where(eq(schema.fichasMonitoreo.id, primera.fichaId!));
            expect(fila.codigo).toBe(historico);
            expect(await contadores()).toEqual([{ subtipo: '', contador: 2 }]);
          },
        );
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
