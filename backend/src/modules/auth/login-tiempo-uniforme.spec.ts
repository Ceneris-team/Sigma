/**
 * SS-273 (OBS-151): el login con un correo inexistente compara contra un hash
 * de relleno para tardar lo mismo que con uno real. Si ese hash dejara de ser
 * un bcrypt válido del mismo costo, `compare` respondería al instante y el
 * tiempo volvería a delatar qué correos existen.
 * La medición por HTTP está en scripts/qa-ss273-login.ts.
 */
import { compare, getRounds } from 'bcrypt';
import { HASH_FALSO } from './auth.service';

describe('Hash de relleno del login (SS-273)', () => {
  it('es un bcrypt válido con el mismo costo que los reales (12)', () => {
    expect(getRounds(HASH_FALSO)).toBe(12);
  });

  it('no coincide con ninguna contraseña', async () => {
    expect(await compare('Cualquier-Clave-1!', HASH_FALSO)).toBe(false);
    expect(await compare('', HASH_FALSO)).toBe(false);
  });
});
