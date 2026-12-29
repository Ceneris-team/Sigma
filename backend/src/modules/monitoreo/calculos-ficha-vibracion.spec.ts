import { MonitoreoVibracionPlantillaService as Servicio } from './monitoreo-vibracion-plantilla.service';
import { GuardarFichaVibracionPlantillaDto } from './dto/guardar-ficha-vibracion-plantilla.dto';

jest.mock('./monitoreo-validacion-trabajador.util', () => ({
  validarTrabajadorEvaluadoSiPresente: jest.fn(),
}));
jest.mock('./superintendencia-sap.util', () => ({
  resolverSuperintendencia: jest.fn(),
}));
jest.mock('../../common/preset-programa', () => ({
  proyectoUsaPlantillaExcel: () => true,
}));
jest.mock('./calculos-ficha.util', () => ({
  prepararCalculosFicha: (_db: unknown, entrada: { datosAgente: unknown }) =>
    entrada,
}));

describe('SS-413 · CP-487 guardado de la exposición por plantilla', () => {
  it.each([
    [0.33152, 0.24598, 0.3778, '0.3778', true],
    [0.1, 0.4, 0.2, '0.4', true],
    [0.35, 0.2, 0.1, '0.35', false],
    [undefined, 0, undefined, '0', false],
    [undefined, undefined, undefined, '0.36', true],
  ] as const)(
    'guarda el mayor de X=%s Y=%s Z=%s o el valor de respaldo',
    async (x, y, z, valorTwa, superaLimite) => {
      const values = jest.fn(() => ({ returning: () => [{ id: 'ficha' }] }));
      const db = { insert: () => ({ values }) };
      const servicio = new Servicio(
        db as unknown as ConstructorParameters<typeof Servicio>[0],
        {} as never,
        {} as never,
      );
      jest
        .spyOn(servicio, 'generarCodigoCadena')
        .mockResolvedValue({ codigoCadena: 'QA' });
      await servicio.guardar({
        accion: 'borrador',
        valorTwa: 0.36,
        limitePermisible: 0.35,
        datosAgente: { aeq8EjeX: x, aeq8EjeY: y, aeq8EjeZ: z },
      } as GuardarFichaVibracionPlantillaDto);
      expect(values).toHaveBeenCalledWith(
        expect.objectContaining({ valorTwa, superaLimite }),
      );
    },
  );
});
