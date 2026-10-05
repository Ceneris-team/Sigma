/**
 * Delegar la configuración de un programa: ser administradora de Cerro Verde
 * da la configuración de Cerro Verde y la de ningún otro programa.
 */
import { ForbiddenException } from '@nestjs/common';
import { esMiembroDelPrograma, exigirAdministrarPrograma, puedeAdministrarPrograma } from './acceso-programa';

const CV = { id: 'id-cv', nombre: 'Cerro Verde' };
const SM = { id: 'id-sm', nombre: 'San Martín' };

const owner = { sub: 'u-owner', rolNombre: 'owner', programaId: null };
const adminCv = { sub: 'u-jennie', rolNombre: 'administrador', programaId: CV.id };

describe('acceso-programa — quién administra un programa', () => {
  it('el owner administra cualquiera, aunque no tenga programa', () => {
    expect(puedeAdministrarPrograma(owner, CV.id)).toBe(true);
    expect(puedeAdministrarPrograma(owner, SM.id)).toBe(true);
  });

  it('una administradora de CV administra CV', () => {
    expect(() => exigirAdministrarPrograma(adminCv, CV)).not.toThrow();
  });

  it('una administradora de CV no administra SM: 403 que nombra el programa', () => {
    expect(() => exigirAdministrarPrograma(adminCv, SM)).toThrow(ForbiddenException);
    expect(() => exigirAdministrarPrograma(adminCv, SM)).toThrow(/San Martín/);
  });

  it.each(['lider_proyecto', 'supervisor', 'gabinete', 'monitorista', 'administrador_contrato'])(
    'el rol %s no administra ni su propio programa',
    (rolNombre) => {
      expect(puedeAdministrarPrograma({ sub: 'u', rolNombre, programaId: CV.id }, CV.id)).toBe(false);
    },
  );

  it('un administrador sin programa en la sesión no administra nada', () => {
    expect(puedeAdministrarPrograma({ ...adminCv, programaId: null }, CV.id)).toBe(false);
  });

  it('sin sesión, nada', () => {
    expect(puedeAdministrarPrograma(null, CV.id)).toBe(false);
  });
});

describe('acceso-programa — quién es miembro de un programa', () => {
  const monitoristaCv = { sub: 'u-mon', rolNombre: 'monitorista', programaId: CV.id };

  it('cualquier rol es miembro de su programa de sesión, no de otro', () => {
    expect(esMiembroDelPrograma(monitoristaCv, CV.id)).toBe(true);
    expect(esMiembroDelPrograma(monitoristaCv, SM.id)).toBe(false);
  });

  it('el owner es miembro de todos', () => {
    expect(esMiembroDelPrograma(owner, SM.id)).toBe(true);
  });

  it('sin programa de sesión o sin sesión, de ninguno', () => {
    expect(esMiembroDelPrograma({ ...monitoristaCv, programaId: null }, CV.id)).toBe(false);
    expect(esMiembroDelPrograma(null, CV.id)).toBe(false);
  });
});
