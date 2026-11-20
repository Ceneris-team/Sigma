import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Umbral } from '../analisis-datos.contrato';
import {
  ExposicionGasesService,
  MAX_PUNTOS,
  type LecturaExposicion,
} from './exposicion.service';

/**
 * HT-09 T03 · el cálculo de exposición sin base de datos. Cada caso arma las
 * lecturas en memoria y comprueba el número a mano; la equivalencia con el
 * SQL de referencia está en `exposicion.paridad.spec.ts`.
 */

const calculo = new ExposicionGasesService();

const lectura = (t: string, v: number): LecturaExposicion => ({
  t,
  s: Date.parse(`${t}Z`) / 1000,
  v,
});

/** Una lectura cada `cada` min desde `inicio` durante `minutos`, ambos extremos incluidos. */
function tramo(
  inicio: string,
  minutos: number,
  valor: number | ((i: number) => number),
  cada = 5,
): LecturaExposicion[] {
  const t0 = Date.parse(`${inicio}Z`);
  const filas: LecturaExposicion[] = [];
  for (let i = 0, m = 0; m <= minutos; i++, m += cada) {
    const t = new Date(t0 + m * 60_000).toISOString().slice(0, 19);
    filas.push(lectura(t, typeof valor === 'function' ? valor(i) : valor));
  }
  return filas;
}

function umbral(cambios: Partial<Umbral> = {}): Umbral {
  return {
    gas: 'H2S',
    unidad: 'ppm',
    limiteInferior: null,
    limiteSuperior: 10,
    stel: 5,
    twa: 10,
    umbralCambio: 1,
    toleranciaDeriva: 0,
    equipo: null,
    norma: null,
    ...cambios,
  } as Umbral;
}

const exponer = (
  lecturas: LecturaExposicion[],
  gas = 'H2S',
  u: Umbral = umbral({ gas }),
  horasSimuladas: number | null = null,
) => calculo.calcular(lecturas, { gas, umbral: u, horasSimuladas });

