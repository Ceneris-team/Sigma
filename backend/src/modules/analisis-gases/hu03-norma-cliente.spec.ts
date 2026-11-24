import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { GuardarUmbralGasDto } from './dto/guardar-umbral-gas.dto';
import {
  AnalisisDatosUmbrales,
  incoherenciaDeLimites,
  mapUmbral,
} from './umbrales/analisis-datos-umbrales';
import {
  FUENTE_O2,
  NORMAS_GASES,
  REFERENCIA_SSO,
} from './umbrales/normas-gases.catalogo';
import type { GuardarUmbralInput } from './analisis-datos.contrato';
import type { gasUmbrales } from '../../db/schema/monitoreo';

const campos = [
  'limiteInferior',
  'limiteSuperior',
  'evacuacion',
  'holgura',
  'stel',
  'twa',
] as const;
const base: GuardarUmbralInput = {
  limiteInferior: null,
  limiteSuperior: 3,
  evacuacion: 6,
  holgura: null,
  stel: 6,
  twa: 3,
  umbralCambio: 1,
  fuenteNorma: 'Norma interna del cliente QA v1 §4',
};

describe('HU-03 / SIG-274: DEF-HU03-01, límites no negativos', () => {
  it.each(campos)('rechaza %s negativo en el DTO', (campo) => {
    const dto = plainToInstance(GuardarUmbralGasDto, { ...base, [campo]: -1 });
    expect(validateSync(dto).some((e) => e.property === campo)).toBe(true);
  });

  it.each(campos)(
    'también impide guardar %s negativo desde una llamada interna',
    async (campo) => {
      const transaction = jest.fn();
      const servicio = new AnalisisDatosUmbrales({ transaction } as never, () =>
        Promise.resolve('espacio'),
      );
      await expect(
        servicio.guardarUmbral('H2S', { ...base, [campo]: -1 }),
      ).rejects.toThrow('mayores o iguales a cero');
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it('permite límites null y cero; rechaza NaN e infinito', () => {
    expect(
      validateSync(
        plainToInstance(GuardarUmbralGasDto, { ...base, stel: 0, twa: null }),
      ),
    ).toHaveLength(0);
    for (const n of [NaN, Infinity, -Infinity]) {
      expect(incoherenciaDeLimites({ ...base, stel: n })).not.toBeNull();
    }
  });

  it('unidad=null no llega al trim del servicio por HTTP', () => {
    expect(
      validateSync(
        plainToInstance(GuardarUmbralGasDto, { ...base, unidad: null }),
      ).some((e) => e.property === 'unidad'),
    ).toBe(true);
  });

  it('conserva la coherencia entre límite, evacuación y mínimo', () => {
    expect(incoherenciaDeLimites({ ...base, evacuacion: 2 })).toMatch(
      /evacuación/,
    );
    expect(incoherenciaDeLimites({ ...base, limiteInferior: 4 })).toMatch(
      /inferior/,
    );
  });
});

describe('HU-03 / SIG-275: CP-018 y OBS-02', () => {
  it('CP-018 mantiene los valores esperados de sus siete gases en la plantilla opcional', () => {
    const esperado = {
      H2S: [null, 10, 15],
      CL2: [null, 0.5, 1],
      SO2: [null, 2, 5],
      CO2: [null, 5000, 30000],
      O2: [19.5, 23.5, null],
      NH3: [null, 25, 35],
      CO: [null, 25, 50],
    };
    for (const [gas, valores] of Object.entries(esperado)) {
      const u = NORMAS_GASES[REFERENCIA_SSO].valores[gas];
      expect([u.limiteInferior, u.limiteSuperior, u.evacuacion]).toEqual(
        valores,
      );
    }
  });

  it('OBS-02 no atribuye el máximo de O2 a la sección del mínimo ni afirma una fuente no validada', () => {
    expect(FUENTE_O2.length).toBeLessThanOrEqual(120);
    expect(FUENTE_O2).toMatch(/pendiente/);
    expect(NORMAS_GASES[REFERENCIA_SSO].valores.O2.fuenteNorma).toBe(FUENTE_O2);
    const fila = {
      gas: 'O2',
      unidad: '%vol',
      fuenteNorma: REFERENCIA_SSO,
      limiteInferior: '19.5',
      limiteSuperior: '23.5',
    } as typeof gasUmbrales.$inferSelect;
    expect(mapUmbral(fila)).toMatchObject({
      fuenteNorma: FUENTE_O2,
      norma: { fuente: FUENTE_O2 },
    });
  });
});
