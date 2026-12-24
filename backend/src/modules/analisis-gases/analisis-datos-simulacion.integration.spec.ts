import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';
import {
  FUENTE_SIMULACION,
  leerEscenario,
} from './exposicion/analisis-datos-simulacion';
import {
  camposSimulacion,
  escenarioDelFormulario,
  filasComparacion,
  ROTULO_SIMULACION,
  valoresVigentes,
} from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/simulacion';
import {
  libroHoras,
  type FiltrosExport,
} from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/exportar-horas';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
type Programa = { id: string; codigo: string };
type Fila = { id: string };
class Deshacer extends Error {
  constructor(readonly resultado: unknown) {
    super('Rollback HU-18');
  }
}

/**
 * Una jornada de SO₂ de 06:00 a 15:59, lectura por minuto: 1 ppm todo el día
 * y 3 ppm de 06:30 a 06:44. Con lo vigente (alarma baja 2, evacuación 5,
 * STEL 5, TWA 2) solo la hora de las 06 pasa del punto de ajuste.
 */
function csvJornada(): Buffer {
  const filas = ['Time,SO2 (ppm)'];
  for (let m = 0; m < 600; m++) {
    const h = 6 + Math.floor(m / 60);
    const min = m % 60;
    const v = m >= 30 && m < 45 ? 3 : 1;
    filas.push(
      `28/10/2026 ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00,${v}`,
    );
  }
  return Buffer.from(filas.join('\r\n') + '\r\n', 'utf8');
}
const eleccion = [
  { clave: 'archivo:0', numeroSerie: 'CW-SIM-QA', registrar: true },
];

