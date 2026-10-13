import { permisosCaducados } from './permisos-version';

describe('permisosCaducados', () => {
  it('rechaza el token cuando la versión no coincide: es lo que corta el retraso de 8 horas', () => {
    expect(permisosCaducados(1, 2)).toBe(true);
  });

  it('acepta el token cuando coincide', () => {
    expect(permisosCaducados(3, 3)).toBe(false);
  });

  it('acepta un token de antes de la Fase 1, que no trae la versión', () => {
    expect(permisosCaducados(undefined, 7)).toBe(false);
  });

  it('acepta el token si la base no da versión: no hay con qué comparar', () => {
    expect(permisosCaducados(1, null)).toBe(false);
    expect(permisosCaducados(1, undefined)).toBe(false);
  });

  it('no confunde un 0 con un ausente', () => {
    expect(permisosCaducados(0, 1)).toBe(true);
    expect(permisosCaducados(1, 0)).toBe(true);
    expect(permisosCaducados(0, 0)).toBe(false);
  });
});
