/**
 * QA · SS-254 · SS-19 (SS HU-15) · Ronda 1 · develop eb49e132 (HU-15 llega en 0caa0ac7 y af03f387).
 * Ronda 2 · develop 18af9dfe (arreglo 3df65e04): los `it.failing` de DEF-45 y DEF-46 pasan a `it`;
 * las «referencias del estado actual» se reemplazan por el comportamiento corregido y se agregan bordes.
 * Criterios de cobertura y cadencia insuficientes (`calidad-medicion.ts`), su detección sobre los
 * registros de cada jornada (`ExposicionGasesService`) y el motivo que llega al Panel (`calcular`).
 * Sin base: los casos con SQL real (Jornadas, `calidadPorGas`) van en scripts_ss19/qa-ss19-api.cjs.
 *
 * `it.failing` en verde = el defecto sigue (marco §6). Al corregirse, pasan a rojo y se quita `.failing`.
 */
import {
  cadenciaHabitual,
  evaluarCalidad,
  politicaCalidad,
  revisarCadencia,
  TWA_COBERTURA_MIN,
} from './calidad-medicion';
import { ExposicionGasesService } from './exposicion/exposicion.service';
import { mapJornadaExposicion } from './exposicion/analisis-datos-jornada-twa';

const POLITICA = { intervaloMin: 60, cadenciaMaxMin: 5 };
const calculo = new ExposicionGasesService();
const UMBRAL = {
  gas: 'CO',
  limiteInferior: null,
  limiteSuperior: 35,
  twa: 25,
  stel: 50,
} as never;

/** Lecturas cada `paso` min desde 06:00 del día, en los minutos indicados por `tramos` [desde, hasta]. */
function lecturas(
  fecha: string,
  tramos: Array<[number, number]>,
  paso = 1,
  valor = 1,
) {
  const inicio = Date.parse(`${fecha}T06:00:00Z`);
  const out: Array<{ t: string; s: number; v: number }> = [];
  for (const [a, b] of tramos)
    for (let m = a; m <= b + 1e-9; m += paso) {
      const ms = inicio + m * 60000;
      out.push({
        t: new Date(ms).toISOString().slice(0, 19),
        s: ms / 1000,
        v: valor,
      });
    }
  return out;
}
const jornadas = (l: ReturnType<typeof lecturas>) =>
  calculo
    .jornadasMedidas(calculo.pasos(l))
    .map((f) => mapJornadaExposicion(f, 25));
const deCobertura = (m: string[]) =>
  m.filter((x) => /cobertura|medid|lecturas|interrup|corte/i.test(x));

