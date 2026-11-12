/**
 * HU-19 (SIG-227, SIG-228): reglas puras de las sesiones. La rotación y el
 * reúso contra PostgreSQL se comprueban en la validación de QA (SIG-229).
 */
import {
  POLITICA_SESION_POR_DEFECTO,
  emitidoAntesDeRevocar,
  generarTokenOpaco,
  hashToken,
  politicaSesion,
  vencimientoDeslizante,
} from './sesiones';
import { validarContrasena } from './recuperacion-contrasena';

describe('politicaSesion', () => {
  it('por defecto: acceso de 15 min, 7 días de inactividad, 30 de máximo y 30 s de gracia', () => {
    expect(politicaSesion({})).toEqual({
      accesoMinutos: 15,
      inactividadDias: 7,
      maximaDias: 30,
      graciaSeg: 30,
    });
  });

  it('lee el entorno y descarta valores que no son enteros positivos', () => {
    expect(
      politicaSesion({
        JWT_ACCESS_MINUTOS: '5',
        SESION_INACTIVIDAD_DIAS: '0',
        SESION_MAXIMA_DIAS: 'x',
        REFRESH_GRACIA_SEG: '10',
      }),
    ).toEqual({
      ...POLITICA_SESION_POR_DEFECTO,
      accesoMinutos: 5,
      graciaSeg: 10,
    });
  });

  it('la vida máxima nunca queda por debajo de la inactividad', () => {
    const p = politicaSesion({
      SESION_INACTIVIDAD_DIAS: '10',
      SESION_MAXIMA_DIAS: '3',
    });
    expect(p.maximaDias).toBe(10);
  });
});

describe('vencimientoDeslizante', () => {
  const politica = POLITICA_SESION_POR_DEFECTO;
  const ahora = new Date('2026-11-12T10:00:00Z');

  it('suma la inactividad mientras no pase del tope absoluto', () => {
    const tope = new Date('2026-12-12T10:00:00Z');
    expect(vencimientoDeslizante(politica, tope, ahora).toISOString()).toBe(
      '2026-11-19T10:00:00.000Z',
    );
  });

  it('cerca del tope, vence en el tope', () => {
    const tope = new Date('2026-11-14T10:00:00Z');
    expect(vencimientoDeslizante(politica, tope, ahora)).toEqual(tope);
  });
});

describe('emitidoAntesDeRevocar', () => {
  const revocadas = '2026-11-12T10:00:00.750Z';
  const seg = Math.floor(Date.parse(revocadas) / 1000);

  it('sin revocación, ningún token se rechaza', () => {
    expect(emitidoAntesDeRevocar(seg - 100, null)).toBe(false);
  });

  it('un token anterior a "cerrar todas" se rechaza', () => {
    expect(emitidoAntesDeRevocar(seg - 1, revocadas)).toBe(true);
  });

  it('un token del mismo segundo (login justo después de restablecer) sigue valiendo', () => {
    expect(emitidoAntesDeRevocar(seg, revocadas)).toBe(false);
  });

  it('sin iat no hay con qué comparar', () => {
    expect(emitidoAntesDeRevocar(undefined, revocadas)).toBe(false);
  });
});

describe('tokens opacos', () => {
  it('son distintos en cada llamada y de 43 caracteres base64url (32 bytes)', () => {
    const a = generarTokenOpaco();
    const b = generarTokenOpaco();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('en la base solo se guarda el SHA-256, nunca el token', () => {
    const t = generarTokenOpaco();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
  });
});

describe('validarContrasena', () => {
  it('acepta letras y números de 8 o más caracteres', () => {
    expect(validarContrasena('Sigma2026', 'ana@sigma.pe')).toBeNull();
  });

  it('rechaza menos de 8 caracteres', () => {
    expect(validarContrasena('abc123', 'ana@sigma.pe')).toMatch(/al menos 8/);
  });

  it('rechaza solo letras o solo números', () => {
    expect(validarContrasena('solamenteletras')).toMatch(/letras y números/);
    expect(validarContrasena('1234567890')).toMatch(/letras y números/);
  });

  it('rechaza la contraseña igual al correo', () => {
    expect(validarContrasena('ana1@sigma.pe', 'ANA1@sigma.pe')).toMatch(
      /igual al correo/,
    );
  });

  it('rechaza más de 72 bytes, el límite de bcrypt', () => {
    expect(validarContrasena('a1'.repeat(37))).toMatch(/72 bytes/);
  });
});
