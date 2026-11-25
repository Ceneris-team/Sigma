import { validate } from 'class-validator';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { CatalogosController } from './catalogos.controller';
import { CrearOpcionCatalogoDto } from './dto/crear-opcion-catalogo.dto';
import { ActualizarOpcionCatalogoDto } from './dto/actualizar-opcion-catalogo.dto';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  exportarFilas,
  leerEstadoExcel,
  leerFilas,
  LIMITE_EXCEL_CATALOGO,
} from './libro-catalogos';

describe('SIG-406: contrato de Excel y acceso a catálogos', () => {
  it('conserva Unicode, IDs, estados y texto que comienza con = como texto, sin fórmulas', async () => {
    const archivo = await exportarFilas(
      'Catálogos',
      ['Campo', 'Valor', 'Activo'],
      [
        ['cv_area', '=texto del cliente', 'No'],
        ['cv_area', 'Área de fundición', 'Sí'],
      ],
    );
    const filas = await leerFilas(
      archivo,
      'Catálogos',
      ['campo', 'valor'],
      ['campo', 'valor', 'activo'],
      500,
    );
    expect(filas[0].datos.valor).toBe('=texto del cliente');
    expect(filas[1].datos.valor).toBe('Área de fundición');
    expect(leerEstadoExcel(filas[0].datos.activo)).toBe(false);
  });

  it.each([
    { nombre: 'encabezados ausentes', columnas: ['Valor'], filas: [['A']] },
    {
      nombre: 'encabezados duplicados',
      columnas: ['Campo', 'Valor', 'valor'],
      filas: [['cv_area', 'A', 'B']],
    },
    {
      nombre: 'columna desconocida',
      columnas: ['Campo', 'Valor', 'Tenant'],
      filas: [['cv_area', 'A', 'otro']],
    },
  ])('rechaza $nombre', async ({ columnas, filas }) => {
    const archivo = await exportarFilas('Catálogos', columnas, filas);
    await expect(
      leerFilas(
        archivo,
        'Catálogos',
        ['campo', 'valor'],
        ['campo', 'valor'],
        500,
      ),
    ).rejects.toThrow();
  });

  it('rechaza fórmulas en lugar de importar su resultado guardado', async () => {
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Catálogos');
    hoja.addRow(['Campo', 'Valor']);
    hoja.addRow(['cv_area', { formula: '1+1', result: 2 }]);
    const archivo = Buffer.from(await libro.xlsx.writeBuffer());
    await expect(
      leerFilas(
        archivo,
        'Catálogos',
        ['campo', 'valor'],
        ['campo', 'valor'],
        500,
      ),
    ).rejects.toThrow('sin fórmulas');
  });

  it('rechaza un Excel corrupto o demasiado grande y más filas del límite', async () => {
    await expect(
      leerFilas(Buffer.from('no es xlsx'), 'Catálogos', [], [], 500),
    ).rejects.toThrow('.xlsx');
    await expect(
      leerFilas(
        Buffer.alloc(LIMITE_EXCEL_CATALOGO + 1),
        'Catálogos',
        [],
        [],
        500,
      ),
    ).rejects.toThrow('5 MB');
    const archivo = await exportarFilas(
      'Catálogos',
      ['Campo', 'Valor'],
      [
        ['cv_area', 'A'],
        ['cv_area', 'B'],
      ],
    );
    await expect(
      leerFilas(
        archivo,
        'Catálogos',
        ['campo', 'valor'],
        ['campo', 'valor'],
        1,
      ),
    ).rejects.toThrow('hasta 1');
  });

  it('no interpreta estados desconocidos como una baja', () => {
    expect(() => leerEstadoExcel('quizá')).toThrow();
    expect(leerEstadoExcel('')).toBeUndefined();
  });

  it.each(['crear', 'actualizar', 'eliminar', 'importar', 'exportar'] as const)(
    '%s mantiene el acceso del administrador, supervisor y owner y rechaza otros roles',
    (metodo) => {
      const guard = new RolesGuard(new Reflector());
      const contexto = (rolNombre: string) =>
        ({
          // Solo se inspecciona la metadata del método; no se invoca sin su instancia.
          // eslint-disable-next-line @typescript-eslint/unbound-method
          getHandler: () => CatalogosController.prototype[metodo],
          getClass: () => CatalogosController,
          switchToHttp: () => ({ getRequest: () => ({ user: { rolNombre } }) }),
        }) as ExecutionContext;
      for (const rol of ['administrador', 'supervisor', 'owner'])
        expect(guard.canActivate(contexto(rol))).toBe(true);
      for (const rol of ['monitorista', 'gabinete', 'lider_proyecto'])
        expect(() => guard.canActivate(contexto(rol))).toThrow();
    },
  );
});

describe('SIG-406: entradas REST inválidas devuelven errores de validación', () => {
  it.each([2147483648, -2147483649, 1.5, null])(
    'rechaza orden=%s antes de llegar a PostgreSQL',
    async (orden) => {
      const crear = Object.assign(new CrearOpcionCatalogoDto(), {
        valor: 'Planta',
        orden,
      });
      const editar = Object.assign(new ActualizarOpcionCatalogoDto(), {
        orden,
      });
      expect((await validate(crear)).some((e) => e.property === 'orden')).toBe(
        true,
      );
      expect((await validate(editar)).some((e) => e.property === 'orden')).toBe(
        true,
      );
    },
  );

  it('no permite activo=null; omitirlo mantiene el estado actual', async () => {
    expect(
      await validate(
        Object.assign(new ActualizarOpcionCatalogoDto(), { activo: null }),
      ),
    ).not.toHaveLength(0);
    expect(await validate(new ActualizarOpcionCatalogoDto())).toHaveLength(0);
  });
});
