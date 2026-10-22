import { sslCenerisDb } from './ceneris-db.service';

describe('sslCenerisDb', () => {
  it('cifra por defecto, como cuando la BD estaba en Render', () => {
    expect(
      sslCenerisDb(new URL('postgresql://u:p@dpg-x.render.com/base')),
    ).toEqual({
      rejectUnauthorized: false,
    });
  });

  it('sslmode=disable lo apaga para la BD local de la plataforma Ceneris', () => {
    expect(
      sslCenerisDb(
        new URL('postgresql://u:p@127.0.0.1:5433/base?sslmode=disable'),
      ),
    ).toBe(false);
  });

  it('otro sslmode mantiene el cifrado', () => {
    expect(
      sslCenerisDb(new URL('postgresql://u:p@host/base?sslmode=require')),
    ).toEqual({
      rejectUnauthorized: false,
    });
  });
});
