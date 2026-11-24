import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { evaluarLmp, limiteMasEstricto, type LimiteLmp } from './lmp.reglas';
import { CrearNormaLmpDto, ConfigurarLmpDto } from './lmp.dto';
import { reglaInicial } from '../../db/schema/notificaciones-tipos';
const limite: LimiteLmp = {
  codigo: 'QA-FICTICIA',
  version: 'v1',
  parametro: 'Resultado QA',
  campo: 'valorTwa',
  unidad: 'ppm',
  comparador: 'maximo',
  valor: '10',
  fuente: 'Fuente ficticia de prueba, no normativa real',
};
describe('SIG-658/659: evaluación de LMP sin suposiciones sobre resultados', () => {
  it.each([
    [9, 'conforme'],
    [10, 'conforme'],
    [11, 'excedido'],
    [0, 'conforme'],
  ] as const)('máximo: %s devuelve %s', (n, estado) => {
    expect(
      evaluarLmp(limite, { valorTwa: n, valorMax: 999, unidad: 'ppm' }).estado,
    ).toBe(estado);
  });
  it.each([
    [9, 'excedido'],
    [10, 'conforme'],
    [11, 'conforme'],
  ] as const)('mínimo: %s devuelve %s', (n, estado) => {
    expect(
      evaluarLmp(
        { ...limite, comparador: 'minimo' },
        { valorTwa: n, unidad: 'ppm' },
      ).estado,
    ).toBe(estado);
  });
  it.each([
    null,
    undefined,
    '',
    ' ',
    'ND',
    '<0.1',
    '9 ppm',
    '1,5',
    NaN,
    Infinity,
    false,
    [],
    {},
  ])('un dato no comparable queda sin resultado: %p', (valorTwa) => {
    expect(
      evaluarLmp(limite, { valorTwa, valorMax: 999, unidad: 'ppm' }).estado,
    ).toBe('sin_resultado');
  });
  it('no convierte unidades implícitamente ni aplica un límite sobre otro resultado', () => {
    expect(evaluarLmp(limite, { valorTwa: 11, unidad: 'mg/m3' }).estado).toBe(
      'unidad_incompatible',
    );
    expect(evaluarLmp(limite, { valorMax: 999, unidad: 'ppm' }).estado).toBe(
      'sin_resultado',
    );
    expect(
      evaluarLmp(limite, { valorTwa: '1.1e1', unidad: ' PPM ' }).estado,
    ).toBe('excedido');
  });
  it('los resultados de formulario usan el campo declarado y no evalúan fórmulas', () => {
    const l = { ...limite, campo: 'datosAgente.concentracion' };
    expect(
      evaluarLmp(l, { datosAgente: { concentracion: 11 }, unidad: 'ppm' })
        .estado,
    ).toBe('excedido');
    expect(
      evaluarLmp(l, { datosAgente: { concentracion: '=5+9' }, unidad: 'ppm' })
        .estado,
    ).toBe('sin_resultado');
    expect(() =>
      evaluarLmp({ ...l, campo: 'datosAgente.__proto__' }, { unidad: 'ppm' }),
    ).toThrow();
  });
  it('el cliente puede mantener o endurecer ambos tipos de límites, nunca flexibilizarlos', () => {
    expect(limiteMasEstricto(8, 10, 'maximo')).toBe(true);
    expect(limiteMasEstricto(12, 10, 'maximo')).toBe(false);
    expect(limiteMasEstricto(12, 10, 'minimo')).toBe(true);
    expect(limiteMasEstricto(8, 10, 'minimo')).toBe(false);
    expect(limiteMasEstricto(-1, 10, 'maximo')).toBe(true);
  });
  it('la evaluación conserva una copia de la fuente y límite usados', () => {
    const copia = { ...limite };
    const e = evaluarLmp(copia, { valorTwa: 11, unidad: 'ppm' });
    copia.valor = '20';
    copia.fuente = 'Otra';
    expect(e.valor).toBe('10');
    expect(e.fuente).toBe(limite.fuente);
  });
  it('la alerta de excedencia es un evento independiente configurable en HU-40', () => {
    expect(reglaInicial('ficha_excedencia')).toMatchObject({
      canales: ['push'],
      autorFicha: true,
    });
    expect(reglaInicial('ficha_aprobada').canales).toEqual([]);
  });
  it('la norma requiere fuente, versión, campo permitido y un valor finito', () => {
    const valido = { ...limite, agenteClave: 'agente-qa', valor: 10 };
    expect(
      validateSync(plainToInstance(CrearNormaLmpDto, valido)),
    ).toHaveLength(0);
    for (const cambio of [
      { fuente: '' },
      { version: '' },
      { valor: NaN },
      { valor: Infinity },
      { campo: 'datosAgente.a.b' },
    ])
      expect(
        validateSync(
          plainToInstance(CrearNormaLmpDto, { ...valido, ...cambio }),
        ),
      ).not.toHaveLength(0);
    expect(
      validateSync(
        plainToInstance(ConfigurarLmpDto, {
          normaId: 'otro',
          valor: 10,
          activo: true,
        }),
      ),
    ).not.toHaveLength(0);
  });
});
