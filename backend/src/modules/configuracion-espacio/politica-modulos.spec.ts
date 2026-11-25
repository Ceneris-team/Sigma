import { modulosEfectivos, permitidosDelPlan } from './politica-modulos';
const catalogo = [
  { clave: 'inicio', esCore: true },
  { clave: 'personal', esCore: false },
  { clave: 'cronograma', esCore: false },
  { clave: 'campo', esCore: false },
  { clave: 'informes', esCore: false },
];
const deps = [
  { moduloClave: 'cronograma', requiereClave: 'personal' },
  { moduloClave: 'informes', requiereClave: 'campo' },
];
describe('HT-25: módulos por tenant y plan', () => {
  it('conserva el comportamiento de tenants anteriores sin política', () => {
    expect(permitidosDelPlan({}, 'estandar')).toBeNull();
    expect([
      ...modulosEfectivos(['inicio', 'personal'], null, catalogo, deps),
    ]).toEqual(['inicio', 'personal']);
  });
  it('un plan ausente en una política configurada no hereda privilegios', () => {
    expect(
      permitidosDelPlan(
        { modulosPorPlan: { estandar: ['personal'] } },
        'nuevo',
      ),
    ).toEqual([]);
    expect([
      ...modulosEfectivos(['inicio', 'personal'], [], catalogo, deps),
    ]).toEqual(['inicio']);
  });
  it.each([null, [], 'error', { estandar: 'personal' }, { estandar: [true] }])(
    'una política malformada cierra los extras: %j',
    (mapa) => {
      expect(permitidosDelPlan({ modulosPorPlan: mapa }, 'estandar')).toEqual(
        [],
      );
    },
  );
  it('aplica intersección: contratar un módulo no lo enciende en todos los espacios', () => {
    expect([
      ...modulosEfectivos(['inicio', 'campo'], ['personal'], catalogo, deps),
    ]).toEqual(['inicio']);
  });
  it('no permite claves desconocidas ni dependencias bloqueadas', () => {
    expect([
      ...modulosEfectivos(
        ['inicio', 'cronograma', 'inventado'],
        ['cronograma', 'inventado'],
        catalogo,
        deps,
      ),
    ]).toEqual(['inicio']);
  });
  it('aplica dependencias transitivas', () => {
    const c = [...catalogo, { clave: 'resumen', esCore: false }];
    const d = [
      ...deps,
      { moduloClave: 'resumen', requiereClave: 'cronograma' },
    ];
    expect([
      ...modulosEfectivos(['inicio', 'cronograma', 'resumen'], null, c, d),
    ]).toEqual(['inicio']);
  });
  it('cambiar de plan usa su lista, sin comparar nombres de clientes', () => {
    const config = {
      modulosPorPlan: {
        estandar: ['personal'],
        ampliado: ['personal', 'cronograma'],
      },
    };
    expect([
      ...modulosEfectivos(
        ['inicio', 'personal', 'cronograma'],
        permitidosDelPlan(config, 'estandar'),
        catalogo,
        deps,
      ),
    ]).toEqual(['inicio', 'personal']);
    expect([
      ...modulosEfectivos(
        ['inicio', 'personal', 'cronograma'],
        permitidosDelPlan(config, 'ampliado'),
        catalogo,
        deps,
      ),
    ]).toEqual(['inicio', 'personal', 'cronograma']);
  });
});
