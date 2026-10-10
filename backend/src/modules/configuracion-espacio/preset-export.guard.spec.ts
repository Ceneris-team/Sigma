/**
 * Regla dura del preset (Fase 2, tarea 6): SM exporta PDF, CV exporta Excel.
 * Los 28 endpoints `fichas/:id/export/*` de monitoreo son de la familia CV
 * (Excel y su PDF derivado) y llevan @FormatoExport('excel'): una ficha de un
 * programa SM recibe 422 en vez del archivo.
 *
 * La consulta ficha → proyecto → programa se probó contra la BD; aquí se fija
 * que el guard la llame con el formato del endpoint y deje pasar el 422.
 */
import { ExecutionContext, UnprocessableEntityException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { FormatoExport, PresetExportGuard } from './preset-export.guard';
import type { ConfiguracionEspacioService } from './configuracion-espacio.service';

const FICHA = '4f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

class Endpoints {
  @FormatoExport('excel')
  exportarExcel() {}

  sinFormato() {}
}

function contexto(handler: () => void, params: Record<string, string>): ExecutionContext {
  return {
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ params }) }),
  } as unknown as ExecutionContext;
}

function guardCon(validar: jest.Mock) {
  const servicio = { validarFormatoExportDeFicha: validar } as unknown as ConfiguracionEspacioService;
  return new PresetExportGuard(new Reflector(), servicio);
}

describe('PresetExportGuard — el preset decide el formato de exportación', () => {
  it('valida la ficha del :id con el formato del endpoint', async () => {
    const validar = jest.fn().mockResolvedValue(undefined);

    await expect(
      guardCon(validar).canActivate(contexto(Endpoints.prototype.exportarExcel, { id: FICHA })),
    ).resolves.toBe(true);
    expect(validar).toHaveBeenCalledWith(FICHA, 'excel');
  });

  it('una ficha de un programa SM recibe el 422 del servicio', async () => {
    const validar = jest
      .fn()
      .mockRejectedValue(new UnprocessableEntityException('San Martín usa el preset SM, que exporta PDF.'));

    await expect(
      guardCon(validar).canActivate(contexto(Endpoints.prototype.exportarExcel, { id: FICHA })),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('un endpoint sin @FormatoExport no consulta nada', async () => {
    const validar = jest.fn();

    await expect(
      guardCon(validar).canActivate(contexto(Endpoints.prototype.sinFormato, { id: FICHA })),
    ).resolves.toBe(true);
    expect(validar).not.toHaveBeenCalled();
  });

  it('un id que no es uuid lo deja al ParseUUIDPipe del handler (400, no 422)', async () => {
    const validar = jest.fn();

    await expect(
      guardCon(validar).canActivate(contexto(Endpoints.prototype.exportarExcel, { id: 'no-es-uuid' })),
    ).resolves.toBe(true);
    expect(validar).not.toHaveBeenCalled();
  });
});