describeSql(
  'SIG-812 · cálculo del escenario sin alterar los datos (PostgreSQL, rollback)',
  () => {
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

    async function conSerie<T>(
      fn: (s: AnalisisDatosService, tx: Tx, equipo: string) => Promise<T>,
    ): Promise<T> {
      try {
        await db.transaction(async (tx) => {
          const [p] = (await tx
            .insert(schema.programas)
            .values({
              codigo: `QA-HU18-${randomUUID().slice(0, 8)}`,
              nombre: 'HU18 rollback',
              esDemo: true,
            })
            .returning()) as Programa[];
          const [rol] =
            (await tx.execute(sql`INSERT INTO roles (nombre, etiqueta)
          VALUES (${`qa_hu18_${randomUUID().slice(0, 8)}`}, 'QA HU18') RETURNING id`)) as Fila[];
          const [usuario] =
            (await tx.execute(sql`INSERT INTO usuarios (rol_id,nombres,apellidos,email,password_hash,programa_id)
          VALUES (${rol.id}, 'Higienista', 'HU18', ${`qa-hu18-${randomUUID()}@sigma.test`}, 'inutilizable-qa', ${p.id}) RETURNING id`)) as Fila[];
          await programaContextoStorage.run(
            { id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null },
            async () => {
              const s = new AnalisisDatosService(tx);
              await s.importar(
                csvJornada(),
                'sim.csv',
                String(usuario.id),
                false,
                eleccion,
              );
              // Los vigentes del estándar para SO₂ (SSOst0026).
              await s.guardarUmbral(
                'SO2',
                {
                  limiteInferior: null,
                  limiteSuperior: 2,
                  evacuacion: 5,
                  holgura: null,
                  stel: 5,
                  twa: 2,
                  umbralCambio: 0.5,
                },
                String(usuario.id),
              );
              const { series } = await s.resumen();
              const so2 = series.find((x) => x.gas === 'SO2');
              if (!so2) throw new Error('La importación no dejó la serie SO2.');
              throw new Deshacer(await fn(s, tx, so2.equipo));
            },
          );
        });
      } catch (e) {
        if (e instanceof Deshacer) return e.resultado as T;
        throw e;
      }
      throw new Error('La prueba debe terminar con rollback.');
    }

    /** Lo que una simulación no puede tocar: límites, lecturas y auditoría. */
    async function huella(tx: Tx) {
      const [r] = await tx.execute<{
        umbrales: string;
        lecturas: number;
        auditoria: number;
      }>(sql`
        SELECT
          (SELECT md5(string_agg(u::text, '|' ORDER BY u.gas)) FROM gas_umbrales u) AS umbrales,
          (SELECT COUNT(*)::int FROM gas_lecturas) AS lecturas,
          (SELECT COUNT(*)::int FROM auditoria_acciones) AS auditoria
      `);
      return r;
    }

    it('sin escenario la serie es la vigente y no lleva marca de simulación', async () => {
      await conSerie(async (s, _tx, equipo) => {
        const serie = await s.serie({ equipo, gas: 'SO2' });
        expect(serie.simulacion).toBeNull();
        expect(serie.umbral.fuenteNorma).not.toBe(FUENTE_SIMULACION);
        expect(serie.horas.filter((h) => h.fueraLimite)).toHaveLength(1);
      });
    });

    it('con un límite simulado recalcula estados e indicadores sin escribir nada', async () => {
      await conSerie(async (s, tx, equipo) => {
        const antes = await huella(tx);
        const vigente = await s.serie({ equipo, gas: 'SO2' });
        const sim = await s.serie({
          equipo,
          gas: 'SO2',
          escenario: { limiteSuperior: 0.8, stel: 2, twa: 1 },
        });

        // Estados: las diez horas pasan del punto de ajuste simulado.
        expect(sim.horas.filter((h) => h.fueraLimite)).toHaveLength(10);
        expect(sim.umbral).toMatchObject({
          limiteSuperior: 0.8,
          stel: 2,
          fuenteNorma: FUENTE_SIMULACION,
        });
        // El TWA del día es el mismo número; cambia su límite y el porcentaje.
        const [dv] = vigente.jornadas;
        const [ds] = sim.jornadas;
        expect(ds.twa).toBeCloseTo(dv.twa!, 6);
        expect(ds.limiteTwaBase).toBe(1);
        expect(ds.porcentajeDelLimite!).toBeCloseTo(
          dv.porcentajeDelLimite! * 2,
          6,
        );
        expect(sim.simulacion?.cambios).toEqual([
          { variable: 'limiteSuperior', vigente: 2, simulado: 0.8 },
          { variable: 'stel', vigente: 5, simulado: 2 },
          { variable: 'twa', vigente: 2, simulado: 1 },
        ]);

        // Nada se guardó.
        expect(await huella(tx)).toEqual(antes);
        expect(
          (await s.resumen()).umbrales.find((u) => u.gas === 'SO2'),
        ).toMatchObject({ limiteSuperior: 2, stel: 5, twa: 2 });
      });
    });

    it('con otra jornada reparte la dosis sobre ella y ajusta el límite', async () => {
      await conSerie(async (s, tx, equipo) => {
        const antes = await huella(tx);
        const vigente = await s.serie({ equipo, gas: 'SO2' });
        const sim = await s.serie({
          equipo,
          gas: 'SO2',
          escenario: { jornadaHoras: 12 },
        });
        const [dv] = vigente.jornadas;
        const [ds] = sim.jornadas;
        // La misma dosis: TWA × horas de reparto no cambia.
        expect(ds.horasReparto).toBe(12);
        expect(ds.twa! * 12).toBeCloseTo(dv.twa! * dv.horasReparto, 6);
        // Brief & Scala con 12 h: (8/12)·(12/16) = 0.5.
        expect(ds.factorJornada).toBeCloseTo(0.5, 6);
        expect(ds.limiteTwa).toBe(1);
        expect(sim.umbral.twa).toBe(1);
        expect(sim.twaNorma).toBe(2);
        // Lo medido no cambia: duración real y calidad salen del Excel.
        expect(ds.jornadaMin).toBe(dv.jornadaMin);
        expect(ds.calidad).toEqual(dv.calidad);
        // La curva del TWA acaba en el TWA simulado.
        expect(sim.acumulado.at(-1)![1]).toBeCloseTo(ds.twa!, 6);
        expect(sim.simulacion?.cambios).toEqual([
          {
            variable: 'jornadaHoras',
            vigente: dv.jornadaHoras,
            simulado: 12,
          },
        ]);
        expect(await huella(tx)).toEqual(antes);
      });
    });

    it('al salir del modo (pedir sin escenario) vuelve a lo vigente', async () => {
      await conSerie(async (s, _tx, equipo) => {
        const vigente = await s.serie({ equipo, gas: 'SO2' });
        await s.serie({
          equipo,
          gas: 'SO2',
          escenario: { limiteSuperior: 0.8, jornadaHoras: 12 },
        });
        const despues = await s.serie({ equipo, gas: 'SO2' });
        expect(despues.simulacion).toBeNull();
        expect(despues.umbral).toEqual(vigente.umbral);
        expect(despues.horas).toEqual(vigente.horas);
        expect(despues.jornadas).toEqual(vigente.jornadas);
      });
    });

    it('SIG-813 · el formulario arma el escenario y la comparación muestra el cambio', async () => {
      await conSerie(async (s, _tx, equipo) => {
        const vigente = await s.serie({ equipo, gas: 'SO2' });
        const campos = camposSimulacion(vigente);
        // SO₂ no tiene mínimo; sí STEL, TWA y jornada.
        expect(campos.map((c) => c.variable)).toEqual([
          'limiteSuperior',
          'evacuacion',
          'stel',
          'twa',
          'jornadaHoras',
        ]);
        const iniciales = valoresVigentes(vigente);
        // El TWA del formulario es el de 8 h, no el ajustado al turno.
        expect(iniciales).toMatchObject({
          limiteSuperior: '2',
          evacuacion: '5',
          stel: '5',
          twa: '2',
        });
        // Sin tocar nada el escenario va vacío; coma decimal y vacío = quitar.
        expect(escenarioDelFormulario(iniciales, iniciales, campos)).toEqual({
          escenario: {},
        });
        expect(
          escenarioDelFormulario(
            { ...iniciales, limiteSuperior: '0,8', evacuacion: '' },
            iniciales,
            campos,
          ),
        ).toEqual({ escenario: { limiteSuperior: 0.8, evacuacion: null } });
        expect(
          escenarioDelFormulario(
            { ...iniciales, stel: 'abc' },
            iniciales,
            campos,
          ),
        ).toEqual({ error: 'STEL: escribe un número.' });

        const simulada = await s.serie({
          equipo,
          gas: 'SO2',
          escenario: { limiteSuperior: 0.8 },
        });
        const filas = filasComparacion(vigente, simulada);
        const fila = (n: string) => filas.find((f) => f.indicador === n)!;
        expect(fila('Horas fuera de límite')).toMatchObject({
          vigente: '1',
          simulado: '10',
          cambia: true,
          sentido: 'peor',
        });
        expect(fila('Límite STEL')).toMatchObject({ cambia: false });
        expect(fila('Estado').simulado).toBe('Fuera de límite');
      });
    });

    it('SIG-813 · el Excel de un escenario simulado lo dice en cada hoja y en el nombre', async () => {
      await conSerie(async (s, _tx, equipo) => {
        const simulada = await s.serie({
          equipo,
          gas: 'SO2',
          escenario: { limiteSuperior: 0.8, jornadaHoras: 12 },
        });
        const filtros: FiltrosExport = {
          equipo,
          gas: 'SO2',
          unidad: 'ppm',
          fechas: {
            desde: '2026-10-28T00:00:00',
            hasta: '2026-10-28T23:59:59',
          },
          rango: { desde: '2026-10-28T06:00:00', hasta: '2026-10-28T16:00:00' },
          bloqueMin: 60,
          simulacion: simulada.simulacion,
        };
        const vacio = { filas: [], alarmas: [], truncado: false };
        const libro = libroHoras(vacio, simulada, filtros);
        expect(libro.nombre.startsWith('SIMULADO-')).toBe(true);
        for (const hoja of libro.hojas) {
          const textos = hoja.filas
            .slice(0, hoja.cabecera)
            .map((f) => f.join(' '));
          expect(textos[0]).toContain(ROTULO_SIMULACION);
          expect(textos[1]).toMatch(/^ESCENARIO SIMULADO: .*No se guardó nada/);
          expect(textos).toContain(
            'Escenario Alarma baja / máximo: 2 ppm → 0.8 ppm',
          );
          expect(textos.some((t) => t.startsWith('Escenario Jornada: '))).toBe(
            true,
          );
        }
        // El mismo libro sin simulación no lleva nada de eso.
        const vigente = libroHoras(vacio, simulada, {
          ...filtros,
          simulacion: null,
        });
        expect(vigente.nombre.startsWith('hora-a-hora-')).toBe(true);
        expect(JSON.stringify(vigente.hojas)).not.toContain(ROTULO_SIMULACION);
      });
    });

    it('un escenario incoherente se rechaza antes de calcular', async () => {
      await conSerie(async (s, _tx, equipo) => {
        await expect(
          s.serie({ equipo, gas: 'SO2', escenario: { limiteSuperior: 6 } }),
        ).rejects.toThrow(/menor que la alarma alta/);
        await expect(
          s.serie({ equipo, gas: 'SO2', escenario: { jornadaHoras: 30 } }),
        ).rejects.toBeInstanceOf(BadRequestException);
      });
    });
  },
);

describe('SIG-812 · leerEscenario (parámetro de la query)', () => {
  it('vacío o ausente = sin simulación', () => {
    expect(leerEscenario(undefined)).toBeUndefined();
    expect(leerEscenario('  ')).toBeUndefined();
  });
  it('un objeto JSON pasa tal cual', () => {
    expect(leerEscenario('{"twa":0.5,"jornadaHoras":12}')).toEqual({
      twa: 0.5,
      jornadaHoras: 12,
    });
  });
  it.each(['{twa:1}', '[1]', '3', 'null', 'x'.repeat(501)])(
    'rechaza %p',
    (crudo) => {
      expect(() => leerEscenario(crudo)).toThrow(BadRequestException);
    },
  );
});
