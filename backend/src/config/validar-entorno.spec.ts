import { LARGO_MINIMO_JWT_SECRET, validarEntorno } from './validar-entorno';

const JWT_VALIDO = 'x'.repeat(LARGO_MINIMO_JWT_SECRET);

describe('validarEntorno', () => {
  it('en desarrollo no exige nada', () => {
    const config = { NODE_ENV: 'development' };
    expect(validarEntorno(config)).toBe(config);
  });

  it('en producción acepta la configuración completa', () => {
    const config = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://x',
      JWT_SECRET: JWT_VALIDO,
    };
    expect(validarEntorno(config)).toBe(config);
  });

  it('en producción no arranca sin DATABASE_URL ni JWT_SECRET', () => {
    expect(() => validarEntorno({ NODE_ENV: 'production' })).toThrow(
      'falta DATABASE_URL; falta JWT_SECRET',
    );
  });

  it('en producción no arranca con un JWT_SECRET corto', () => {
    expect(() =>
      validarEntorno({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://x',
        JWT_SECRET: 'corto',
      }),
    ).toThrow(
      `JWT_SECRET tiene 5 caracteres; el mínimo es ${LARGO_MINIMO_JWT_SECRET}`,
    );
  });

  it('un valor solo con espacios cuenta como ausente', () => {
    expect(() =>
      validarEntorno({
        NODE_ENV: 'production',
        DATABASE_URL: '   ',
        JWT_SECRET: JWT_VALIDO,
      }),
    ).toThrow('falta DATABASE_URL');
  });
});
