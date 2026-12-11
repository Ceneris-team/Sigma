import { BadRequestException, ConflictException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { ImportacionGasesService } from './importacion/importacion.service';
import { DetectoresImportacion } from './importacion/detectores-importacion';
import { AnalisisDatosController } from './analisis-datos.controller';
import { hashLectura } from './importacion/parsers/analisis-datos-parseo-comun';
import type { DetectorCatalogo } from './analisis-datos.contrato';

const programaId = '11111111-1111-4111-8111-111111111111';
const usuarioId = '22222222-2222-4222-8222-222222222222';
const detector: DetectorCatalogo = {
  id: '33333333-3333-4333-8333-333333333333',
  numeroSerie: 'BB16041001',
  marca: 'Hanwei',
  nombreModelo: 'E6000',
  activo: true,
};
function archivo(serie = ',', fecha = '28/10/2025 14:20:55') {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    libro,
    XLSX.utils.aoa_to_sheet([
      [
        'Serial Number',
        'Operator',
        'Location',
        'Channel',
        'Gas',
        'Unit',
        'Alarm',
        'Value',
        'Date',
      ],
      [
        serie,
        'OPERADOR_PRUEBA',
        'Punto A',
        0,
        'CO',
        'ppm',
        'Normal',
        '1,5',
        fecha,
      ],
      [
        serie,
        'OPERADOR_PRUEBA',
        'Punto A',
        0,
        'CO',
        'ppm',
        'Normal',
        '0',
        '28/10/2025 14:21:55',
      ],
    ]),
    'Sheet1',
  );
  return XLSX.write(libro, { type: 'buffer', bookType: 'biff8' }) as Buffer;
}

