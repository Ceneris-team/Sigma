/**
 * Fase 3, tarea 4 (capa API): un endpoint de un módulo apagado en el
 * programa de la petición responde 403, también para el owner.
 */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ModuloActivoGuard, RequiereModulo, RequiereModuloEnEspacio } from './modulo-activo.guard';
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

@RequiereModuloEnEspacio('analisis_datos')
class Gases {
  resumen() {}
}

function contexto(
  clase: object,
  handler: () => void,
  programa: ProgramaContexto | null,
  user?: { sub: string; rolNombre: string },
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => clase,
    switchToHttp: () => ({ getRequest: () => ({ programa, user }) }),
  } as unknown as ExecutionContext;
}

function guardCon(activos: string[], ocultos: string[] = [], rolEfectivo?: string) {
  const activosFn = jest.fn().mockResolvedValue(new Set(activos));
  const ocultosFn = jest.fn().mockResolvedValue(new Set(ocultos));
  const rolEfectivoFn = jest.fn(async (_id: string, rol: string) => rolEfectivo ?? rol);
  const servicio = {
    activos: activosFn,
    accesoGases: jest.fn().mockResolvedValue('sin_acceso'),
    ocultos: ocultosFn,
    rolEfectivo: rolEfectivoFn,
  } as unknown as ModulosActivosService;
  return { guard: new ModuloActivoGuard(new Reflector(), servicio), activosFn, ocultosFn };
}

describe('ModuloActivoGuard — un módulo apagado no responde', () => {
  it('gases sin espacio responde 403 sin consultar flags', async () => {
    const { guard, activosFn } = guardCon(['analisis_datos']);
    await expect(guard.canActivate(contexto(Gases, Gases.prototype.resumen, null))).rejects.toThrow(ForbiddenException);
    expect(activosFn).not.toHaveBeenCalled();
  });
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

  it('sin programa no permite eludir los flags del tenant', async () => {
    const { guard, activosFn } = guardCon([]);
    await expect(guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.fichas, null))).rejects.toBeInstanceOf(ForbiddenException);
    expect(activosFn).not.toHaveBeenCalled();
  });
});

describe('ModuloActivoGuard — HT-03: un módulo oculto para el rol no responde', () => {
  const monitorista = { sub: 'u-1', rolNombre: 'monitorista' };

  it('403 si el módulo está encendido pero oculto para el rol', async () => {
    const { guard } = guardCon(['campo', 'base_datos'], ['base_datos']);
    await expect(
      guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.baseDatos, CV, monitorista)),
    ).rejects.toMatchObject({ response: { moduloNoPermitido: ['base_datos'] } });
  });

  it('deja pasar si el módulo es visible para el rol', async () => {
    const { guard } = guardCon(['campo', 'base_datos'], ['catalogos']);
    await expect(
      guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.baseDatos, CV, monitorista)),
    ).resolves.toBe(true);
  });

  it('con varias claves basta una visible: catálogos oculto, campo visible', async () => {
    const { guard } = guardCon(['campo', 'catalogos'], ['catalogos']);
    await expect(
      guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.opcionesCatalogo, CV, monitorista)),
    ).resolves.toBe(true);
  });

  it('una clave visible pero apagada no cuenta', async () => {
    const { guard } = guardCon(['catalogos'], ['catalogos']);
    await expect(
      guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.opcionesCatalogo, CV, monitorista)),
    ).rejects.toMatchObject({ response: { moduloNoPermitido: ['catalogos'] } });
  });

  it('el owner no se restringe por rol', async () => {
    const { guard, ocultosFn } = guardCon(['base_datos'], ['base_datos']);
    await expect(
      guard.canActivate(
        contexto(Monitoreo, Monitoreo.prototype.baseDatos, CV, { sub: 'o', rolNombre: 'owner' }),
      ),
    ).resolves.toBe(true);
    expect(ocultosFn).not.toHaveBeenCalled();
  });

  it('un híbrido vigente se juzga con el rol al que está prestado', async () => {
    const { guard, ocultosFn } = guardCon(['campo'], [], 'gabinete');
    await guard.canActivate(contexto(Monitoreo, Monitoreo.prototype.fichas, CV, monitorista));
    expect(ocultosFn).toHaveBeenCalledWith('p-cv', 'gabinete');
  });
});
