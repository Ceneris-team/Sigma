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

  it('HT-34: REDIS_URL es opcional, pero mal escrita no arranca', () => {
    const base = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://x',
      JWT_SECRET: JWT_VALIDO,
    };
    expect(validarEntorno(base)).toBe(base);
    const ok = { ...base, REDIS_URL: 'rediss://usuario:clave@cache:6380/0' };
    expect(validarEntorno(ok)).toBe(ok);
    const mal = { ...base, REDIS_URL: 'http://clave-secreta@cache' };
    expect(() => validarEntorno(mal)).toThrow('REDIS_URL no es una URL');
    expect(() => validarEntorno(mal)).not.toThrow('clave-secreta');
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