describe('SS-25: integración de Hanwei con identificación, servicio y entrada HTTP', () => {
  let servicio: ImportacionGasesService;
  beforeEach(() => {
    servicio = new ImportacionGasesService(null as never);
    jest
      .spyOn(DetectoresImportacion.prototype, 'catalogo')
      .mockResolvedValue([detector]);
  });
  afterEach(() => jest.restoreAllMocks());

  it('el archivo real sin serie solicita una selección, sin crear el detector coma', async () => {
    const r = await servicio.revisarDetectores([
      { nombreArchivo: 'datos.xls', buffer: archivo() },
    ]);
    expect(r.pendientes).toEqual([
      {
        clave: 'archivo:0',
        origen: 'hanwei',
        numeroSerie: null,
        archivos: ['datos.xls'],
      },
    ]);
    expect(r.catalogo).toEqual([detector]);
  });
  it('sin detector no llega a la persistencia', async () => {
    const guardar = jest.spyOn(servicio, 'guardarArchivo');
    await expect(
      servicio.importar(
        () => Promise.resolve(programaId),
        archivo(),
        'datos.xls',
        usuarioId,
        true,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(guardar).not.toHaveBeenCalled();
  });
  it('asocia todas las lecturas al detector seleccionado y recalcula su identidad antes de guardar', async () => {
    const guardar = jest
      .spyOn(servicio, 'guardarArchivo')
      .mockResolvedValue({} as never);
    const programa = () => Promise.resolve(programaId);
    await servicio.importar(programa, archivo(), 'datos.xls', usuarioId, true, [
      { clave: 'archivo:0', equipoId: detector.id },
    ]);
    const [destino, leido, nombre, autor] = guardar.mock.calls[0];
    expect(destino).toBe(programa);
    expect(nombre).toBe('datos.xls');
    expect(autor).toBe(usuarioId);
    expect(leido.origen).toBe('hanwei');
    expect(leido.filas.every((f) => f.equipo === detector.numeroSerie)).toBe(
      true,
    );
    expect(leido.filas[0].hash).toBe(
      hashLectura(
        'CO',
        detector.numeroSerie,
        '2025-10-28T14:20:55',
        1.5,
        'ppm',
      ),
    );
    expect(leido.archivoOriginal.tipoMime).toBe('application/vnd.ms-excel');
  });
  it('las lecturas con serie válida usan la serie del archivo automáticamente', async () => {
    const guardar = jest
      .spyOn(servicio, 'guardarArchivo')
      .mockResolvedValue({} as never);
    await servicio.importar(
      () => Promise.resolve(programaId),
      archivo(detector.numeroSerie),
      'datos.xls',
      usuarioId,
      true,
    );
    expect(guardar.mock.calls[0][1].filas[0].equipo).toBe(detector.numeroSerie);
  });
  it('renombrar el archivo no cambia los hashes cuando se usa el mismo detector', async () => {
    const guardar = jest
      .spyOn(servicio, 'guardarArchivo')
      .mockResolvedValue({} as never);
    for (const nombre of ['datos.xls', 'otro-nombre.xls']) {
      await servicio.importar(
        () => Promise.resolve(programaId),
        archivo(),
        nombre,
        usuarioId,
        true,
        [{ clave: 'archivo:0', equipoId: detector.id }],
      );
    }
    expect(guardar.mock.calls[0][1].filas.map((f) => f.hash)).toEqual(
      guardar.mock.calls[1][1].filas.map((f) => f.hash),
    );
  });
  it.each(['ajeno', 'inactivo', 'otra-marca', 'ambiguo'])(
    'impide asociar un detector %s antes de guardar',
    async (caso) => {
      const guardar = jest.spyOn(servicio, 'guardarArchivo');
      jest.spyOn(DetectoresImportacion.prototype, 'catalogo').mockResolvedValue(
        caso === 'ajeno'
          ? []
          : caso === 'ambiguo'
            ? [detector, { ...detector, id: usuarioId }]
            : [
                {
                  ...detector,
                  ...(caso === 'inactivo'
                    ? { activo: false }
                    : { marca: 'Blackline' }),
                },
              ],
      );
      await expect(
        servicio.importar(
          () => Promise.resolve(programaId),
          archivo(),
          'datos.xls',
          usuarioId,
          true,
          [{ clave: 'archivo:0', equipoId: detector.id }],
        ),
      ).rejects.toThrow();
      expect(guardar).not.toHaveBeenCalled();
    },
  );
  it('una fila inválida se informa y el archivo conserva las demás lecturas válidas', async () => {
    const guardar = jest
      .spyOn(servicio, 'guardarArchivo')
      .mockResolvedValue({} as never);
    await servicio.importar(
      () => Promise.resolve(programaId),
      archivo(',', '31/02/2025 08:69:00'),
      'datos.xls',
      usuarioId,
      true,
      [{ clave: 'archivo:0', equipoId: detector.id }],
    );
    expect(guardar.mock.calls[0][1]).toMatchObject({ total: 2, omitidas: 1 });
    expect(guardar.mock.calls[0][1].filas).toHaveLength(1);
    expect(guardar.mock.calls[0][1].nota).toMatch(/Date inválida/);
  });
  it('las tres entradas del controlador aceptan .xls y rechazan extensiones no admitidas', async () => {
    const api = {
      importar: jest.fn(),
      revisarDetectores: jest.fn(),
      importarLote: jest.fn(),
    };
    const controlador = new AnalisisDatosController(
      api as never,
      null as never,
      null as never,
    );
    const f = {
      originalname: 'datos.xls',
      buffer: archivo(),
    } as Express.Multer.File;
    await controlador.importar(f, { sub: usuarioId } as never);
    await controlador.revisarDetectores([f]);
    await controlador.importarLote(
      [f],
      { sub: usuarioId } as never,
      {} as never,
    );
    expect(api.importar).toHaveBeenCalled();
    expect(api.revisarDetectores).toHaveBeenCalled();
    expect(api.importarLote).toHaveBeenCalled();
    const malo = { ...f, originalname: 'datos.pdf' };
    expect(() => controlador.importar(malo, undefined)).toThrow(
      BadRequestException,
    );
    expect(() => controlador.revisarDetectores([malo])).toThrow(
      BadRequestException,
    );
    expect(() =>
      controlador.importarLote([malo], undefined, {} as never),
    ).toThrow(BadRequestException);
  });
});
