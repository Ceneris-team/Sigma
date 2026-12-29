import { ValidationPipe } from '@nestjs/common';
import { GuardarFichaBiologicosDto } from './dto/guardar-ficha-biologicos.dto';
import { GuardarFichaDisergonomicosDto } from './dto/guardar-ficha-disergonomicos.dto';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import { CodigosFichaService } from './codigos-ficha.service';
import { MonitoreoBiologicosService } from './monitoreo-biologicos.service';
import { MonitoreoDisergonomicosService } from './monitoreo-disergonomicos.service';
import { MonitoreoService } from './monitoreo.service';

const url =
  process.env.HIGIENE_TEST_DATABASE_URL ??
  (process.env.CI === 'true' ? process.env.DATABASE_URL : undefined);
const suite = url ? describe : describe.skip;

suite('Precarga y guardado de variantes de higiene', () => {
  let cx: ReturnType<typeof postgres>;
  beforeAll(() => {
    cx = postgres(url!, { max: 1 });
  });
  afterAll(async () => {
    await cx.end();
  });

  it.each(['superficie', 'aire', 'general', 'pantallas'])(
    '%s conserva el agente y los datos al editar',
    async (tipo) => {
      // Deshacer también proyectos, asignaciones y contadores tras cada variante.
      const rollback = new Error('Fin de prueba');
      try {
        await drizzle(cx, { schema }).transaction(async (tx) => {
          const bio = tipo === 'superficie' || tipo === 'aire';
          const nombre = bio ? 'Biológicos' : 'F. Disergonómicos';
          const codigo = randomUUID().slice(0, 8);
          const [otro, espacio] = await tx
            .insert(schema.programas)
            .values(
              ['A', 'B'].map((letra) => ({
                codigo: letra + codigo,
                nombre: letra + codigo,
                esDemo: true,
              })),
            )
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
              const [cliente] = await tx.execute<{ id: string }>(
                sql`INSERT INTO clientes (razon_social, programa_id) VALUES ('QA', ${id}) RETURNING id`,
              );
              const [sede] = await tx.execute<{ id: string }>(
                sql`INSERT INTO sedes_mineras (nombre, programa_id) VALUES ('QA', ${id}) RETURNING id`,
              );
              const [proyecto] = await tx.execute<{
                id: string;
              }>(sql`INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, programa_id, fecha_inicio, fecha_fin)
            VALUES ('QA', ${cliente.id}, ${sede.id}, ${id}, '2026-01-01', '2026-12-31') RETURNING id`);
              const proyectoId = proyecto.id;
              const codigos = new CodigosFichaService(tx);
              const servicio = bio
                ? new MonitoreoBiologicosService(tx, codigos)
                : new MonitoreoDisergonomicosService(tx, codigos);
              await tx.execute(
                sql`INSERT INTO agentes_monitoreo (nombre, clave, programa_id) VALUES (${nombre}, ${'a' + codigo}, ${otro.id})`,
              );
              await expect(servicio.obtenerPrefill(proyectoId)).rejects.toThrow(
                'no configurado',
              );
              const [agente] = await tx.execute<{ id: string }>(
                sql`INSERT INTO agentes_monitoreo (nombre, clave, programa_id) VALUES (${nombre}, ${'b' + codigo}, ${id}) RETURNING id`,
              );
              const inicial = await servicio.obtenerPrefill(proyectoId);
              expect(inicial.agente.id).toBe(agente.id);
              const contadores = () =>
                tx
                  .select({
                    subtipo: schema.contadoresCodigoFicha.subtipo,
                    contador: schema.contadoresCodigoFicha.contador,
                  })
                  .from(schema.contadoresCodigoFicha)
                  .where(eq(schema.contadoresCodigoFicha.agenteId, agente.id));
              expect(inicial.codigoCadena).toBe('');
              expect(await contadores()).toEqual([]);
              const fechaCampo = '2026-05-10';
              const dni = String((parseInt(codigo, 16) % 90000000) + 10000000);
              if (!bio) {
                const [persona] = await tx.execute<{ id: string }>(
                  sql`INSERT INTO personal (dni, nombres, apellidos, programa_origen_id) VALUES (${dni}, 'Prueba','QA',${id}) RETURNING id`,
                );
                await tx.execute(
                  sql`INSERT INTO proyecto_personal (proyecto_id,personal_id,fecha_asignacion) VALUES (${proyectoId},${persona.id},${fechaCampo})`,
                );
                const [equipo] = await tx.execute<{
                  id: string;
                }>(sql`WITH tipo AS (INSERT INTO tipos_equipo (nombre,programa_id) VALUES (${codigo},${id}) RETURNING id)
              INSERT INTO equipos (numero_serie,tipo_equipo_id,programa_id) SELECT ${codigo},id,${id} FROM tipo RETURNING id`);
                await tx.execute(
                  sql`INSERT INTO proyecto_equipos (proyecto_id,equipo_id,fecha_asignacion) VALUES (${proyectoId},${equipo.id},${fechaCampo})`,
                );
              }
              const filas = [1, 2].map((numero) => ({
                numero,
                codigoMuestra: 'M' + numero,
                cantidad: '2',
                hora: '08:00',
                tipoMuestreo: 'QA',
              }));
              if (tipo === 'general')
                expect(inicial).toHaveProperty(
                  'datosPorDefecto.factoresRiesgo',
                );
              const datosAgente = bio
                ? {
                    tipoBiologico: tipo,
                    colaboradorNoAplica: true,
                    area: 'Planta',
                    zonaEvaluada: 'Zona A',
                    muestras:
                      tipo === 'superficie'
                        ? filas.map((f) => ({
                            ...f,
                            eColi: true,
                            salmonella: false,
                          }))
                        : [],
                    muestrasAire:
                      tipo === 'aire'
                        ? filas.map((f) => ({
                            ...f,
                            mohos: true,
                            levaduras: false,
                            aerobiosMesofilos: true,
                          }))
                        : [],
                  }
                : {
                    tipoDisergonomico: tipo,
                    ...(tipo === 'general' &&
                    'datosPorDefecto' in inicial &&
                    typeof inicial.datosPorDefecto === 'object'
                      ? inicial.datosPorDefecto
                      : {
                          evaluacion: {
                            pantalla: {
                              respuesta: null,
                              observacion: 'Revisar altura',
                            },
                          },
                          condicionesMobiliario: 'Ajustable',
                        }),
                    tareasPuesto: ['01', '02'].map((item) => ({
                      item,
                      descripcion: 'Tarea ' + item,
                      duracion: '30',
                    })),
                  };
              const dto = {
                proyectoId,
                agenteId: inicial.agente.id,
                codigoCadena: inicial.codigoCadena,
                fechaCampo,
                horaInicio: '07:00',
                horaFin: '19:00',
                datosAgente,
                ...(!bio && {
                  dniEvaluado: dni,
                  nombreEvaluado: 'Prueba QA',
                  areaEvaluado: 'Planta',
                }),
              };
              const pipe = new ValidationPipe({
                whitelist: true,
                forbidNonWhitelisted: true,
                transform: true,
              });
              const guardar = async (
                datos: typeof dto & {
                  accion: 'borrador' | 'firmas';
                  fichaId?: string;
                  notasCampo?: string;
                },
              ) => {
                await pipe.transform(datos, {
                  type: 'body',
                  metatype: bio
                    ? GuardarFichaBiologicosDto
                    : GuardarFichaDisergonomicosDto,
                });
                return servicio.guardar(datos);
              };
              const primera = await guardar({ ...dto, accion: 'borrador' });
              const leer = () =>
                tx
                  .select()
                  .from(schema.fichasMonitoreo)
                  .where(eq(schema.fichasMonitoreo.proyectoId, proyectoId));
              const [guardada] = await leer();
              expect(guardada.datosAgente).toEqual({
                ...datosAgente,
                ...(bio
                  ? { equipoNoAplica: true }
                  : { empresa: inicial.empresa }),
              });
              const segunda = await guardar({
                ...dto,
                fichaId: primera.fichaId,
                codigoCadena: primera.codigoCadena,
                accion: 'firmas',
                notasCampo: 'Revisada',
              });
              expect(segunda.fichaId).toBe(primera.fichaId);
              const flujo = new MonitoreoService(tx, {} as never, {} as never);
              expect(
                await flujo.recalcularEstadoFicha(segunda.fichaId, false),
              ).toBe('borrador');
              const final = await leer();
              expect(final[0].datosAgente).toEqual(guardada.datosAgente);
              expect(final).toMatchObject([
                {
                  id: primera.fichaId,
                  agenteId: agente.id,
                  codigoCadena: primera.codigoCadena,
                  notasCampo: 'Revisada',
                },
              ]);

              const subtipo = {
                superficie: 'SUP',
                aire: 'AMB',
                general: '',
                pantallas: 'PVD',
              }[tipo]!;
              const patron = (n: string) =>
                new RegExp(
                  `^GLO\\.SM\\.\\d{2,}-${bio ? 15 : 16}-\\d{2}${subtipo && '-' + subtipo}-${n}$`,
                );
              expect(primera.codigoCadena).toMatch(patron('001'));
              // Dos altas con el mismo código (reintento o cola offline antigua).
              const repetido = {
                ...dto,
                codigoCadena: primera.codigoCadena,
                accion: 'borrador' as const,
              };
              expect((await guardar(repetido)).codigoCadena).toMatch(
                patron('002'),
              );
              expect((await guardar(repetido)).codigoCadena).toMatch(
                patron('003'),
              );
              // Al editar manda el código persistido, también si es histórico.
              const historico = 'SU-QA-0001';
              await tx
                .update(schema.fichasMonitoreo)
                .set({ codigoCadena: historico })
                .where(eq(schema.fichasMonitoreo.id, primera.fichaId));
              const edicion = {
                ...repetido,
                fichaId: primera.fichaId,
                codigoCadena: 'GLO.SM.99-15-26-SUP-999',
              };
              expect((await guardar(edicion)).codigoCadena).toBe(historico);
              expect(await contadores()).toEqual([{ subtipo, contador: 3 }]);
              // Al pasar a otro proyecto recibe un código de ese proyecto.
              const [destino] = await tx.execute<{
                id: string;
              }>(sql`INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, programa_id, fecha_inicio, fecha_fin)
            VALUES ('QA 2', ${cliente.id}, ${sede.id}, ${id}, '2026-01-01', '2026-12-31') RETURNING id`);
              await tx.execute(
                sql`INSERT INTO proyecto_personal (proyecto_id,personal_id,fecha_asignacion) SELECT ${destino.id},personal_id,fecha_asignacion FROM proyecto_personal WHERE proyecto_id=${proyectoId}`,
              );
              await tx.execute(
                sql`INSERT INTO proyecto_equipos (proyecto_id,equipo_id,fecha_asignacion) SELECT ${destino.id},equipo_id,fecha_asignacion FROM proyecto_equipos WHERE proyecto_id=${proyectoId}`,
              );
              const movida = await guardar({
                ...edicion,
                proyectoId: destino.id,
              });
              expect(movida.fichaId).toBe(primera.fichaId);
              expect(movida.codigoCadena).toMatch(patron('001'));
              await expect(
                guardar({ ...edicion, fichaId: randomUUID() }),
              ).rejects.toThrow('Ficha no encontrada');

              // PDF e informe usan la misma serie y no provocan repetidos.
              const cadenas = new CadenasCustodiaService(
                {} as never,
                tx,
                {} as never,
                codigos,
                {} as never,
                {} as never,
              );
              const heredar = () =>
                tx.execute(
                  sql`UPDATE fichas_monitoreo SET codigo_cadena='QA-'||left(id::text,8) WHERE proyecto_id=${proyectoId}`,
                );
              const codigosDe = async () =>
                (await leer()).map((f) => f.codigoCadena).sort();
              await heredar();
              for (const f of await leer())
                await cadenas['_obtenerOGenerarCodigo'](
                  f.id,
                  f.codigoCadena,
                  proyectoId,
                  f.agenteId,
                  subtipo,
                );
              const exportados = await codigosDe();
              expect(exportados[0]).toMatch(patron('001'));
              expect(exportados[1]).toMatch(patron('002'));
              // Si la posición ya está ocupada, se toma un número libre.
              const [a, b] = await leer();
              const ocupado = b.codigoCadena;
              await tx
                .update(schema.fichasMonitoreo)
                .set({ codigoCadena: ocupado })
                .where(eq(schema.fichasMonitoreo.id, a.id));
              await tx
                .update(schema.fichasMonitoreo)
                .set({ codigoCadena: 'QA-B' })
                .where(eq(schema.fichasMonitoreo.id, b.id));
              expect(
                await cadenas['_obtenerOGenerarCodigo'](
                  b.id,
                  'QA-B',
                  proyectoId,
                  b.agenteId,
                  subtipo,
                ),
              ).toMatch(patron('004'));
              await tx
                .delete(schema.contadoresCodigoFicha)
                .where(eq(schema.contadoresCodigoFicha.agenteId, agente.id));
              await heredar();
              await cadenas.regenerarFichasCampoPorAgente(
                proyectoId,
                agente.id,
              );
              const renumerados = await codigosDe();
              expect(renumerados[0]).toMatch(patron('001'));
              expect(renumerados[1]).toMatch(patron('002'));
              expect((await guardar(repetido)).codigoCadena).toMatch(
                patron('003'),
              );

              // El informe conserva aprobadas y anuladas; el resto salta sus números.
              const cuatro = await guardar(repetido);
              const cinco = await guardar(repetido);
              const [f1, f2, f3] = (await leer())
                .filter((f) => ![cuatro, cinco].some((c) => c.fichaId === f.id))
                .sort((x, y) => x.codigoCadena!.localeCompare(y.codigoCadena!));
              const fijar = (
                fichaId: string,
                valores: Partial<typeof schema.fichasMonitoreo.$inferInsert>,
              ) =>
                tx
                  .update(schema.fichasMonitoreo)
                  .set(valores)
                  .where(eq(schema.fichasMonitoreo.id, fichaId));
              const con = (n: string) => f1.codigoCadena!.replace(/001$/, n);
              await fijar(f1.id, {
                estado: 'aprobada',
                codigoCadena: con('002'),
              });
              await fijar(f2.id, {
                aprobadaInforme: true,
                codigoCadena: con('009'),
              });
              await fijar(f3.id, {
                estado: 'anulado',
                codigoCadena: historico,
              });
              await tx
                .delete(schema.contadoresCodigoFicha)
                .where(eq(schema.contadoresCodigoFicha.agenteId, agente.id));
              for (let vez = 0; vez < 2; vez++) {
                expect(
                  await cadenas.regenerarFichasCampoPorAgente(
                    proyectoId,
                    agente.id,
                  ),
                ).toEqual({ regeneradas: 2, errores: 0 });
                const porId = new Map(
                  (await leer()).map((f) => [f.id, f.codigoCadena]),
                );
                expect(porId.get(f1.id)).toBe(con('002'));
                expect(porId.get(f2.id)).toBe(con('009'));
                expect(porId.get(f3.id)).toBe(historico);
                expect(
                  [porId.get(cuatro.fichaId), porId.get(cinco.fichaId)].sort(),
                ).toEqual([con('001'), con('003')]);
              }
              expect((await guardar(repetido)).codigoCadena).toBe(con('010'));
            },
          );
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
    },
  );
});
