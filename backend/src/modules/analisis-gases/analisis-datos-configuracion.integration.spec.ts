import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService, type Umbral } from './analisis-datos.service';
import { GuardarUmbralGasDto } from './dto/guardar-umbral-gas.dto';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
type Programa = { id: string; codigo: string };
type Fila = { id: string };
class Deshacer extends Error {
  constructor(readonly resultado: unknown) {
    super('Rollback HU-12');
  }
}
// Tres lecturas de SO2 bajo cero (-0.3, -1.2 y -0.1) entre lecturas normales: deriva de cero.
const csv = Buffer.from(
  'Time,SO2 (ppm)\r\n28/10/2026 06:00:00,0.4\r\n28/10/2026 06:01:00,-0.3\r\n28/10/2026 06:02:00,-1.2\r\n' +
    '28/10/2026 06:03:00,-0.1\r\n28/10/2026 06:04:00,0.8\r\n',
  'utf8',
);
const eleccion = [
  { clave: 'archivo:0', numeroSerie: 'CW-DERIVA-QA', registrar: true },
];

/** Lo editable de un umbral, para reenviarlo cambiando solo lo que la prueba toca. */
const editables = (u: Umbral) => ({
  limiteInferior: u.limiteInferior,
  limiteSuperior: u.limiteSuperior,
  evacuacion: u.evacuacion,
  holgura: u.holgura,
  stel: u.stel,
  twa: u.twa,
  umbralCambio: u.umbralCambio,
  fuenteNorma: u.fuenteNorma,
});

