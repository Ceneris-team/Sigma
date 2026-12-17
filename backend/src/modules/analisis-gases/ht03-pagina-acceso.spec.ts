import { puedeAbrirAnalisisDatos, NavegacionGases } from '../../../../frontend/modules/monitoreo/acceso-analisis-datos';

describe('HT-03: la página comprueba los flags y el rol antes de montar el análisis', () => {
  const habilitado: NavegacionGases = { codigo: 'MIN', modulosActivos: ['analisis_datos'], modulos: [{ clave: 'analisis_datos' }] };
  it('permite un espacio habilitado y visible para el rol', () => {
    expect(puedeAbrirAnalisisDatos(habilitado, 'MIN')).toBe(true);
    expect(puedeAbrirAnalisisDatos(habilitado, 'min')).toBe(true);
  });
  it('rechaza un módulo apagado aunque aparezca en el menú', () => {
    expect(puedeAbrirAnalisisDatos({ ...habilitado, modulosActivos: [] }, 'MIN')).toBe(false);
  });
  it('rechaza un módulo oculto para el rol aunque esté encendido', () => {
    expect(puedeAbrirAnalisisDatos({ ...habilitado, modulos: [] }, 'MIN')).toBe(false);
  });
  it('rechaza una respuesta de otro espacio', () => {
    expect(puedeAbrirAnalisisDatos(habilitado, 'OTRO')).toBe(false);
  });
  it('no concede acceso si faltan los flags', () => {
    expect(puedeAbrirAnalisisDatos({ codigo: 'MIN' } as NavegacionGases, 'MIN')).toBe(false);
  });
});
