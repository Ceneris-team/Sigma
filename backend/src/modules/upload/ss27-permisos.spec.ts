import { InformesController } from '../informes/informes.controller';
import { MonitoreoIluminacionService } from '../monitoreo/monitoreo-iluminacion.service';
import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { CronogramaController } from '../cronograma/cronograma.controller';
import { MonitoreoController } from '../monitoreo/monitoreo.controller';
import { CadenasCustodiaController } from '../cadenas-custodia/cadenas-custodia.controller';
import { exigirSustentoPropio, imagenDeFicha } from './propiedad-upload';

type Handler = (...args: never[]) => unknown;
// Se leen solo los metadatos de los métodos; nunca se invocan sueltos.
const metodo = <T extends object>(clase: { prototype: T }, nombre: keyof T) =>
  clase.prototype[nombre] as Handler;
const guard = new PermisosGuard(new Reflector());

function acceso(handler: Handler, rolNombre: string, permisos: string[]) {
  expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(
    PermisosGuard,
  );
  const user = { rolNombre, permisos, permisosTenant: true };
  return guard.canActivate({
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as ExecutionContext);
}

describe('SS-27 · permisos de archivos', () => {
  it.each(['supervisor', 'soporte_tecnico', 'solo_lectura'])(
    'CP-429 · %s no reemplaza sustentos',
    async (rol) => {
      for (const handler of [
        metodo(CronogramaController, 'activarCronograma'),
        metodo(CronogramaController, 'actualizarSustento'),
        metodo(CronogramaController, 'listarSustentos'),
      ]) {
        await expect(
          acceso(handler, rol, ['proyectos:ver', 'campo:fichas_ver']),
        ).rejects.toThrow(ForbiddenException);
        await expect(
          acceso(handler, 'lider_proyecto', ['cronograma:registrar_dias']),
        ).resolves.toBe(true);
      }
    },
  );

  it.each(['soporte_tecnico', 'solo_lectura'])(
    'CP-430 · %s no obtiene firmas por exportación',
    async (rol) => {
      const handlers = Object.values(
        Object.getOwnPropertyDescriptors(MonitoreoController.prototype),
      )
        .map((d) => d.value as unknown)
        .filter(
          (fn): fn is Handler =>
            typeof fn === 'function' &&
            /^fichas\/:id\/export\//.test(
              String(Reflect.getMetadata(PATH_METADATA, fn)),
            ),
        );
      expect(handlers.length).toBeGreaterThan(0);
      for (const handler of [
        metodo(MonitoreoController, 'descargarFichaCampoPdf'),
        metodo(CadenasCustodiaController, 'descargar'),
        metodo(InformesController, 'previsualizar'),
        metodo(InformesController, 'descargar'),
        metodo(InformesController, 'generar'),
        ...handlers,
      ]) {
        await expect(acceso(handler, rol, ['proyectos:ver'])).rejects.toThrow(
          ForbiddenException,
        );
        await expect(
          acceso(handler, 'monitorista', ['campo:fichas_ver']),
        ).resolves.toBe(true);
        await expect(
          acceso(handler, 'supervisor', ['campo:fichas_revisar']),
        ).resolves.toBe(true);
      }
    },
  );

  it('CP-421 · una firma nunca es un sustento', async () => {
    await expect(
      exigirSustentoPropio('/uploads/firmas/ejemplo.png', 'sm'),
    ).rejects.toThrow(NotFoundException);
  });

  it('CP-426 · rechaza la URL ajena antes de escribir la ficha', async () => {
    const servicio = new MonitoreoIluminacionService(
      {} as never,
      { codigoDeFicha: () => Promise.resolve('LUX-001') } as never,
    );
    await expect(
      servicio.guardar({
        codigoCadena: 'prueba',
        fichaId: 'a',
        datosAgente: { graficoReferencialUrl: '/uploads/firmas/otra.png' },
      } as never),
    ).rejects.toThrow('El gráfico no pertenece a esta ficha.');
  });

  it('CP-425/426 · solo admite imágenes generadas para esa ficha y ese uso', () => {
    const grafico =
      '/uploads/campo-graficos/a_grafico_iluminacion_123_abcdef123456.png';
    const firma = '/uploads/firmas/a_monitorista_123_abcdef123456.jpg';
    expect(imagenDeFicha(grafico, 'a', 'grafico')).toBe(grafico);
    expect(imagenDeFicha(firma, 'a', 'firma')).toBe(firma);
    expect(imagenDeFicha(firma, 'b', 'firma')).toBeNull();
    expect(imagenDeFicha(grafico, 'b', 'grafico')).toBeNull();
    expect(imagenDeFicha(firma, 'a', 'grafico')).toBeNull();
    expect(
      imagenDeFicha(
        '/uploads/firmas_monitoristas/Israel Curipuri.jpeg',
        'a',
        'grafico',
      ),
    ).toBeNull();
  });
});
