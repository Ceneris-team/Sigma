import { generarPdfRemoto } from './cliente';
import { METODOS_CADENA } from './contrato';
import { CadenasCustodiaPdfService } from '../modules/cadenas-custodia/cadenas-custodia-pdf.service';
import { HojaExcelPdfService } from '../modules/monitoreo/hoja-excel-pdf.service';
import { PdfGeneratorService } from '../modules/informes/services/pdf-generator.service';
jest.mock('./cliente', () => ({ generarPdfRemoto: jest.fn() }));

describe('SS-55: la API delega las generaciones oficiales al servicio independiente', () => {
  const bytes = Buffer.from('%PDF-1.7\nRespuesta de transporte simulado');
  beforeEach(() => {
    jest.mocked(generarPdfRemoto).mockReset().mockResolvedValue(bytes);
  });
  it.each(METODOS_CADENA)(
    'cadena %s envía datos al worker y conserva sus bytes',
    async (metodo) => {
      const servicio = new CadenasCustodiaPdfService();
      const datos = { codigo: 'FICTICIO' };
      // La delegación ocurre antes de interpretar los campos de cada layout.
      expect(await servicio[metodo](datos as never)).toBe(bytes);
      expect(generarPdfRemoto).toHaveBeenCalledWith('cadena', metodo, [datos]);
    },
  );
  it('informe delega antes de ejecutar el layout local', async () => {
    const payload = {};
    expect(await new PdfGeneratorService().generarPdf(payload as never)).toBe(
      bytes,
    );
    expect(generarPdfRemoto).toHaveBeenCalledWith('informe', 'generarPdf', [
      payload,
    ]);
  });
  it('la hoja Excel se envía serializada al worker', async () => {
    const wb = {
      xlsx: {
        writeBuffer: () => Promise.resolve(Buffer.from('workbook-sintético')),
      },
    };
    const pagina = { ancho: 792, alto: 612 };
    expect(
      await new HojaExcelPdfService().renderizar(wb as never, pagina),
    ).toBe(bytes);
    expect(generarPdfRemoto).toHaveBeenCalledWith('hoja', 'renderizar', [
      Buffer.from('workbook-sintético').toString('base64'),
      pagina,
    ]);
  });
});
