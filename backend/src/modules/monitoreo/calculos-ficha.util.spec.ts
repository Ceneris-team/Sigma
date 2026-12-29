import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { formulasDelAgente } from '../agentes/calculos/catalogo';
import { prepararCalculosFicha } from './calculos-ficha.util';

const contexto = {
  id: 'tenant-prueba',
  codigo: 'SM',
  esDemo: false,
  plantillaCodigo: null,
};
const dto = {
  agenteId: 'agente-prueba',
  proyectoId: 'proyecto-prueba',
  datosAgente: {},
};
function base(
  definicion: object | null = {
    calculos: formulasDelAgente('vibracion-cuerpo-completo'),
  },
) {
  const execute = jest
    .fn()
    .mockResolvedValue(
      definicion ? [{ id: 'version-original', definicion }] : [],
    );
  return {
    db: { execute } as unknown as PostgresJsDatabase<typeof schema>,
    execute,
  };
}
function ejecutar<T>(fn: () => T): T {
  return programaContextoStorage.run(contexto, fn);
}

describe('SS-57: cálculo antes del guardado y versión congelada', () => {
  it('calcula los ejes anidados del formulario de vibración y actualiza el dato que exporta la cadena', async () => {
    const { db } = base();
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, {
        ...dto,
        datosAgente: {
          aeq: { ejeX: 0.2368, ejeY: 0.1757, ejeZ: 0.3778 },
          coeficienteFrecuencia: { ejeX: 1.4, ejeY: 1.4, ejeZ: 1 },
          aeq8: { ejeX: 999, ejeY: 999, ejeZ: 999 },
        },
      }),
    );
    expect(r.datosAgente.aeq8).toEqual({
      ejeX: 0.33152,
      ejeY: 0.24598,
      ejeZ: 0.3778,
    });
  });
  it('recalcula el caudal de las tres lecturas originales y no confía en su promedio enviado', async () => {
    const { db } = base({ calculos: formulasDelAgente('polvo') });
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, {
        ...dto,
        datosAgente: {
          flujoPre: { f1: '2,0', f2: '2.1', f3: '2.2', promedio: 999 },
          flujoPost: { f1: 2.1, f2: 2.2, f3: 2.3, promedio: 999 },
          tiempoMuestreo: 480,
        },
      }),
    );
    expect(r.datosAgente.flujoPromedioCalculado).toBeCloseTo(2.15, 12);
    expect(r.datosAgente.volumenM3Calculado).toBeCloseTo(1.032, 12);
  });
  it('deja pendiente el caudal de un borrador sin lecturas de flujo', async () => {
    const { db } = base({ calculos: formulasDelAgente('polvo') });
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, {
        ...dto,
        datosAgente: {
          flujoPre: { f1: '—', f2: '' },
          flujoPost: {},
          tiempoMuestreo: 480,
        },
      }),
    );
    expect(r.datosAgente).not.toHaveProperty('flujoPromedioCalculado');
    expect(r.datosAgente).toMatchObject({
      flujoPre: { f1: '—', f2: '' },
      flujoPost: {},
    });
  });
  it('sigue rechazando una lectura de flujo que no es un número', async () => {
    const { db } = base({ calculos: formulasDelAgente('polvo') });
    await expect(
      ejecutar(() =>
        prepararCalculosFicha(db, {
          ...dto,
          datosAgente: { flujoPre: { f1: 'abc' }, flujoPost: { f1: 2 } },
        }),
      ),
    ).rejects.toThrow('flujoPre');
  });
  it('adapta números decimales antiguos, calcula y reemplaza resultados enviados por el navegador', async () => {
    const { db } = base();
    const entrada = {
      aeqEjeX: '0.2368',
      coefEjeX: '1.4',
      aeq8EjeX: 999,
      calculosVersionados: { falso: true },
    };
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, { ...dto, datosAgente: entrada }),
    );
    expect(r.agenteVersionId).toBe('version-original');
    expect(r.datosAgente.aeq8EjeX).toBe(0.33152);
    expect(r.datosAgente.calculosVersionados).toMatchObject({
      motor: 'declarativo-v1',
      agenteVersionId: 'version-original',
      resultados: {
        aeq8EjeX: {
          formulaVersion: '1.0.0',
          valor: 0.33152,
          entradas: { aeqEjeX: 0.2368, coefEjeX: 1.4 },
        },
      },
    });
    expect(entrada.aeq8EjeX).toBe(999);
  });
  it('omite entradas faltantes y elimina derivados anteriores del cliente', async () => {
    const { db } = base();
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, { ...dto, datosAgente: { aeq8EjeX: 88 } }),
    );
    expect(r.datosAgente.aeq8EjeX).toBeUndefined();
    const registro = r.datosAgente.calculosVersionados as {
      pendientes: unknown[];
    };
    expect(Array.isArray(registro.pendientes)).toBe(true);
    expect(r.datosAgente.calculosVersionados).toMatchObject({
      resultados: {},
    });
  });
  it('una edición conserva exactamente las fórmulas del snapshot, aunque exista una nueva publicación', async () => {
    const formulas = formulasDelAgente('vibracion-cuerpo-completo');
    formulas[1].version = '0.9.0';
    formulas[1].expresion = 42;
    formulas[1].variables = {};
    const { db, execute } = base({ calculos: formulas });
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, {
        ...dto,
        fichaId: 'ficha-antigua',
        datosAgente: {},
      }),
    );
    expect(r.datosAgente.aeq8EjeX).toBe(42);
    expect(r.datosAgente.calculosVersionados).toMatchObject({
      resultados: { aeq8EjeX: { formulaVersion: '0.9.0' } },
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it('no atribuye fórmulas nuevas a fichas históricas sin cálculos', async () => {
    const { db } = base({ motor: 'formularios-codigo-v1' });
    const r = await ejecutar(() =>
      prepararCalculosFicha(db, {
        ...dto,
        fichaId: 'ficha-historica',
        datosAgente: { resultadoMedido: 23, calculosVersionados: { falso: 1 } },
      }),
    );
    expect(r.datosAgente).toEqual({ resultadoMedido: 23 });
  });
  it('un espacio ajeno no devuelve ficha ni definición y no puede calcular con ellas', async () => {
    const { db } = base(null);
    await expect(
      ejecutar(() => prepararCalculosFicha(db, dto)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('falla cerrado sin contexto del espacio', async () => {
    const { db, execute } = base();
    await expect(prepararCalculosFicha(db, dto)).rejects.toThrow(
      'organización',
    );
    expect(execute).not.toHaveBeenCalled();
  });
  it.each(['NaN', '12 ppm', '1.4;process.exit()', Infinity, -1])(
    'no convierte ni calcula valores inválidos: %p',
    (valor) => {
      const { db } = base();
      return expect(
        ejecutar(() =>
          prepararCalculosFicha(db, {
            ...dto,
            datosAgente: { aeqEjeX: valor, coefEjeX: 1.4 },
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
  it('una definición dañada se rechaza antes de guardar', async () => {
    const { db } = base({ calculos: 'código no permitido' });
    await expect(
      ejecutar(() => prepararCalculosFicha(db, dto)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
