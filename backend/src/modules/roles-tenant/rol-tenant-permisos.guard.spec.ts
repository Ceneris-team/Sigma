import { Controller, ExecutionContext, Get, Put } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  RequierePermiso,
  PermisosGuard,
} from '../../common/guards/permisos.guard';
import { RolTenantPermisosGuard } from './rol-tenant-permisos.guard';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EditarRolTenantDto } from './roles-tenant.dto';

@Controller('negocio')
class Negocio {
  @RequierePermiso('campo', 'fichas_ver') ver(this: void) {}
  sinPermiso(this: void) {}
}
@Controller('auth')
class Identidad {
  @Get('me') perfil(this: void) {}
}
@Controller('configuracion-espacio')
class Configuracion {
  @Get(':codigo/navegacion') navegar(this: void) {}
  @Get(':codigo') administrar(this: void) {}
}
@Controller('notificaciones-organizacion')
class Notificaciones {
  @Get('mis-preferencias') preferencias(this: void) {}
  @Put('mis-preferencias/:evento') guardar(this: void) {}
  @Put(':codigo/configuracion/:evento') administrar(this: void) {}
  @Get(':codigo/historial') historial(this: void) {}
}
const contexto = (clase: object, metodo: unknown, user: object) =>
  ({
    getClass: () => clase,
    getHandler: () => metodo,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;
const user = {
  rolNombre: 'supervisor',
  permisosTenant: true,
  permisos: ['campo:fichas_ver'],
};
describe('HU-20: no escalar privilegios por heredar el nombre de una plantilla', () => {
  const guard = new RolTenantPermisosGuard(new Reflector());
  it('permite solo los permisos declarados que estén en la lista vigente', () => {
    expect(
      guard.canActivate(contexto(Negocio, Negocio.prototype.ver, user)),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contexto(Negocio, Negocio.prototype.ver, { ...user, permisos: [] }),
      ),
    ).toThrow();
  });
  it('una operación sin permiso delegable queda cerrada para perfiles propios', () => {
    expect(() =>
      guard.canActivate(contexto(Negocio, Negocio.prototype.sinPermiso, user)),
    ).toThrow();
  });
  it('conserva el acceso a identidad y navegación sin conceder administración', () => {
    expect(
      guard.canActivate(contexto(Identidad, Identidad.prototype.perfil, user)),
    ).toBe(true);
    expect(
      guard.canActivate(
        contexto(Configuracion, Configuracion.prototype.navegar, user),
      ),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contexto(Configuracion, Configuracion.prototype.administrar, user),
      ),
    ).toThrow();
  });
  it('HU-40: cada rol propio accede a sus preferencias, sin abrir la administración ni el historial', () => {
    for (const metodo of [
      Notificaciones.prototype.preferencias,
      Notificaciones.prototype.guardar,
    ]) {
      expect(
        guard.canActivate(
          contexto(Notificaciones, metodo, { ...user, permisos: [] }),
        ),
      ).toBe(true);
    }
    for (const metodo of [
      Notificaciones.prototype.administrar,
      Notificaciones.prototype.historial,
    ]) {
      expect(() =>
        guard.canActivate(contexto(Notificaciones, metodo, user)),
      ).toThrow();
    }
  });
  it('no cambia los roles base intactos ni el owner', () => {
    expect(
      guard.canActivate(
        contexto(Negocio, Negocio.prototype.sinPermiso, {
          ...user,
          permisosTenant: false,
        }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        contexto(Negocio, Negocio.prototype.sinPermiso, {
          ...user,
          rolNombre: 'owner',
        }),
      ),
    ).toBe(true);
  });
  it('el guard de permisos no recupera privilegios globales por el modo híbrido', async () => {
    const g = new PermisosGuard(new Reflector());
    await expect(
      g.canActivate(
        contexto(Negocio, Negocio.prototype.ver, {
          ...user,
          sub: 'usuario',
          rolNombre: 'monitorista',
          permisos: [],
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
  });
  it('rechaza campos nulos al editar, en vez de producir errores de servidor', () => {
    for (const cuerpo of [
      { etiqueta: null },
      { permisos: null },
      { activo: null },
    ]) {
      expect(
        validateSync(plainToInstance(EditarRolTenantDto, cuerpo)).length,
      ).toBeGreaterThan(0);
    }
  });
});
