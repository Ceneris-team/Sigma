/**
 * Fase 3, tarea 4 (capa API): un endpoint de un módulo apagado en el
 * programa de la petición responde 403, también para el owner.
 */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ModuloActivoGuard, RequiereModulo } from './modulo-activo.guard';
import type { ModulosActivosService } from '../../modules/configuracion-espacio/modulos-activos.service';
import type { ProgramaContexto } from '../programa-contexto';

const CV: ProgramaContexto = { id: 'p-cv', codigo: 'CV', esDemo: false, plantillaCodigo: null };

@RequiereModulo('campo')
class Monitoreo {
  fichas() {}

  @RequiereModulo('base_datos')
  baseDatos() {}

  @RequiereModulo('catalogos', 'campo')
  opcionesCatalogo() {}
}

class Libre {
  cualquiera() {}
}

function contexto(clase: object, handler: () => void, programa: ProgramaContexto | null): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => clase,
    switchToHttp: () => ({ getRequest: () => ({ programa }) }),
  } as unknown as ExecutionContext;
}

function guardCon(activos: string[]) {
  const activosFn = jest.fn().mockResolvedValue(new Set(activos));
  const servicio = { activos: activosFn } as unknown as ModulosActivosService;
  return { guard: new ModuloActivoGuard(new Reflector(), servicio), activosFn };
}

describe('ModuloActivoGuard — un módulo apagado no responde', () => {
  it('deja pasar si el módulo del controlador está encendido', async () => {
    const { guard } = guardCon(['campo']);
    await expect(guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.fichas, CV))).resolves.toBe(true);
  });

  it('403 si el módulo del controlador está apagado', async () => {
    const { guard } = guardCon(['inicio']);
    await expect(guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.fichas, CV))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('el decorador del método manda sobre el del controlador', async () => {
    const { guard } = guardCon(['campo']);
    await expect(guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.baseDatos, CV))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('con varias claves basta una encendida', async () => {
    const { guard } = guardCon(['campo']);
    await expect(
      guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.opcionesCatalogo, CV)),
    ).resolves.toBe(true);
  });

  it('sin @RequiereModulo no consulta nada', async () => {
    const { guard, activosFn } = guardCon([]);
    await expect(guard.canActivate(contexto(Libre, Libre.prototype.cualquiera, CV))).resolves.toBe(true);
    expect(activosFn).not.toHaveBeenCalled();
  });

  it('sin programa en la petición no hay qué comprobar', async () => {
    const { guard, activosFn } = guardCon([]);
    await expect(guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.fichas, null))).resolves.toBe(true);
    expect(activosFn).not.toHaveBeenCalled();
  });
});
