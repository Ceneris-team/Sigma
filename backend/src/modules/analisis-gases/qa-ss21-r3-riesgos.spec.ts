/**
 * QA · SS-21 (SS HU-19) · Ronda 3 · develop 2528a5df · riesgos del arreglo bc39dbe1 (DEF-50, DEF-51, DEF-52).
 * Series equivalentes, historial y lotes grandes, contra PostgreSQL real. Cada caso corre en un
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

type Fila = [serie: string, valor: string, hora: string];
/** Export Hanwei (.xls) con la serie en cada fila. */
const hanwei = (filas: Fila[], nombreArchivo = 'datos.xls') => {
  const libro = XLSX.utils.book_new();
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
      ...filas.map(([serie, valor, hora]) => [
        serie,
        'OPERADOR_PRUEBA',
        'Punto A',
        0,
        'CO',
        'ppm',
        'Normal',
        valor,
        `28/10/2025 ${hora}`,
      ]),
    ]),
    'Sheet1',
  );
  return [
    {
      nombreArchivo,
      buffer: XLSX.write(libro, {
        type: 'buffer',
        bookType: 'biff8',
      }) as Buffer,
    },
  ];
};
const dos = (serie: string): Fila[] => [
  [serie, '1,5', '14:20:55'],
  [serie, '0', '14:21:55'],
];
const total = (l: Record<string, number>) =>
  Object.values(l).reduce((a, b) => a + b, 0);