describe('QA SS-19 · HU-15 · cobertura y cadencia insuficientes', () => {
  describe('CP-357 · política: valores por defecto y variables de entorno', () => {
    it('por defecto: 60 min de disponibilidad y 5 min de cadencia máxima', () => {
      expect(politicaCalidad({})).toEqual({
        intervaloMin: 60,
        cadenciaMaxMin: 5,
      });
    });

    it('acepta valores válidos, incluido el tope de 1440', () => {
      expect(
        politicaCalidad({
          GAS_INTERVALO_INDICADOR_MIN: '30',
          GAS_CADENCIA_MAX_MIN: '1440',
        }),
      ).toEqual({ intervaloMin: 30, cadenciaMaxMin: 1440 });
    });

    it.each(['0', '-1', '1441', 'abc', '', 'Infinity', 'NaN'])(
      'valor inválido %p vuelve al valor por defecto',
      (v) => {
        expect(
          politicaCalidad({
            GAS_INTERVALO_INDICADOR_MIN: v,
            GAS_CADENCIA_MAX_MIN: v,
          }),
        ).toEqual({ intervaloMin: 60, cadenciaMaxMin: 5 });
      },
    );
  });

  describe('CP-358 · bordes de disponibilidad, cobertura relativa y cadencia', () => {
    it.each([
      [60, 60, true],
      [60, 59.9, false],
      [59.9, 59.9, false],
      [61, 60, true],
    ])('periodo %p, medido %p → indicadores disponibles %p', (p, m, ok) => {
      expect(evaluarCalidad(p, m, 1, POLITICA).indicadoresDisponibles).toBe(ok);
    });

    it.each([
      [200, 100, 0],
      [200, 99.9, 1],
      [480, 240, 0],
      [480, 239.9, 1],
    ])(
      'periodo %p, medido %p → %p aviso(s) de cobertura relativa',
      (p, m, n) => {
        const c = evaluarCalidad(p, m, 1, POLITICA);
        expect(
          c.motivos.filter((x) => x.startsWith('Cobertura insuficiente')),
        ).toHaveLength(n);
      },
    );

    it.each([
      [5, true],
      [5.01, false],
      [4.99, true],
    ])('cadencia %p min → adecuada %p', (cad, ok) => {
      const c = evaluarCalidad(480, 480, cad, POLITICA);
      expect(c.cadenciaAdecuada).toBe(ok);
      expect(c.motivos.some((x) => x.startsWith('Cadencia insuficiente'))).toBe(
        !ok,
      );
    });

    it('cada motivo dice las cantidades: minutos medidos, periodo y mínimo, o la cadencia y el máximo', () => {
      const [m1] = evaluarCalidad(90, 45, 1, POLITICA).motivos;
      expect(m1).toBe(
        'Indicadores no disponibles: hay 45 min medidos en un periodo de 90 min; se requieren al menos 60 min medidos.',
      );
      const [m2] = evaluarCalidad(480, 130, 1, POLITICA).motivos;
      expect(m2).toContain(
        'se midieron 130 de 480 min del periodo, menos del 50 %',
      );
      const [m3] = evaluarCalidad(480, 480, 7.5, POLITICA).motivos;
      expect(m3).toContain(
        'una lectura cada 7.5 min; el máximo aceptable configurado es 5 min',
      );
    });

    it('la política configurada cambia el mínimo y el máximo que dice el motivo', () => {
      const c = evaluarCalidad(480, 100, 12, {
        intervaloMin: 120,
        cadenciaMaxMin: 10,
      });
      expect(c.motivos.join(' ')).toMatch(/al menos 120 min medidos/);
      expect(c.motivos.join(' ')).toMatch(
        /máximo aceptable configurado es 10 min/,
      );
    });
  });

  describe('CP-359 · cadencia desconocida o inválida', () => {
    it.each<[number | null]>([[null], [0], [-2], [NaN], [Infinity]])(
      'cadencia %p → no adecuada y «No hay suficientes lecturas…», sin NaN en el texto',
      (cad) => {
        const c = evaluarCalidad(480, 480, cad, POLITICA);
        expect(c.cadenciaAdecuada).toBe(false);
        expect(c.motivos).toContain(
          'No hay suficientes lecturas para determinar la cadencia.',
        );
        expect(c.motivos.join(' ')).not.toMatch(/NaN|Infinity|undefined/);
      },
    );

    it('una sola lectura en el día: sin cadencia y sin indicadores', () => {
      const [d] = jornadas(lecturas('2026-11-03', [[0, 0]]));
      expect(d.calidad.cadenciaMin).toBeNull();
      expect(d.calidad.indicadoresDisponibles).toBe(false);
      expect(d.calidad.motivos).toContain(
        'No hay suficientes lecturas para determinar la cadencia.',
      );
    });
  });

  describe('CP-360 · datos completos (turno de 8 h, una lectura por minuto)', () => {
    it('sin motivos, TWA calculado y confiable', () => {
      const [d] = jornadas(lecturas('2026-11-03', [[0, 480]]));
      expect(d.jornadaMin).toBe(480);
      expect(d.coberturaMin).toBe(480);
      expect(d.calidad.cadenciaMin).toBe(1);
      expect(d.calidad.motivos).toEqual([]);
      expect(d.twa).not.toBeNull();
      expect(d.confiable).toBe(true);
    });
  });

  describe('CP-361 · datos incompletos (registro corto)', () => {
    it('55 min: indicadores no disponibles, sin TWA y el motivo dice 55 de 60', () => {
      const [d] = jornadas(lecturas('2026-11-03', [[0, 55]]));
      expect(d.calidad.indicadoresDisponibles).toBe(false);
      expect(d.twa).toBeNull();
      expect(d.calidad.motivos[0]).toMatch(
        /hay 55 min medidos.*al menos 60 min/,
      );
    });

    // DEF-45: el periodo va de la primera a la última lectura. Un registro de 2 h (o 70 min) de un
    // turno queda «100 % cubierto»: no hay ningún motivo de cobertura aunque el TWA no sea confiable
    // por no llegar a las 6 h medidas que exige el propio criterio (TWA_COBERTURA_MIN).
    it.each([
      [70, 'registro de 70 min'],
      [120, 'registro de 2 h'],
      [300, 'registro de 5 h'],
    ])(
      '%p min (%s): el motivo avisa que la cobertura no alcanza para el TWA',
      (min) => {
        const [d] = jornadas(lecturas('2026-11-03', [[0, min]]));
        expect(d.coberturaMin).toBeLessThan(TWA_COBERTURA_MIN);
        expect(d.confiable).toBe(false);
        expect(deCobertura(d.calidad.motivos).length).toBeGreaterThan(0);
      },
    );

    it('R2 · DEF-45: 2 h medidas → un solo motivo con los minutos medidos y los 360 requeridos', () => {
      const [d] = jornadas(lecturas('2026-11-03', [[0, 120]]));
      expect(d.calidad.motivos).toEqual([
        'Cobertura insuficiente para el TWA: se midieron 120 min; se requieren al menos 360 min medidos.',
      ]);
      expect(d.confiable).toBe(false);
      expect(d.motivo).toBe(d.calidad.motivos.join(' '));
    });
  });

  describe('CP-362 · interrupciones (cortes del registro)', () => {
    it('el corte no se rellena: 8 h con 6 h sin datos → cobertura < 50 % y aviso con minutos', () => {
      const [d] = jornadas(
        lecturas('2026-11-03', [
          [0, 60],
          [420, 480],
        ]),
      );
      expect(d.jornadaMin).toBe(480);
      // 61 + 61 lecturas: 120 min entre ellas + 5 min de tope que aporta la última antes del corte.
      expect(d.coberturaMin).toBeCloseTo(125, 5);
      expect(d.calidad.motivos.join(' ')).toMatch(/se midieron 125 de 480 min/);
    });

    it('corte que deja menos de 60 min medidos → indicadores no disponibles', () => {
      const [d] = jornadas(
        lecturas('2026-11-03', [
          [0, 20],
          [100, 120],
        ]),
      );
      expect(d.coberturaMin).toBeLessThan(60);
      expect(d.calidad.indicadoresDisponibles).toBe(false);
    });

    it('el tope de 5 min por lectura: un hueco de 3 h aporta 5 min, no 180', () => {
      const [d] = jornadas(
        lecturas('2026-11-03', [
          [0, 180],
          [360, 480],
        ]),
      );
      expect(d.coberturaMin).toBeCloseTo(180 + 5 + 120, 5);
    });

    // DEF-45: 8 h con un corte de 3 h (300 min medidos, 62,5 %): el TWA no es confiable, pero
    // ningún motivo explica el corte ni la cobertura que falta.
    it(
      '8 h con un corte de 3 h: el motivo explica la interrupción o la cobertura que falta',
      () => {
        const [d] = jornadas(
          lecturas('2026-11-03', [
            [0, 180],
            [360, 480],
          ]),
        );
        expect(d.confiable).toBe(false);
        expect(deCobertura(d.calidad.motivos).length).toBeGreaterThan(0);
        expect(d.calidad.motivos.join(' ')).toMatch(
          /se midieron 305 min; se requieren al menos 360 min medidos/,
        );
      },
    );
  });

  describe('CP-363 · cadencia lenta y ráfagas', () => {
    it('lectura cada 10 min: cadencia 10 y motivo con el máximo', () => {
      const [d] = jornadas(lecturas('2026-11-03', [[0, 480]], 10));
      expect(d.calidad.cadenciaMin).toBe(10);
      expect(d.calidad.cadenciaAdecuada).toBe(false);
      expect(d.confiable).toBe(false);
      expect(d.calidad.motivos.join(' ')).toMatch(
        /una lectura cada 10 min; el máximo aceptable configurado es 5 min/,
      );
    });

    it('ráfagas de segundos no ocultan la cadencia habitual de 10 min', () => {
      expect(cadenciaHabitual([10, 10, 10, 0.1, 0.1, 0.1, 0.1, 10])).toBe(10);
      expect(cadenciaHabitual([0.2, 0.2, 0.2])).toBeCloseTo(0.2);
      expect(cadenciaHabitual([])).toBeNull();
    });

    it('importación: cadencia de 10 min pide confirmación; la de 5 min no', () => {
      const filas = (paso: number) =>
        Array.from({ length: 13 }, (_, i) => ({
          equipo: 'QA-SS19',
          gas: 'CO',
          fechaLocal: `2026-11-03 ${String(6 + Math.floor((i * paso) / 60)).padStart(2, '0')}:${String((i * paso) % 60).padStart(2, '0')}:00`,
          esPrueba: false,
        }));
      const lenta = revisarCadencia(
        [{ nombreArchivo: 'lenta.csv', filas: filas(10) }],
        POLITICA,
      );
      expect(lenta.requiereConfirmacion).toBe(true);
      expect(lenta.advertencias[0]).toMatchObject({
        archivo: 'lenta.csv',
        gas: 'CO',
        cadenciaMin: 10,
        cadenciaMaxMin: 5,
      });
      expect(
        revisarCadencia(
          [{ nombreArchivo: 'ok.csv', filas: filas(5) }],
          POLITICA,
        ).requiereConfirmacion,
      ).toBe(false);
    });
  });

  describe('CP-364 · varias jornadas: una completa no oculta la incompleta', () => {
    const rango = () => [
      ...lecturas('2026-11-03', [[0, 480]]),
      ...lecturas('2026-11-04', [[0, 40]]),
    ];

    it('Jornadas: cada día conserva su calidad', () => {
      const [d1, d2] = jornadas(rango());
      expect(d1.calidad.motivos).toEqual([]);
      expect(d2.calidad.indicadoresDisponibles).toBe(false);
      expect(d2.calidad.motivos[0]).toMatch(/hay 40 min medidos/);
    });

    // DEF-46: el Panel (serie) solo trae la calidad de la jornada de referencia (la de mayor % del
    // límite). Con el 03/11 completo y el 04/11 de 40 min, la serie no lleva ningún motivo.
    it(
      'Panel (calcular): el motivo del día incompleto llega a la serie',
      () => {
        const r = calculo.calcular(rango(), { gas: 'CO', umbral: UMBRAL });
        expect(r.jornadas).toHaveLength(2);
        expect(r.calidad.motivos.join(' ')).toMatch(/40 min medidos/);
        expect(r.calidad.motivos).toEqual([
          expect.stringMatching(/^2026-11-04: Indicadores no disponibles: hay 40 min medidos/),
        ]);
      },
    );

    it('R2 · DEF-46: los escalares siguen siendo de la jornada de referencia (día completo)', () => {
      const r = calculo.calcular(rango(), { gas: 'CO', umbral: UMBRAL });
      expect(r.calidad.indicadoresDisponibles).toBe(true);
      expect(r.jornadas[0].calidad.motivos).toEqual([]);
      expect(r.jornadas[1].calidad.indicadoresDisponibles).toBe(false);
    });

    it('R2 · DEF-46: con un solo día los motivos no llevan fecha (sin cambio de formato)', () => {
      const r = calculo.calcular(lecturas('2026-11-03', [[0, 120]]), { gas: 'CO', umbral: UMBRAL });
      expect(r.jornadas).toHaveLength(1);
      expect(r.calidad.motivos).toEqual([
        'Cobertura insuficiente para el TWA: se midieron 120 min; se requieren al menos 360 min medidos.',
      ]);
    });

    it('R2 · DEF-46: dos días completos → sin avisos', () => {
      const r = calculo.calcular(
        [...lecturas('2026-11-03', [[0, 480]]), ...lecturas('2026-11-04', [[0, 480]])],
        { gas: 'CO', umbral: UMBRAL },
      );
      expect(r.calidad.motivos).toEqual([]);
    });
  });

  describe('R2 · bordes del arreglo de DEF-45 (evaluarCalidad)', () => {
    const P = { intervaloMin: 60, cadenciaMaxMin: 5 };
    const motivosDe = (periodo: number, medido: number, aplica = true, cadencia: number | null = 1) =>
      evaluarCalidad(periodo, medido, cadencia, P, aplica).motivos;

    it('359 min medidos de 359 → aviso TWA; 360 de 360 → sin aviso (borde exacto)', () => {
      expect(TWA_COBERTURA_MIN).toBe(360);
      expect(motivosDe(359, 359)).toEqual([
        'Cobertura insuficiente para el TWA: se midieron 359 min; se requieren al menos 360 min medidos.',
      ]);
      expect(motivosDe(360, 360)).toEqual([]);
    });

    it('60 min exactos: indicadores disponibles y aviso TWA', () => {
      const c = evaluarCalidad(60, 60, 1, P, true);
      expect(c.indicadoresDisponibles).toBe(true);
      expect(c.motivos).toEqual([
        'Cobertura insuficiente para el TWA: se midieron 60 min; se requieren al menos 360 min medidos.',
      ]);
    });

    it('55 min: solo «Indicadores no disponibles», sin un segundo aviso TWA (sin duplicado)', () => {
      const m = motivosDe(55, 55);
      expect(m).toHaveLength(1);
      expect(m[0]).toMatch(/^Indicadores no disponibles: hay 55 min medidos/);
    });

    it('cobertura < 50 % y < 360 min → un único motivo con las dos cifras', () => {
      const m = motivosDe(480, 125);
      expect(m).toHaveLength(1);
      expect(m[0]).toMatch(/se midieron 125 de 480 min del periodo, menos del 50 %/);
      expect(m[0]).toMatch(/Para confiar en el TWA se requieren al menos 360 min medidos\./);
    });

    it('O₂ y LEL (no aplica exposición): 2 h sin aviso TWA; < 50 % sin la frase del TWA', () => {
      expect(motivosDe(120, 120, false)).toEqual([]);
      const m = motivosDe(480, 125, false);
      expect(m).toHaveLength(1);
      expect(m[0]).not.toMatch(/TWA/);
    });

    it('cadencia lenta se sigue avisando junto con la cobertura TWA', () => {
      const m = motivosDe(120, 120, true, 10);
      expect(m.some((x) => /Cobertura insuficiente para el TWA/.test(x))).toBe(true);
      expect(m.some((x) => /una lectura cada 10 min/.test(x))).toBe(true);
    });

    it('O₂ en el cálculo de jornada (mapJornadaExposicion, aplicaExposicion=false): 2 h sin motivos', () => {
      const [f] = calculo.jornadasMedidas(calculo.pasos(lecturas('2026-11-03', [[0, 120]])));
      expect(mapJornadaExposicion(f, null, false).calidad.motivos).toEqual([]);
    });
  });

  describe('CP-370 · las pruebas del dev cubren completos, incompletos e interrupciones', () => {
    it('las tres suites del dev existen y nombran los tres escenarios', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('node:fs') as typeof import('node:fs');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const path = require('node:path') as typeof import('node:path');
      const leer = (f: string) =>
        fs.readFileSync(path.join(__dirname, f), 'utf8');
      const jornada = leer('analisis-datos-calidad-jornada.spec.ts');
      expect(jornada).toMatch(/datos completos/);
      expect(jornada).toMatch(/jornada incompleta/);
      expect(jornada).toMatch(/interrupciones/);
      expect(leer('calidad-medicion.spec.ts')).toMatch(/cadencia/i);
    });
  });
});