describeSql('HU-12 · configuración de gases en PostgreSQL (rollback)', () => {
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5 });
    db = drizzle(cx, { schema });
  });
  afterAll(async () => {
    await cx?.end();
  });
  jest.setTimeout(60000);
  async function escenario<T>(
    fn: (
      s: AnalisisDatosService,
      tx: Tx,
      programaId: string,
      usuarioId: string,
    ) => Promise<T>,
  ): Promise<T> {
    try {
      await db.transaction(async (tx) => {
        const [p] = (await tx
          .insert(schema.programas)
          .values({
            codigo: `QA-HU12-${randomUUID().slice(0, 8)}`,
            nombre: 'HU12 rollback',
            esDemo: true,
          })
          .returning()) as Programa[];
        const [rol] = (await tx.execute(sql`INSERT INTO roles (nombre, etiqueta)
          VALUES (${`qa-hu12-${randomUUID().slice(0, 8)}`}, 'QA HU12') RETURNING id`)) as Fila[];
        const [usuario] =
          (await tx.execute(sql`INSERT INTO usuarios (rol_id,nombres,apellidos,email,password_hash,programa_id)
          VALUES (${rol.id}, 'Técnico', 'HU12', ${`qa-hu12-${randomUUID()}@sigma.test`}, 'inutilizable-qa', ${p.id}) RETURNING id`)) as Fila[];
        await programaContextoStorage.run(
          { id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null },
          async () => {
            throw new Deshacer(
              await fn(
                new AnalisisDatosService(tx),
                tx,
                p.id,
                String(usuario.id),
              ),
            );
          },
        );
      });
    } catch (e) {
      if (e instanceof Deshacer) return e.resultado as T;
      throw e;
    }
    throw new Error('La prueba debe terminar con rollback.');
  }
  const so2 = async (s: AnalisisDatosService) =>
    (await s.resumen()).umbrales.find((u) => u.gas === 'SO2')!;

  it('con tolerancia 0 toda lectura negativa es deriva, y el umbral la expone en 0', async () => {
    await escenario(async (s, _tx, _p, usuarioId) => {
      await s.importar(csv, 'deriva.csv', usuarioId, false, eleccion);
      expect((await so2(s)).toleranciaDeriva).toBe(0);
      const [d] = await s.derivaCero({});
      expect(d).toMatchObject({
        gas: 'SO2',
        tolerancia: 0,
        lecturas: 5,
        negativas: 3,
        conDeriva: 3,
      });
      expect(d.minimo).toEqual({ valor: -1.2, hora: '2026-10-28T06:02:00' });
    });
  });

  it('subir la tolerancia deja fuera las negativas pequeñas y el cambio queda auditado con su autor', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      await s.importar(csv, 'deriva.csv', usuarioId, false, eleccion);
      const guardado = await s.guardarUmbral(
        'SO2',
        { ...editables(await so2(s)), toleranciaDeriva: 0.5 },
        usuarioId,
        '203.0.113.12',
      );
      expect(guardado.toleranciaDeriva).toBe(0.5);
      const [d] = await s.derivaCero({});
      expect(d).toMatchObject({ tolerancia: 0.5, negativas: 3, conDeriva: 1 });

      const auditoria =
        await tx.execute(sql`SELECT usuario_id, ip_origen, datos_antes, datos_despues FROM auditoria_acciones
        WHERE accion = 'gas_umbral.actualizar' AND datos_despues->>'programaId' = ${programaId}`);
      expect(auditoria).toHaveLength(1);
      expect(auditoria[0]).toMatchObject({
        usuario_id: usuarioId,
        ip_origen: '203.0.113.12',
      });
      expect(
        (auditoria[0].datos_antes as { toleranciaDeriva: number })
          .toleranciaDeriva,
      ).toBe(0);
      expect(
        (auditoria[0].datos_despues as { toleranciaDeriva: number })
          .toleranciaDeriva,
      ).toBe(0.5);

      const [cambio] = await s.historialConfiguracion();
      expect(cambio).toMatchObject({ gas: 'SO2', usuario: 'Técnico HU12' });
      expect(cambio.cambios).toEqual([
        { campo: 'toleranciaDeriva', antes: 0, despues: 0.5 },
      ]);
    });
  });

  it('sin enviar la tolerancia se conserva la guardada y guardar sin cambios no audita', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      await s.importar(csv, 'deriva.csv', usuarioId, false, eleccion);
      await s.guardarUmbral(
        'SO2',
        { ...editables(await so2(s)), toleranciaDeriva: 1 },
        usuarioId,
      );
      // El editor de límites de la vista anterior no manda la tolerancia.
      const sinTolerancia = await s.guardarUmbral(
        'SO2',
        editables(await so2(s)),
        usuarioId,
      );
      expect(sinTolerancia.toleranciaDeriva).toBe(1);
      const [{ n }] =
        await tx.execute(sql`SELECT COUNT(*)::int AS n FROM auditoria_acciones
        WHERE accion = 'gas_umbral.actualizar' AND datos_despues->>'programaId' = ${programaId}`);
      expect(n).toBe(1);
    });
  });

  it('cambiar un límite y la tolerancia a la vez deja los dos campos en el mismo registro del historial', async () => {
    await escenario(async (s, _tx, _p, usuarioId) => {
      await s.importar(csv, 'deriva.csv', usuarioId, false, eleccion);
      const u = await so2(s);
      await s.guardarUmbral(
        'SO2',
        {
          ...editables(u),
          umbralCambio: u.umbralCambio + 1,
          toleranciaDeriva: 0.2,
        },
        usuarioId,
      );
      const [cambio] = await s.historialConfiguracion();
      expect(cambio.cambios.map((c) => c.campo).sort()).toEqual([
        'toleranciaDeriva',
        'umbralCambio',
      ]);
      expect(await s.historialUmbral('SO2')).toHaveLength(1);
    });
  });

  it('el historial y la deriva solo muestran lo del espacio de la petición', async () => {
    await escenario(async (s, tx, _p, usuarioId) => {
      await s.importar(csv, 'deriva.csv', usuarioId, false, eleccion);
      await s.guardarUmbral(
        'SO2',
        { ...editables(await so2(s)), toleranciaDeriva: 0.5 },
        usuarioId,
      );
      const [otro] = (await tx
        .insert(schema.programas)
        .values({
          codigo: `QA-HU12B-${randomUUID().slice(0, 8)}`,
          nombre: 'HU12 otro espacio',
          esDemo: true,
        })
        .returning()) as Programa[];
      await programaContextoStorage.run(
        {
          id: otro.id,
          codigo: otro.codigo,
          esDemo: true,
          plantillaCodigo: null,
        },
        async () => {
          expect(await s.historialConfiguracion()).toEqual([]);
          expect(await s.derivaCero({})).toEqual([]);
        },
      );
    });
  });
});

describe('HU-12 · validación de la tolerancia de deriva', () => {
  const errores = async (cuerpo: object) =>
    (
      await validate(
        plainToInstance(GuardarUmbralGasDto, { umbralCambio: 1, ...cuerpo }),
      )
    ).map((e) => e.property);
  it('acepta 0, decimales positivos y la ausencia del campo', async () => {
    expect(await errores({ toleranciaDeriva: 0 })).toEqual([]);
    expect(await errores({ toleranciaDeriva: 0.25 })).toEqual([]);
    expect(await errores({})).toEqual([]);
  });
  it('rechaza una tolerancia negativa o que no es número', async () => {
    expect(await errores({ toleranciaDeriva: -0.1 })).toEqual([
      'toleranciaDeriva',
    ]);
    expect(await errores({ toleranciaDeriva: 'mucho' })).toEqual([
      'toleranciaDeriva',
    ]);
  });
});