describeSql('SS-21 / HU-19 · QA ronda 3 · riesgos (PostgreSQL)', () => {
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  jest.setTimeout(60000);
  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5, onnotice: () => {} });
    db = drizzle(cx, { schema });
  });
  afterAll(async () => {
    const [resto] = await db.execute(
      sql`SELECT count(*)::int AS n FROM programas WHERE codigo LIKE 'QA-SS21R3-%'`,
    );
    await cx?.end();
    expect(resto.n).toBe(0);
  });

  type Ctx = {
    s: AnalisisDatosService;
    usuario: string;
    equipo: (serie: string) => Promise<string>;
    quitar: (id: string) => Promise<void>;
    lecturas: () => Promise<Record<string, number>>;
    auditorias: (id: string) => Promise<number>;
  };
  async function escenario(fn: (c: Ctx) => Promise<void>) {
    await db
      .transaction(async (tx) => {
        const [p] = await tx
          .insert(schema.programas)
          .values({
            codigo: `QA-SS21R3-${randomUUID().slice(0, 8)}`,
            nombre: 'QA SS-21 R3 rollback',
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
              quitar: async (id) => {
                await tx.execute(sql`DELETE FROM equipos WHERE id = ${id}`);
              },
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

  // DEF-66: en verde mientras el defecto siga (marco §6). Al corregirse pasa a rojo y se quita `.failing`.
  it.failing(
    'CP-464 · DEF-66 · historial en los DOS duplicados: tras desactivar uno, reimportar su mismo archivo no agrega lecturas',
    async () => {
      await escenario(async ({ s, usuario, equipo, quitar, lecturas }) => {
        const archivoA = hanwei(dos('QA-H2'));
        const archivoB = hanwei([['QA H2', '3', '16:00:00']], 'otro.xls');
        // Estado que dejaba la versión anterior (DEF-50): cada variante con sus propias lecturas.
        const b = await equipo('QA H2');
        await s.importarLote(archivoB, usuario);
        await quitar(b);
        const a = await equipo('QA-H2');
        await s.importarLote(archivoA, usuario);
        await equipo('QA H2');
        const antes = await lecturas();
        expect(antes).toEqual({ 'QA-H2': 2, 'QA H2': 1 });
        await s.desactivarDetectorDuplicado(a, usuario);
        await s.importarLote(archivoA, usuario);
        await s.importarLote(archivoB, usuario);
        const despues = await lecturas();
        console.log(
          'CP-464 antes',
          JSON.stringify(antes),
          '→ después',
          JSON.stringify(despues),
        );
        expect(total(despues)).toBe(3);
      });
    },
  );

  it('CP-465 · dos equipos que solo difieren en guion o espacio se muestran como ambiguos y no se mezclan', async () => {
    await escenario(async ({ s, usuario, equipo, lecturas }) => {
      await equipo('QA-A-11');
      await equipo('QA-A-1 1');
      expect(
        (await s.revisarDetectores(hanwei(dos('QA-A-11')))).pendientes,
      ).toEqual([expect.objectContaining({ motivo: 'ambiguo' })]);
      await expect(
        s.importarLote(hanwei(dos('QA-A-11')), usuario),
      ).rejects.toMatchObject({ status: 409 });
      expect(await lecturas()).toEqual({});
    });
  });

  it('CP-466 · un inventario con QA-B82, QA B82 y QAB82 se resuelve desde gases y conserva sus lecturas', async () => {
    await escenario(async ({ s, usuario, equipo, lecturas, auditorias }) => {
      const conHistorial = await equipo('QA-B82');
      await s.importarLote(hanwei(dos('QA-B82')), usuario);
      const b = await equipo('QA B82');
      const c = await equipo('QAB82');
      await expect(
        s.importarLote(hanwei(dos('QAB82')), usuario),
      ).rejects.toMatchObject({ status: 409 });
      await s.desactivarDetectorDuplicado(b, usuario);
      await s.desactivarDetectorDuplicado(c, usuario);
      await expect(
        s.desactivarDetectorDuplicado(conHistorial, usuario),
      ).rejects.toMatchObject({ status: 409 });
      expect([await auditorias(b), await auditorias(c)]).toEqual([1, 1]);
      for (const v of ['QA-B82', 'QA B82', 'QAB82'])
        await s.importarLote(hanwei(dos(v), `${v}.xls`), usuario);
      expect(await lecturas()).toEqual({ 'QA-B82': 2 });
    });
  });

  it('CP-467 · lote de 3000 filas con dos escrituras de la misma serie: se guardan las 1500 lecturas, una vez', async () => {
    await escenario(async ({ s, usuario, equipo, lecturas }) => {
      await equipo('QA-GR');
      const filas: Fila[] = [];
      const hora = (i: number) =>
        [Math.floor(i / 3600), Math.floor(i / 60) % 60, i % 60]
          .map((n) => String(n).padStart(2, '0'))
          .join(':');
      for (let i = 0; i < 1500; i++)
        for (const v of ['QA-GR', 'QAGR'])
          filas.push([v, String((i % 7) + 1), hora(i * 30)]);
      const t = Date.now();
      const r = await s.importarLote(hanwei(filas), usuario);
      console.log(
        'CP-467',
        Date.now() - t,
        'ms ·',
        JSON.stringify(await lecturas()),
        '· importadas',
        r.archivos[0].importacion?.filasImportadas,
      );
      expect(r.archivos[0].error).toBeNull();
      expect(await lecturas()).toEqual({ 'QA-GR': 1500 });
      expect(r.archivos[0].importacion?.filasImportadas).toBe(1500);
    });
  });

  it('CP-468 · tras desactivar el equipo con historial, Flota sigue mostrando un solo detector con su calibración', async () => {
    await escenario(async ({ s, usuario, equipo, lecturas }) => {
      const viejo = await equipo('QA-FL');
      await s.importarLote(hanwei(dos('QA-FL')), usuario);
      const [catalogado] = (await s.detectores()).filter(
        (d) => d.serie === 'QA-FL',
      );
      await s.registrarDetector(
        {
          serie: 'QA-FL',
          marca: 'Hanwei',
          modelo: 'QA',
          fechaCalibracion: '2025-10-01',
          fechaVencimiento: '2026-10-01',
        },
        catalogado.id,
      );
      await equipo('QA FL');
      await s.desactivarDetectorDuplicado(viejo, usuario);
      await s.importarLote(
        hanwei([['QA FL', '2', '17:00:00']], 'nuevo.xls'),
        usuario,
      );
      const flota = await s.flota({ desde: '2025-10-28', hasta: '2025-10-28' });
      console.log(
        'CP-468',
        JSON.stringify(await lecturas()),
        JSON.stringify(flota.equipos),
      );
      expect(await lecturas()).toEqual({ 'QA-FL': 3 });
      expect(flota.totalEquipos).toBe(1);
      expect(flota.equipos[0]).toMatchObject({
        equipo: 'QA-FL',
        estadoCalibracion: 'vigente',
        fechaProximaCalibracion: '2026-10-01',
      });
    });
  });
});
