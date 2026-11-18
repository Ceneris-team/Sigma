import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IndicadoresDto } from './dto/indicadores.dto';
import {
  calcularIndicadores,
  inicioMesLima,
  leerPrecios,
  mesLima,
  type EventoActividad,
} from './organizaciones-indicadores.logic';

/** Instante en hora de Lima, para escribir los casos como se leen. */
const lima = (iso: string) => new Date(`${iso}-05:00`);

const ev = (
  organizacionId: string,
  desde: string,
  activa: boolean,
  plan = 'estandar',
): EventoActividad => ({ organizacionId, activa, plan, desde: lima(desde) });

const PRECIOS = leerPrecios('{"estandar":1000,"profesional":2500}', 'pen');
const AHORA = lima('2026-11-18T12:00:00');

describe('HU-46 SIG-596: MRR, churn y tenants activos', () => {
  describe('meses en hora de Lima', () => {
    it('el mes empieza a las 00:00 de Lima (05:00 UTC)', () => {
      expect(inicioMesLima(2026, 10).toISOString()).toBe(
        '2026-11-01T05:00:00.000Z',
      );
      expect(inicioMesLima(2026, -1).toISOString()).toBe(
        '2025-12-01T05:00:00.000Z',
      );
    });

    it('las 23:30 del 31 en Lima siguen siendo ese mes aunque en UTC ya sea el siguiente', () => {
      expect(mesLima(lima('2026-10-31T23:30:00'))).toEqual({
        anio: 2026,
        mes: 9,
      });
    });
  });

  describe('precios', () => {
    it('lee el JSON y la moneda; sin variable no hay precios', () => {
      expect(PRECIOS).toEqual({
        moneda: 'PEN',
        precios: { estandar: 1000, profesional: 2500 },
        invalida: false,
      });
      expect(leerPrecios(undefined, undefined)).toEqual({
        moneda: 'PEN',
        precios: null,
        invalida: false,
      });
      expect(leerPrecios('', 'usd').moneda).toBe('USD');
    });

    it.each(['{roto', '[1,2]', '{"estandar":-1}', '{"estandar":"mil"}'])(
      '%s es inválido',
      (config) => {
        expect(leerPrecios(config, undefined)).toMatchObject({
          precios: null,
          invalida: true,
        });
      },
    );
  });

  describe('indicadores', () => {
    it('activos y MRR cuentan solo los activos; un suspendido no paga', () => {
      const r = calcularIndicadores(
        [
          ev('A', '2026-01-10T00:00:00', true),
          ev('B', '2026-02-10T00:00:00', true, 'profesional'),
          ev('C', '2026-03-10T00:00:00', true),
          ev('C', '2026-11-05T00:00:00', false), // suspendida este mes
        ],
        PRECIOS,
        AHORA,
      );
      expect(r.actual.tenantsActivos).toBe(2);
      expect(r.actual.mrr).toBe(3500);
      expect(r.moneda).toBe('PEN');
    });

    it('churn del mes = activos al empezar que ya no lo están al terminar / activos al empezar', () => {
      const r = calcularIndicadores(
        [
          ev('A', '2026-01-01T00:00:00', true),
          ev('B', '2026-01-01T00:00:00', true),
          ev('C', '2026-01-01T00:00:00', true),
          ev('D', '2026-01-01T00:00:00', true),
          ev('A', '2026-10-15T00:00:00', false), // baja en octubre
          ev('E', '2026-10-20T00:00:00', true), // alta en octubre: no cambia la base
          ev('B', '2026-11-03T00:00:00', false), // baja en noviembre
        ],
        PRECIOS,
        AHORA,
      );
      const oct = r.serie.find((p) => p.mes === '2026-10')!;
      expect(oct.churn).toEqual({ tasa: 0.25, bajas: 1, base: 4 });
      expect(oct.altas).toBe(1);
      expect(oct.tenantsActivos).toBe(4);
      expect(r.actual.churnUltimoMesCerrado).toEqual({
        tasa: 0.25,
        bajas: 1,
        base: 4,
      });
      expect(r.actual.churnMesActual).toEqual({
        tasa: 0.25,
        bajas: 1,
        base: 4,
      });
    });

    it('quien se suspende y se reactiva dentro del mismo mes no es una baja', () => {
      const r = calcularIndicadores(
        [
          ev('A', '2026-01-01T00:00:00', true),
          ev('A', '2026-10-05T00:00:00', false),
          ev('A', '2026-10-25T00:00:00', true),
        ],
        PRECIOS,
        AHORA,
      );
      expect(r.serie.find((p) => p.mes === '2026-10')!.churn).toEqual({
        tasa: 0,
        bajas: 0,
        base: 1,
      });
    });

    it('una baja a las 23:30 del 31 de octubre en Lima cuenta en octubre, no en noviembre', () => {
      const r = calcularIndicadores(
        [
          ev('A', '2026-01-01T00:00:00', true),
          ev('A', '2026-10-31T23:30:00', false),
        ],
        PRECIOS,
        AHORA,
      );
      expect(r.serie.find((p) => p.mes === '2026-10')!.churn.bajas).toBe(1);
      expect(r.actual.churnMesActual).toEqual({
        tasa: null,
        bajas: 0,
        base: 0,
      });
    });

    it('la serie trae N meses del más antiguo al actual y el MRR sigue el plan de cada mes', () => {
      const r = calcularIndicadores(
        [
          ev('A', '2026-06-15T00:00:00', true),
          ev('A', '2026-09-10T00:00:00', true, 'profesional'),
        ],
        PRECIOS,
        AHORA,
        6,
      );
      expect(r.serie.map((p) => p.mes)).toEqual([
        '2026-06',
        '2026-07',
        '2026-08',
        '2026-09',
        '2026-10',
        '2026-11',
      ]);
      expect(r.serie.map((p) => p.mrr)).toEqual([
        1000, 1000, 1000, 2500, 2500, 2500,
      ]);
      expect(r.serie.map((p) => p.enCurso)).toEqual([
        false,
        false,
        false,
        false,
        false,
        true,
      ]);
      expect(r.serie[0].altas).toBe(1);
    });

    it('sin precios el MRR es null, no 0; un plan sin precio no suma y se avisa', () => {
      const eventos = [
        ev('A', '2026-01-01T00:00:00', true),
        ev('B', '2026-01-01T00:00:00', true, 'oro'),
      ];
      const sin = calcularIndicadores(
        eventos,
        leerPrecios(undefined, undefined),
        AHORA,
      );
      expect(sin.actual.mrr).toBeNull();
      expect(sin.preciosConfigurados).toBe(false);
      expect(sin.serie.every((p) => p.mrr === null)).toBe(true);

      const parcial = calcularIndicadores(eventos, PRECIOS, AHORA);
      expect(parcial.actual.mrr).toBe(1000);
      expect(parcial.planesSinPrecio).toEqual(['oro']);
    });

    it('sin organizaciones todo es cero y el churn null', () => {
      const r = calcularIndicadores([], PRECIOS, AHORA, 3);
      expect(r.actual).toEqual({
        tenantsActivos: 0,
        mrr: 0,
        churnMesActual: { tasa: null, bajas: 0, base: 0 },
        churnUltimoMesCerrado: { tasa: null, bajas: 0, base: 0 },
      });
      expect(r.serie).toHaveLength(3);
    });
  });

  it('meses va de 1 a 24', async () => {
    for (const meses of ['0', '25', 'x', '2.5']) {
      expect(
        await validate(plainToInstance(IndicadoresDto, { meses })),
      ).not.toHaveLength(0);
    }
    const ok = plainToInstance(IndicadoresDto, { meses: '12' });
    expect(await validate(ok)).toHaveLength(0);
    expect(ok.meses).toBe(12);
  });
});