describe('HT-09 · ExposicionGasesService no depende de la base', () => {
  it('el servicio no importa drizzle, el esquema ni el token de la base', () => {
    const fuente = readFileSync(
      join(__dirname, 'exposicion.service.ts'),
      'utf8',
    );
    expect(fuente).not.toMatch(/drizzle|db\/schema|db\/tokens|@Inject\(/);
    expect(ExposicionGasesService.length).toBe(0);
  });
});

describe('HT-09 · tiempo vigente de cada lectura', () => {
  it('vale hasta la siguiente, topado en la cadencia de 5 min, y la última del día vale 0', () => {
    const pasos = calculo.pasos([
      lectura('2026-08-24T06:00:00', 4),
      lectura('2026-08-24T06:02:00', 4),
      lectura('2026-08-24T06:30:00', 4),
    ]);
    expect(pasos.map((p) => p.dt)).toEqual([120, 300, 0]);
  });

  it('no cruza la medianoche: la última lectura de un día no se lleva tiempo del siguiente', () => {
    const pasos = calculo.pasos([
      lectura('2026-08-24T23:55:00', 2),
      lectura('2026-08-25T00:00:00', 2),
    ]);
    expect(pasos.map((p) => p.dt)).toEqual([0, 0]);
  });

  it('ordena las lecturas por instante aunque lleguen desordenadas', () => {
    const pasos = calculo.pasos([
      lectura('2026-08-24T06:05:00', 1),
      lectura('2026-08-24T06:00:00', 2),
    ]);
    expect(pasos.map((p) => p.t)).toEqual([
      '2026-08-24T06:00:00',
      '2026-08-24T06:05:00',
    ]);
  });
});

describe('HT-09 · media de 15 min (STEL)', () => {
  it('pondera por tiempo y lleva los negativos a 0', () => {
    const pasos = calculo.pasos([
      lectura('2026-08-24T06:00:00', -1),
      lectura('2026-08-24T06:05:00', 3),
      lectura('2026-08-24T06:10:00', 3),
    ]);
    // (0 × 300 + 3 × 300 + 3 × 0) / 600 s
    expect(pasos[2].media15).toBe(1.5);
    expect(pasos[2].cob15).toBe(10);
  });

  it('una ráfaga de 10 s no pesa más que una lectura de 5 min', () => {
    const rafaga = tramo('2026-08-24T06:00:00', 1, 9, 10 / 60);
    const pasos = calculo.pasos([
      ...rafaga,
      lectura('2026-08-24T06:01:10', 0),
      lectura('2026-08-24T06:06:10', 0),
    ]);
    const ultima = pasos[pasos.length - 1];
    // 70 s a 9 ppm y 300 s a 0 ppm dentro de la ventana.
    expect(ultima.media15).toBeCloseTo((9 * 70) / 370, 10);
  });

  it('la ventana incluye su borde: lo de hace exactamente 15 min cuenta', () => {
    const pasos = calculo.pasos(tramo('2026-08-24T06:00:00', 15, 2));
    expect(pasos[3].cob15).toBe(15);
  });

  it('prefiere el cuarto de hora con 10 min medidos aunque otro más corto sea más alto', () => {
    const r = exponer([
      ...tramo('2026-08-24T06:00:00', 120, 1),
      // Un pico aislado: su ventana mide 5 min.
      lectura('2026-08-24T09:00:00', 50),
      lectura('2026-08-24T09:05:00', 50),
    ]);
    expect(r.exposicion.stel?.valor).toBe(1);
    expect(r.exposicion.stel?.coberturaMin).toBeGreaterThanOrEqual(10);
  });

  it('el STEL da el comienzo de su cuarto de hora', () => {
    const r = exponer(tramo('2026-08-24T06:00:00', 480, 2));
    // La primera lectura que ya tiene 10 min medidos es la de las 06:05.
    expect(r.exposicion.stel).toMatchObject({
      valor: 2,
      inicio: '2026-08-24T05:50:00',
      confiable: true,
    });
  });
});

describe('HT-09 · TWA por jornada', () => {
  it('8 h a 2 ppm dan TWA 2, confiable, con su dosis repartida sobre 8 h', () => {
    const r = exponer(tramo('2026-08-24T06:00:00', 480, 2));
    expect(r.jornadas).toHaveLength(1);
    expect(r.jornadas[0]).toMatchObject({
      fecha: '2026-08-24',
      inicio: '2026-08-24T06:00:00',
      fin: '2026-08-24T14:00:00',
      lecturas: 97,
      jornadaMin: 480,
      coberturaMin: 480,
      twa: 2,
      confiable: true,
    });
    expect(r.exposicion.twa).toMatchObject({ valor: 2, fecha: '2026-08-24' });
  });

  it('una jornada corta se reparte igual sobre 8 h: 4 h a 8 ppm son TWA 4', () => {
    const r = exponer(tramo('2026-08-24T06:00:00', 240, 8));
    expect(r.jornadas[0].horasReparto).toBe(8);
    expect(r.jornadas[0].twa).toBeCloseTo(4, 10);
    expect(r.jornadas[0].confiable).toBe(false);
  });

  it('un turno de 12 h parte el límite por la mitad y conserva el configurado', () => {
    const entrada = umbral();
    const r = exponer(tramo('2026-08-24T06:00:00', 720, 1), 'H2S', entrada);
    expect(r.factorJornada).toBeCloseTo(0.5, 10);
    expect(r.umbral.twa).toBe(5);
    expect(r.twaNorma).toBe(10);
    expect(entrada.twa).toBe(10);
    expect(r.jornadas[0].twa).toBeCloseTo(1, 10);
  });

  it('cada día se calcula solo: consultarlo junto al siguiente no cambia su TWA (DEF-02)', () => {
    const lunes = tramo('2026-10-21T06:00:00', 480, 4);
    const martes = tramo('2026-10-22T06:00:00', 720, 4);
    const solo = exponer(lunes).jornadas[0];
    const juntos = exponer([...lunes, ...martes]).jornadas;
    expect(juntos.map((j) => j.fecha)).toEqual(['2026-10-21', '2026-10-22']);
    expect(juntos[0]).toEqual(solo);
    expect(juntos.map((j) => j.limiteTwa)).toEqual([10, 5]);
  });

  it('la referencia del escalar es la jornada con mayor proporción de su límite', () => {
    const r = exponer([
      ...tramo('2026-10-21T06:00:00', 480, 4),
      ...tramo('2026-10-22T06:00:00', 720, 4),
    ]);
    // 4 ppm sobre 10 (40 %) frente a 4 sobre 5 (80 %): manda el martes.
    expect(r.exposicion.twa?.fecha).toBe('2026-10-22');
    expect(r.jornadaHoras).toBe(12);
  });

  it('una jornada simulada reparte la dosis y ajusta el límite con sus horas (HU-18)', () => {
    const r = exponer(
      tramo('2026-08-24T06:00:00', 480, 2),
      'H2S',
      umbral(),
      12,
    );
    expect(r.jornadas[0].twa).toBeCloseTo(57_600 / (12 * 3600), 10);
    expect(r.jornadas[0].limiteTwa).toBe(5);
    expect(r.acumulado[r.acumulado.length - 1][1]).toBeCloseTo(
      r.jornadas[0].twa!,
      10,
    );
  });
});

describe('HT-09 · pico, mínimo y totales', () => {
  it('toma la lectura cruda más alta y la más baja, y la primera a igualdad', () => {
    const r = exponer([
      lectura('2026-08-24T06:00:00', -1),
      lectura('2026-08-24T06:05:00', 3),
      lectura('2026-08-24T06:10:00', 3),
    ]);
    expect(r.exposicion.pico).toEqual({
      valor: 3,
      hora: '2026-08-24T06:05:00',
    });
    expect(r.exposicion.minimo).toEqual({
      valor: -1,
      hora: '2026-08-24T06:00:00',
    });
    expect(r.exposicion.negativas).toBe(1);
    expect(r.exposicion.lecturas).toBe(3);
    expect(r.exposicion.coberturaMin).toBe(10);
    expect(r.exposicion.periodoMin).toBe(10);
  });

  it('sin lecturas no inventa nada', () => {
    const r = exponer([]);
    expect(r.exposicion).toMatchObject({
      pico: null,
      minimo: null,
      stel: null,
      twa: null,
      lecturas: 0,
      coberturaMin: 0,
      periodoMin: 0,
    });
    expect(r.jornadas).toEqual([]);
    expect(r.puntos).toEqual([]);
    expect(r.calidad.indicadoresDisponibles).toBe(false);
  });

  it('con menos de una hora medida oculta STEL, TWA y sus curvas', () => {
    const r = exponer(tramo('2026-08-24T06:00:00', 30, 2));
    expect(r.exposicion.stel).toBeNull();
    expect(r.exposicion.twa).toBeNull();
    expect(r.media15).toEqual([]);
    expect(r.acumulado).toEqual([]);
    expect(r.puntos).toHaveLength(7);
  });
});

describe('HT-09 · O₂ y LEL se evalúan por valores instantáneos', () => {
  it('el O₂ no tiene TWA y su curva es el peor mínimo visto', () => {
    const r = exponer(
      tramo('2026-08-24T06:00:00', 10, (i) => [20.9, 19, 20.5][i]),
      'O2',
      umbral({
        gas: 'O2',
        limiteInferior: 19.5,
        limiteSuperior: 23.5,
        twa: null,
        stel: null,
      }),
    );
    expect(r.tipoAcumulado).toBe('minimo');
    expect(r.exposicion.aplicaExposicion).toBe(false);
    expect(r.exposicion.twa).toBeNull();
    expect(r.acumulado.map(([, v]) => v)).toEqual([20.9, 19, 19]);
  });

  it('el LEL guarda el peor máximo visto', () => {
    const r = exponer(
      tramo('2026-08-24T06:00:00', 10, (i) => [1, 7, 3][i]),
      'LEL',
      umbral({ gas: 'LEL', twa: null, stel: null }),
    );
    expect(r.tipoAcumulado).toBe('maximo');
    expect(r.acumulado.map(([, v]) => v)).toEqual([1, 7, 7]);
  });
});

describe('HT-09 · puntos del gráfico', () => {
  it('con pocas lecturas se dibujan todas, con su media y su acumulado', () => {
    const lecturas = tramo('2026-08-24T06:00:00', 495, 2);
    const r = exponer(lecturas);
    expect(r.puntos).toHaveLength(lecturas.length);
    expect(r.media15).toHaveLength(lecturas.length);
    expect(r.acumulado).toHaveLength(lecturas.length);
  });

  it('el acumulado de cada día termina en el TWA de ese día', () => {
    const r = exponer([
      ...tramo('2026-10-21T06:00:00', 480, 4),
      ...tramo('2026-10-22T06:00:00', 720, 4),
    ]);
    const finDe = (dia: string) =>
      r.acumulado.filter(([t]) => t.startsWith(dia)).pop()![1];
    for (const j of r.jornadas) expect(finDe(j.fecha)).toBeCloseTo(j.twa!, 10);
  });

  it('con más de MAX_PUNTOS recorta sin perder el pico, los cruces ni los extremos', () => {
    const total = 6000;
    const lecturas = tramo(
      '2026-08-24T00:00:00',
      ((total - 1) * 10) / 60,
      (i) => (i === 3333 ? 50 : 0.1),
      10 / 60,
    );
    expect(lecturas).toHaveLength(total);
    const r = exponer(lecturas);
    const instantes = r.puntos.map(([t]) => t);
    expect(r.puntos.length).toBeLessThanOrEqual(MAX_PUNTOS);
    expect(r.puntos.length).toBeLessThan(total);
    expect(instantes).toContain(lecturas[0].t);
    expect(instantes).toContain(lecturas[total - 1].t);
    expect(r.puntos.find(([, v]) => v === 50)?.[0]).toBe(lecturas[3333].t);
    expect(instantes).toEqual([...instantes].sort());
  });
});
