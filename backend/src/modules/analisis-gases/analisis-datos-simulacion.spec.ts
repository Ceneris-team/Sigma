import {
  aplicarEscenario,
  cambiosEscenario,
  FUENTE_SIMULACION,
  validarEscenario,
} from './exposicion/analisis-datos-simulacion';
import type { Umbral } from './analisis-datos.contrato';

/** H₂S vigente según el estándar: 10 / 15 ppm, STEL 5, TWA 1. */
function h2s(): Umbral {
  return {
    gas: 'H2S',
    unidad: 'ppm',
    limiteInferior: null,
    limiteSuperior: 10,
    evacuacion: 15,
    holgura: 2,
    stel: 5,
    twa: 1,
    umbralCambio: 1,
    toleranciaDeriva: 0.5,
    fuenteNorma: 'SSOst0026',
    equipo: null,
    norma: null,
  };
}

function o2(): Umbral {
  return {
    ...h2s(),
    gas: 'O2',
    unidad: '%vol',
    limiteInferior: 19.5,
    limiteSuperior: 23.5,
    evacuacion: null,
    stel: null,
    twa: null,
  };
}

describe('SIG-811 · variables modificables y reglas de simulación', () => {
  describe('validarEscenario', () => {
    it('acepta un escenario que cambia límites y jornada de un tóxico', () => {
      expect(
        validarEscenario(
          {
            limiteSuperior: 8,
            evacuacion: 12,
            stel: 4,
            twa: 0.5,
            jornadaHoras: 12,
          },
          h2s(),
          true,
        ),
      ).toBeNull();
    });

    it('acepta el escenario vacío: es lo vigente', () => {
      expect(validarEscenario({}, h2s(), true)).toBeNull();
    });

    it.each([null, 'texto', [1], 5])(
      'rechaza un escenario que no es objeto (%p)',
      (e) => {
        expect(validarEscenario(e, h2s(), true)).toMatch(/objeto/);
      },
    );

    it('rechaza variables que no se simulan: holgura, lecturas, tolerancia', () => {
      expect(validarEscenario({ holgura: 1 }, h2s(), true)).toMatch(
        /no es una variable simulable/,
      );
      expect(validarEscenario({ toleranciaDeriva: 1 }, h2s(), true)).toMatch(
        /no es una variable simulable/,
      );
      expect(validarEscenario({ valor: 3 }, h2s(), true)).toMatch(
        /no es una variable simulable/,
      );
    });

    it('rechaza valores que no son números finitos', () => {
      expect(validarEscenario({ limiteSuperior: '8' }, h2s(), true)).toMatch(
        /número/,
      );
      expect(validarEscenario({ stel: Number.NaN }, h2s(), true)).toMatch(
        /número/,
      );
      expect(validarEscenario({ twa: Infinity }, h2s(), true)).toMatch(
        /número/,
      );
    });

    it('rechaza límites negativos', () => {
      expect(validarEscenario({ stel: -1 }, h2s(), true)).toMatch(/negativo/);
    });

    it('la jornada va de 1 a 24 h', () => {
      expect(validarEscenario({ jornadaHoras: 0.5 }, h2s(), true)).toMatch(
        /entre 1 y 24/,
      );
      expect(validarEscenario({ jornadaHoras: 25 }, h2s(), true)).toMatch(
        /entre 1 y 24/,
      );
      expect(validarEscenario({ jornadaHoras: 24 }, h2s(), true)).toBeNull();
      expect(validarEscenario({ jornadaHoras: null }, h2s(), true)).toBeNull();
    });

    it('STEL, TWA y jornada no aplican a los gases de instantáneo (O₂, LEL)', () => {
      expect(validarEscenario({ stel: 1 }, o2(), false)).toMatch(
        /no aplica a O2/,
      );
      expect(validarEscenario({ twa: 1 }, o2(), false)).toMatch(
        /no aplica a O2/,
      );
      expect(validarEscenario({ jornadaHoras: 12 }, o2(), false)).toMatch(
        /no aplica a O2/,
      );
      expect(validarEscenario({ limiteInferior: 19 }, o2(), false)).toBeNull();
    });

    it('mezclado con lo vigente, el escenario debe ser coherente', () => {
      // Subir la alarma baja por encima de la evacuación vigente (15).
      expect(validarEscenario({ limiteSuperior: 16 }, h2s(), true)).toMatch(
        /menor que la alarma alta/,
      );
      // Bajar el máximo del O₂ por debajo de su mínimo vigente (19.5).
      expect(validarEscenario({ limiteSuperior: 19 }, o2(), false)).toMatch(
        /inferior .* menor que el límite superior/,
      );
      // Quitar la evacuación deja libre la alarma baja.
      expect(
        validarEscenario({ limiteSuperior: 16, evacuacion: null }, h2s(), true),
      ).toBeNull();
    });
  });

  describe('aplicarEscenario', () => {
    it('devuelve una copia con el escenario y no toca el vigente', () => {
      const vigente = h2s();
      const copia = structuredClone(vigente);
      const simulado = aplicarEscenario(vigente, {
        limiteSuperior: 8,
        twa: 0.5,
      });
      expect(vigente).toEqual(copia);
      expect(simulado).not.toBe(vigente);
      expect(simulado).toMatchObject({
        limiteSuperior: 8,
        evacuacion: 15,
        stel: 5,
        twa: 0.5,
        fuenteNorma: FUENTE_SIMULACION,
      });
    });

    it('null quita el límite; ausente conserva el vigente', () => {
      const s = aplicarEscenario(h2s(), { evacuacion: null });
      expect(s.evacuacion).toBeNull();
      expect(s.limiteSuperior).toBe(10);
    });

    it('la holgura se anula solo si se mueve el punto de ajuste', () => {
      expect(aplicarEscenario(h2s(), { stel: 4 }).holgura).toBe(2);
      expect(aplicarEscenario(h2s(), { limiteSuperior: 10 }).holgura).toBe(2);
      expect(aplicarEscenario(h2s(), { limiteSuperior: 8 }).holgura).toBeNull();
    });

    it('lo que no se simula queda igual: unidad, umbral de cambio, deriva, equipo', () => {
      const s = aplicarEscenario(h2s(), { limiteSuperior: 8 });
      expect(s).toMatchObject({
        unidad: 'ppm',
        umbralCambio: 1,
        toleranciaDeriva: 0.5,
        equipo: null,
      });
    });
  });

  describe('cambiosEscenario', () => {
    it('lista solo lo que de verdad cambió, con vigente y simulado', () => {
      expect(
        cambiosEscenario(
          h2s(),
          { limiteSuperior: 8, evacuacion: 15, twa: null, jornadaHoras: 12 },
          9.5,
        ),
      ).toEqual([
        { variable: 'limiteSuperior', vigente: 10, simulado: 8 },
        { variable: 'twa', vigente: 1, simulado: null },
        { variable: 'jornadaHoras', vigente: 9.5, simulado: 12 },
      ]);
    });

    it('la jornada igual a la del Excel o null no es un cambio', () => {
      expect(cambiosEscenario(h2s(), { jornadaHoras: 9.5 }, 9.5)).toEqual([]);
      expect(cambiosEscenario(h2s(), { jornadaHoras: null }, 9.5)).toEqual([]);
    });
  });
});
