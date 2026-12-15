import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  compilarCalculos,
  validarFormulas,
  huellaFormula,
  type FormulaDeclarativa,
} from './motor-calculos';
import { formulasDelAgente, motorCalculosAgente } from './catalogo';
import catalogo from './catalogo-1.0.0.json';
import { motorAgente } from '../esquemas/catalogo';
import { twaDia } from '../../analisis-gases/exposicion/analisis-datos-jornada-twa';

function simple(): FormulaDeclarativa {
  return {
    id: 'prueba',
    version: '1.0.0',
    destino: 'resultado',
    unidad: '1',
    fuente: 'Caso sintético',
    variables: { x: { unidad: '1' } },
    expresion: { campo: 'x' },
  };
}
function resultado(
  clave: string,
  destino: string,
  datos: Record<string, unknown>,
) {
  return motorCalculosAgente(clave).evaluar(datos).resultados[destino];
}

describe('SS-57 / HT-33: motor declarativo seguro y equivalencia', () => {
  test.each(Object.keys(catalogo.agentes))(
    '%s tiene fórmulas válidas y versionadas',
    (clave) => {
      const formulas = formulasDelAgente(clave);
      expect(formulas.length).toBeGreaterThan(0);
      expect(validarFormulas(formulas)).toEqual(formulas);
      expect(
        formulas.every((f) => f.version === '1.0.0' && f.fuente.length > 0),
      ).toBe(true);
    },
  );
  test.each([0, 7, 25, 33])(
    'NRR %s: conserva corrección A y no la aplica en C',
    (nrr) => {
      expect(
        resultado('dosimetria', 'nrrOrejerasCorregidoA', {
          protOrejerasNrr: nrr,
          ponderacion: 'A',
        }).valor,
      ).toBe(nrr - 7);
      expect(
        resultado('dosimetria', 'nrrOrejerasCorregidoA', {
          protOrejerasNrr: nrr,
          ponderacion: 'C',
        }),
      ).toBeUndefined();
    },
  );
  test.each([
    [85, 8, 85, 3],
    [88, 4, 85, 3],
    [90, 8, 90, 5],
    [95, 2, 90, 5],
    [82, 12, 85, 3],
  ])(
    'dosis para %s dB y %s h coincide con ecuación de referencia',
    (nivel, horas, criterio, tasa) => {
      const actual = (100 * horas) / (8 / 2 ** ((nivel - criterio) / tasa));
      expect(
        resultado('dosimetria', 'dosisCalculadaPorcentaje', {
          nivelEquivalente: nivel,
          tiempoExposicionHoras: horas,
          nivelCriterio: criterio,
          tasaCambio: tasa,
        }).valor,
      ).toBeCloseTo(actual, 10);
    },
  );
  test.each([25, 50, 100, 200, 400])('TWA de ruido para dosis %s', (dosis) => {
    const r = resultado('dosimetria', 'twaCalculadoDbA', {
      dosisPorcentaje: dosis,
      nivelCriterio: 90,
      tasaCambio: 5,
    });
    expect(r.valor).toBeCloseTo(
      90 + (5 / Math.log10(2)) * Math.log10(dosis / 100),
      10,
    );
    // OSHA publica el coeficiente redondeado 16.61.
    expect(r.valor).toBeCloseTo(90 + 16.61 * Math.log10(dosis / 100), 2);
  });
  test('no asume nivel criterio ni tasa de cambio cuando faltan', () => {
    const r = motorCalculosAgente('dosimetria').evaluar({
      dosisPorcentaje: 100,
      nivelEquivalente: 85,
      tiempoExposicionHoras: 8,
    });
    expect(r.resultados).toEqual({});
    expect(
      r.pendientes.find((p) => p.destino === 'twaCalculadoDbA')?.faltantes,
    ).toEqual(['nivelCriterio', 'tasaCambio']);
  });
  test.each([0, 1, 4, 8, 12])(
    'A(8) para exposición de %s h: mano y cuerpo se distinguen',
    (horas) => {
      const datos = {
        aceleracionX: 0.4,
        aceleracionY: 0.3,
        aceleracionZ: 0.6,
        tiempoExposicionHoras: horas,
      };
      expect(
        resultado('vibracion-mano-brazo', 'a8Calculada', datos).valor,
      ).toBeCloseTo(
        Math.sqrt(0.4 ** 2 + 0.3 ** 2 + 0.6 ** 2) * Math.sqrt(horas / 8),
        12,
      );
      expect(
        resultado('vibracion-cuerpo-completo', 'a8Calculada', datos).valor,
      ).toBeCloseTo(
        Math.max(1.4 * 0.4, 1.4 * 0.3, 0.6) * Math.sqrt(horas / 8),
        12,
      );
    },
  );
  test.each([
    [0.2368, 1.4],
    [0.1757, 1.4],
    [0.3778, 1],
    [0, 1.4],
  ])('AEQ del formato actual: %s por %s, cinco decimales', (a, k) => {
    expect(
      resultado('vibracion-cuerpo-completo', 'aeq8EjeX', {
        aeqEjeX: a,
        coefEjeX: k,
      }).valor,
    ).toBe(Math.round(a * k * 1e5) / 1e5);
  });
  test.each([
    [2, 2.2, 480],
    [0, 0, 0],
    [1.4, 1.6, 120],
  ])('caudal y volumen conservan el motor HT-42', (pre, post, minutos) => {
    const nuevo = motorCalculosAgente('polvo').evaluar({
      flujoPre: pre,
      flujoPost: post,
      tiempoMuestreoMin: minutos,
    });
    const anterior = motorAgente('polvo', '1.0.0').evaluar({
      flujoPre: pre,
      flujoPost: post,
      tiempoMuestreo: minutos,
    });
    expect(nuevo.resultados.flujoPromedioCalculado.valor).toBeCloseTo(
      (pre + post) / 2,
      12,
    );
    expect(nuevo.resultados.volumenM3Calculado.valor).toBeCloseTo(
      (((pre + post) / 2) * minutos) / 1000,
      12,
    );
    expect(nuevo.resultados.volumenM3Calculado.valor).toBe(
      anterior.datos.volumenM3,
    );
    expect(
      nuevo.resultados.volumenM3Calculado.dependencias.volumenLitrosCalculado,
    ).toBe(nuevo.resultados.volumenLitrosCalculado.formulaHash);
  });
  test.each([0, 120, 480, 720, 1440])(
    'TWA de gases conserva el reparto vigente de %s minutos',
    (minutos) => {
      expect(
        resultado('gases', 'twaCalculado', {
          dosisConcentracionSegundos: 126000,
          jornadaMin: minutos,
        }).valor,
      ).toBe(twaDia(126000, minutos));
    },
  );
  test('cada resultado identifica fórmula, versión, huella, entradas y unidad', () => {
    const formula = simple(),
      r = compilarCalculos([formula]).evaluar({ x: 4 }).resultados.resultado;
    expect(r).toEqual({
      formulaId: 'prueba',
      formulaVersion: '1.0.0',
      formulaHash: huellaFormula(formula),
      valor: 4,
      unidad: '1',
      entradas: { x: 4 },
      dependencias: {},
    });
    expect(huellaFormula({ ...formula, version: '1.0.1' })).not.toBe(
      r.formulaHash,
    );
    expect(huellaFormula({ expresion: formula.expresion, ...formula })).toBe(
      r.formulaHash,
    );
  });
  test('la fórmula compilada no cambia al mutar el documento ni la respuesta anterior', () => {
    const f = simple(),
      motor = compilarCalculos([f]);
    f.expresion = 999;
    const primero = motor.evaluar({ x: 2 });
    primero.resultados.resultado.entradas.x = 888;
    expect(motor.evaluar({ x: 2 }).resultados.resultado.valor).toBe(2);
  });
  test('borra resultados falsificados o antiguos cuando faltan entradas', () => {
    const datos = { resultado: 999 };
    const r = compilarCalculos([simple()]).evaluar(datos);
    expect(r.datos.resultado).toBeUndefined();
    expect(r.resultados).toEqual({});
    expect(datos.resultado).toBe(999);
  });
  test.each([
    'process.exit()',
    'require("fs")',
    'constructor.constructor',
    'x.y',
    '__proto__',
    'prototype',
  ])('rechaza texto ejecutable o rutas: %s', (codigo) => {
    const f = simple();
    f.expresion = codigo as never;
    expect(() => compilarCalculos([f])).toThrow('Fórmula inválida');
    f.expresion = { campo: codigo };
    expect(() => compilarCalculos([f])).toThrow();
  });
  test.each([NaN, Infinity, -Infinity, '5', {}, [], true])(
    'rechaza entrada no numérica finita: %p',
    (x) => {
      expect(() => compilarCalculos([simple()]).evaluar({ x })).toThrow(
        'Entrada inválida',
      );
    },
  );
  test.each([
    { operacion: 'division', entradas: [1, 0] },
    { operacion: 'raiz', entradas: [-1] },
    { operacion: 'log10', entradas: [0] },
    { operacion: 'potencia', entradas: [1e300, 5] },
    { operacion: 'redondear', entradas: [1, 100000] },
  ])('rechaza dominio matemático inválido: %p', (expresion) => {
    const f = { ...simple(), variables: {}, expresion };
    expect(() => compilarCalculos([f]).evaluar({})).toThrow();
  });
  test('bloquea operaciones, propiedades, versiones, ciclos y aridad no permitidos', () => {
    for (const f of [
      { ...simple(), version: '' },
      { ...simple(), destino: '__proto__' },
      { ...simple(), script: 'arbitrario' },
      { ...simple(), expresion: { operacion: 'eval', entradas: [1] } },
      { ...simple(), expresion: { operacion: 'division', entradas: [1] } },
      {
        ...simple(),
        variables: { resultado: { unidad: '1' } },
        expresion: { campo: 'resultado' },
      },
    ])
      expect(() => compilarCalculos([f])).toThrow();
  });
  test('limita tamaño y profundidad y rechaza getters sin ejecutarlos', () => {
    const f = simple();
    let expr: unknown = 1;
    for (let i = 0; i < 30; i++) expr = { operacion: 'raiz', entradas: [expr] };
    expect(() =>
      compilarCalculos([{ ...f, variables: {}, expresion: expr }]),
    ).toThrow('compleja');
    expect(() => compilarCalculos(Array(101).fill(f))).toThrow('100');
    const getter = jest.fn(() => 1);
    const datos = Object.defineProperty({}, 'x', {
      get: getter,
      enumerable: true,
    });
    expect(() => compilarCalculos([f]).evaluar(datos)).toThrow('accesores');
    expect(getter).not.toHaveBeenCalled();
  });
  test('las fuentes del motor no ejecutan código dinámico', () => {
    const fuente = readFileSync(join(__dirname, 'motor-calculos.ts'), 'utf8');
    expect(fuente).not.toMatch(
      /\beval\s*\(|\bnew\s+Function\b|node:vm|child_process/,
    );
  });
  test('rechaza claves reservadas en los datos sin contaminar prototipos', () => {
    const datos = JSON.parse(
      '{"__proto__":{"contaminado":true},"x":1}',
    ) as Record<string, unknown>;
    expect(() => compilarCalculos([simple()]).evaluar(datos)).toThrow(
      'reservadas',
    );
    expect(Object.hasOwn(Object.prototype, 'contaminado')).toBe(false);
  });
  test('la migración publica exactamente el catálogo comprobado por TypeScript', () => {
    const sql = readFileSync(
      join(__dirname, '../../../../drizzle/0150_ss57_motor_calculos.sql'),
      'utf8',
    );
    const literal = /SELECT '(.+)'::jsonb -> clave;/.exec(sql)?.[1];
    expect(literal).toBeDefined();
    expect(JSON.parse(literal!.replace(/''/g, "'")) as unknown).toEqual(
      catalogo.agentes,
    );
  });
});
