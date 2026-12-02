import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const conBase = local ? describe : describe.skip;

function csv(fecha: string, minutos: number, corte = false) {
  const inicio = Date.parse(`${fecha}T06:00:00Z`);
  return Array.from({ length: minutos + 1 }, (_, m) => m)
    .filter((m) => !corte || m <= 120 || m >= 300)
    .map((m) => {
      const t = new Date(inicio + m * 60000).toISOString();
      return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} ${t.slice(11, 19)},0.6`;
    });
}

conBase('SS-19: importación CSV y consultas reales de Panel y Jornadas', () => {
  jest.setTimeout(60000);
  class Revertir extends Error {}
  async function comprobar(
    filas: string[],
    prueba: (s: AnalisisDatosService) => Promise<void>,
  ) {
    const cx = postgres(url!, { max: 1, onnotice: () => {} });
    const db = drizzle(cx);
    const revertir = new Revertir();
    try {
      await db.transaction(async (tx) => {
        const [p] = await tx.execute(sql`
          INSERT INTO programas (nombre, codigo, norma_gases)
          VALUES ('Prueba SS-19', ${`SS19-${randomUUID().slice(0, 8)}`}, 'SSOst0026 6.1.5.A') RETURNING id
        `);
        const programaId = p.id as string;
        const svc: AnalisisDatosService = Object.assign(
          Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
          { db: tx, programaId: () => Promise.resolve(programaId) },
        );
        await programaContextoStorage.run(
          {
            id: programaId,
            codigo: 'SS19',
            esDemo: false,
            plantillaCodigo: null,
          },
          () =>
            svc.importarLote(
              [
                {
                  nombreArchivo: 'SS19.csv',
                  buffer: Buffer.from(['Time,PID (ppm)', ...filas].join('\n')),
                },
              ],
              null,
              false,
              [{ clave: 'archivo:0', numeroSerie: 'SS19', registrar: true }],
            ),
        );
        await prueba(svc);
        throw revertir;
      });
    } catch (error) {
      if (error !== revertir) throw error;
    } finally {
      await cx.end();
    }
  }

  it.each([
    ['2 h', csv('2026-11-25', 120)],
    ['8 h con corte', csv('2026-11-25', 480, true)],
  ] as const)(
    'DEF-45: %s aparece con motivo en Panel y Jornadas y veredicto incompleto',
    async (_, filas) => {
      await comprobar([...filas], async (svc) => {
        const serie = await svc.serie({ equipo: 'SS19', gas: 'PID' });
        const dias = await svc.seguridad({ equipo: 'SS19' });
        const resumen = await svc.jornadas({ equipo: 'SS19' });
        expect(serie.calidad.motivos.join(' ')).toMatch(
          /Cobertura insuficiente para el TWA.*360 min medidos/,
        );
        expect(
          dias[0].calidadPorGas.find((c) => c.gas === 'PID')?.calidad.motivos,
        ).toEqual(serie.calidad.motivos);
        expect(resumen.jornadas[0].estado).toBe('incompleta');
      });
    },
  );
  it('DEF-46: el Panel conserva el aviso del día de 40 min junto a otro completo', async () => {
    await comprobar(
      [...csv('2026-11-25', 480), ...csv('2026-11-26', 40)],
      async (svc) => {
        const serie = await svc.serie({ equipo: 'SS19', gas: 'PID' });
        expect(serie.jornadas).toHaveLength(2);
        expect(serie.calidad.motivos.join(' ')).toMatch(
          /2026-11-26: Indicadores no disponibles: hay 40 min.*60 min medidos/,
        );
        const solo = await svc.serie({
          equipo: 'SS19',
          gas: 'PID',
          desde: '2026-11-25',
          hasta: '2026-11-25',
        });
        expect(solo.calidad.motivos).toEqual([]);
        const dias = await svc.seguridad({ equipo: 'SS19' });
        expect(
          dias.find((d) => d.fecha === '2026-11-26')?.calidadPorGas[0].calidad
            .indicadoresDisponibles,
        ).toBe(false);
      },
    );
  });
});
