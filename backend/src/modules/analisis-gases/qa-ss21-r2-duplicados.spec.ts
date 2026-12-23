/**
 * QA · SS-21 (SS HU-19) · Ronda 2 · develop 664c90b8 · reprueba de DEF-47 / SS-302 (arreglo d7a2611d).
 * Resolución de duplicados desde el módulo de gases, contra PostgreSQL real. Cada caso corre en un
 * programa de usar y tirar dentro de una transacción que se deshace.
 * `it.failing` en verde = el defecto sigue (marco §6).
 */
import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
class Deshacer extends Error {}

/** Export Hanwei (.xls) con la serie en el archivo y dos lecturas de CO. */
const hanwei = (serie: string) => {
  const libro = XLSX.utils.book_new();
  const fila = (valor: string, hora: string) => [
    serie,
    'OPERADOR_PRUEBA',
    'Punto A',
    0,
    'CO',
    'ppm',
    'Normal',
    valor,
    `28/10/2025 ${hora}`,
  ];
  XLSX.utils.book_append_sheet(
    libro,
    XLSX.utils.aoa_to_sheet([
      [
        'Serial Number',
        'Operator',
        'Location',
        'Channel',
        'Gas',
        'Unit',
        'Alarm',
        'Value',
        'Date',
      ],
      fila('1,5', '14:20:55'),
      fila('0', '14:21:55'),
    ]),
    'Sheet1',
  );
  return [
    {
      nombreArchivo: 'datos.xls',
      buffer: XLSX.write(libro, {
        type: 'buffer',
        bookType: 'biff8',
      }) as Buffer,
    },
  ];
};

describeSql('SS-21 / HU-19 · QA ronda 2 · duplicados (PostgreSQL)', () => {
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  jest.setTimeout(60000);
  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5, onnotice: () => {} });
    db = drizzle(cx, { schema });
  });
  afterAll(async () => {
    const [resto] = await db.execute(
      sql`SELECT count(*)::int AS n FROM programas WHERE codigo LIKE 'QA-SS21R2-%'`,
    );
    await cx?.end();
    expect(resto.n).toBe(0);
  });

  type Ctx = {
    s: AnalisisDatosService;
    usuario: string;
    equipo: (serie: string) => Promise<string>;
    lecturas: () => Promise<Record<string, number>>;
    auditorias: (id: string) => Promise<number>;
  };
  async function escenario(fn: (c: Ctx) => Promise<void>) {
    await db
      .transaction(async (tx) => {
        const [p] = await tx
          .insert(schema.programas)
          .values({
            codigo: `QA-SS21R2-${randomUUID().slice(0, 8)}`,
            nombre: 'QA SS-21 R2 rollback',
            esDemo: true,
          })
          .returning();
        const [t] = await tx.execute(
          sql`INSERT INTO tipos_equipo (nombre, programa_id) VALUES ('Detector de gases', ${p.id}) RETURNING id`,
        );
        const [u] = await tx.execute(
          sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
              SELECT id, 'QA', 'SS21R2', ${`qa-${randomUUID()}@sigma.test`}, 'x', ${p.id} FROM roles WHERE nombre = 'administrador' RETURNING id`,
        );
        await programaContextoStorage.run(
          { id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null },
          () =>
            fn({
              s: new AnalisisDatosService(tx),
              usuario: String(u.id),
              equipo: async (serie) =>
                (
                  await tx
                    .insert(schema.equipos)
                    .values({
                      numeroSerie: serie,
                      marca: 'Hanwei',
                      tipoEquipoId: String(t.id),
                      programaId: p.id,
                    })
                    .returning()
                )[0].id,
              lecturas: async () =>
                Object.fromEntries(
                  (
                    await tx.execute(
                      sql`SELECT equipo, count(*)::int n FROM gas_lecturas WHERE programa_id = ${p.id} GROUP BY equipo`,
                    )
                  ).map((r) => [String(r.equipo), Number(r.n)]),
                ),
              auditorias: async (id) =>
                Number(
                  (
                    await tx.execute(
                      sql`SELECT count(*)::int n FROM auditoria_acciones WHERE registro_id = ${id} AND accion = 'gas_detector.desactivar_duplicado' AND usuario_id = ${String(u.id)}`,
                    )
                  )[0].n,
                ),
            }),
        );
        throw new Deshacer();
      })
      .catch((e) => {
        if (!(e instanceof Deshacer)) throw e;
      });
  }

  it('CP-407 · Hanwei: el duplicado bloquea, se desactiva desde gases con auditoría y el lote se importa', async () => {
    await escenario(async ({ s, usuario, equipo, lecturas, auditorias }) => {
      await equipo('QA-HW');
      const dos = await equipo('qa-hw ');
      expect((await s.revisarDetectores(hanwei('QA-HW'))).pendientes).toEqual([
        expect.objectContaining({ origen: 'hanwei', motivo: 'ambiguo' }),
      ]);
      await s.desactivarDetectorDuplicado(dos, usuario);
      expect(await auditorias(dos)).toBe(1);
      expect((await s.revisarDetectores(hanwei('QA-HW'))).pendientes).toEqual(
        [],
      );
      await s.importarLote(hanwei('QA-HW'), usuario);
      expect(await lecturas()).toEqual({ 'QA-HW': 2 });
    });
  });

  // En verde mientras el defecto siga (marco §6). Al corregirse pasa a rojo y se quita `.failing`.
  it.failing(
    'CP-404 · DEF-52 · tras desactivar el equipo que ya tenía lecturas, reimportar el mismo archivo no las duplica con otra serie',
    async () => {
      await escenario(async ({ s, usuario, equipo, lecturas }) => {
        const original = await equipo('QA-HIS');
        await s.importarLote(hanwei('QA-HIS'), usuario);
        expect(await lecturas()).toEqual({ 'QA-HIS': 2 });
        await equipo('qa-his ');
        await s.desactivarDetectorDuplicado(original, usuario);
        expect(await lecturas()).toEqual({ 'QA-HIS': 2 });
        await s.importarLote(hanwei('QA-HIS'), usuario);
        const despues = await lecturas();
        console.log('Historial tras reimportar:', JSON.stringify(despues));
        expect(Object.values(despues).reduce((a, b) => a + b, 0)).toBe(2);
      });
    },
  );
});
