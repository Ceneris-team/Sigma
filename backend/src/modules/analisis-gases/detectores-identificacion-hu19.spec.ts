import { ConflictException } from '@nestjs/common';
import {
  DetectoresImportacion,
  type ArchivoDetector,
  type DetectorCatalogo,
} from './importacion/detectores-importacion';

const detector: DetectorCatalogo = {
  id: '11111111-1111-4111-8111-111111111111',
  numeroSerie: 'BL-19',
  marca: 'Blackline',
  nombreModelo: 'G7',
  activo: true,
};
const archivo = (serie = 'BL-19'): ArchivoDetector => ({
  nombreArchivo: 'mediciones.xlsx',
  leido: { origen: 'blackline', filas: [{ equipo: serie }] },
});

describe('SS-21 / HU-19: identificación sin elección arbitraria', () => {
  let servicio: DetectoresImportacion;
  let catalogo: jest.SpyInstance;
  beforeEach(() => {
    servicio = new DetectoresImportacion(null as never);
    catalogo = jest.spyOn(servicio, 'catalogo').mockResolvedValue([detector]);
  });

  it('reconoce una única coincidencia y conserva su serie canónica en la asociación', async () => {
    expect((await servicio.revisar([archivo('bl-19')])).pendientes).toEqual([]);
    expect(await servicio.planificar([archivo('bl-19')], [])).toEqual([
      { indice: 0, anterior: 'bl-19', numeroSerie: 'BL-19', nuevo: null },
    ]);
  });

  it('una coincidencia ambigua se muestra y bloquea incluso un alta explícita', async () => {
    catalogo.mockResolvedValue([
      detector,
      {
        ...detector,
        id: '22222222-2222-4222-8222-222222222222',
        numeroSerie: 'bl-19',
      },
    ]);
    expect((await servicio.revisar([archivo()])).pendientes[0]).toMatchObject({
      motivo: 'ambiguo',
      numeroSerie: 'BL-19',
    });
    await expect(
      servicio.planificar(
        [archivo()],
        [{ clave: 'blackline:BL-19', registrar: true }],
      ),
    ).rejects.toMatchObject({ response: { code: 'DETECTOR_AMBIGUO' } });
  });

  it('permite continuar tras corregir la ambigüedad en el catálogo', async () => {
    catalogo.mockResolvedValueOnce([detector, { ...detector, id: 'otro' }]);
    expect((await servicio.revisar([archivo()])).pendientes).toHaveLength(1);
    expect((await servicio.revisar([archivo()])).pendientes).toEqual([]);
    expect((await servicio.planificar([archivo()], []))[0].nuevo).toBeNull();
  });

  it('sin coincidencia pide confirmación y solo entonces propone registrar la serie del archivo', async () => {
    catalogo.mockResolvedValue([]);
    expect((await servicio.revisar([archivo()])).pendientes).toHaveLength(1);
    await expect(servicio.planificar([archivo()], [])).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(
      (
        await servicio.planificar(
          [archivo()],
          [{ clave: 'blackline:BL-19', registrar: true }],
        )
      )[0].nuevo,
    ).toEqual({ numeroSerie: 'BL-19', origen: 'blackline' });
  });

  it('un candidato inactivo no oculta la única coincidencia válida', async () => {
    catalogo.mockResolvedValue([
      { ...detector, id: 'inactivo', activo: false },
      detector,
    ]);
    expect((await servicio.revisar([archivo()])).pendientes).toEqual([]);
    expect((await servicio.planificar([archivo()], []))[0].numeroSerie).toBe(
      'BL-19',
    );
  });

  it('un archivo sin serie debe resolverse explícitamente con el detector seleccionado', async () => {
    catalogo.mockResolvedValue([{ ...detector, marca: 'Crowcon' }]);
    const sinSerie: ArchivoDetector = {
      nombreArchivo: 'turno.csv',
      leido: { origen: 'crowcon', filas: [{ equipo: 'sin serie' }] },
    };
    await expect(servicio.planificar([sinSerie], [])).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(
      (
        await servicio.planificar(
          [sinSerie],
          [{ clave: 'archivo:0', equipoId: detector.id }],
        )
      )[0],
    ).toMatchObject({ numeroSerie: 'BL-19', nuevo: null, anterior: null });
  });

  it('el catálogo conserva dos identidades de inventario aunque la tabla de gases repita la serie', async () => {
    const inventario = [
      detector,
      { ...detector, id: 'otro', numeroSerie: 'bl-19' },
    ];
    const select = jest
      .fn()
      .mockReturnValueOnce({
        from: () => ({
          innerJoin: () => ({
            where: () => ({ orderBy: () => Promise.resolve(inventario) }),
          }),
        }),
      })
      .mockReturnValueOnce({
        from: () => ({
          where: () => Promise.resolve([{ ...detector, id: 'gas' }]),
        }),
      });
    const reales = await new DetectoresImportacion({
      select,
    } as never).catalogo();
    expect(reales).toHaveLength(2);
    expect(reales.map((d) => d.id)).toEqual(
      expect.arrayContaining([detector.id, 'otro']),
    );
  });
});
