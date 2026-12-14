import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MonitoreoController } from './monitoreo.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PresetExportGuard } from '../configuracion-espacio/preset-export.guard';

type Exportar = (
  this: Record<string, unknown>,
  fichaId: string,
  respuesta: {
    setHeader: (...args: string[]) => unknown;
    send: (buffer: Buffer) => unknown;
  },
) => Promise<void>;
type Guardar = (
  this: Record<string, unknown>,
  dto: unknown,
  req: { user: { sub: string } },
) => unknown;

describe('SS-50: contratos canónicos de exportación por formato', () => {
  const casos = ['Vibracion', 'Iluminacion', 'Sonometria'].flatMap((agente) =>
    ['Excel', 'Pdf'].map((formato) => ({ agente, formato })),
  );
  it.each(casos)(
    '$agente $formato conserva guards, ficha y anotación de la exportación',
    async ({ agente, formato }) => {
      const nombre = `exportar${agente}Plantilla${formato}`;
      const metodo = Reflect.get(
        MonitoreoController.prototype,
        nombre,
      ) as Exportar;
      expect(Reflect.getMetadata(PATH_METADATA, metodo)).toBe(
        `fichas/:id/export/${agente.toLowerCase()}-plantilla-${formato.toLowerCase()}`,
      );
      const guards = Reflect.getMetadata(GUARDS_METADATA, metodo) as unknown[];
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, PresetExportGuard]),
      );
      expect(Reflect.getMetadata('formatoExport', metodo)).toBe('excel');
      const buffer = Buffer.from('exportacion-sintetica');
      const nombreArchivo = `cadena.${formato === 'Pdf' ? 'pdf' : 'xlsx'}`;
      const generar = jest.fn().mockResolvedValue({ buffer, nombreArchivo });
      const anotar = jest.fn().mockResolvedValue(buffer);
      const servicio = `${agente.toLowerCase()}Plantilla${formato === 'Pdf' ? 'Pdf' : ''}ExportService`;
      const respuesta = { setHeader: jest.fn(), send: jest.fn() };
      await metodo.call(
        {
          [servicio]: { [`generar${formato}`]: generar },
          versionExport: { anotar },
        },
        'ficha-prueba',
        respuesta,
      );
      expect(generar).toHaveBeenCalledWith('ficha-prueba');
      expect(anotar).toHaveBeenCalledWith(
        'ficha-prueba',
        buffer,
        nombreArchivo,
      );
      expect(respuesta.send).toHaveBeenCalledWith(buffer);
      expect(respuesta.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        `attachment; filename="${nombreArchivo}"`,
      );
    },
  );

  it('guardar vibración mantiene usuario autor y cuerpo al cambiar la ruta', () => {
    const metodo = Reflect.get(
      MonitoreoController.prototype,
      'guardarFichaVibracionPlantilla',
    ) as Guardar;
    expect(Reflect.getMetadata(PATH_METADATA, metodo)).toBe(
      'fichas/vibracion-plantilla',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, metodo)).toContain(
      JwtAuthGuard,
    );
    const guardar = jest.fn().mockReturnValue({ fichaId: 'ficha-prueba' });
    const dto = { proyectoId: 'proyecto-prueba', accion: 'borrador' };
    metodo.call({ vibracionPlantillaService: { guardar } }, dto, {
      user: { sub: 'usuario-prueba' },
    });
    expect(guardar).toHaveBeenCalledWith(dto, 'usuario-prueba');
  });
});
