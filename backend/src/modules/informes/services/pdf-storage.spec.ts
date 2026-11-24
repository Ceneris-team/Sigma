import { ejecutarEnWorkerPdf } from '../../../pdf-worker/contexto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, realpathSync } from 'fs';
import { basename, join } from 'path';
import PDFDocument from 'pdfkit';
import { PDFDocument as PdfReader } from 'pdf-lib';
import { Workbook } from 'exceljs';
import { PdfGeneratorService, InformePayload } from './pdf-generator.service';
import { DosimetriaExportService } from '../../monitoreo/dosimetria-export.service';

describe('Recursos privados en exportaciones PDF', () => {
  let carpeta: string;
  let url: string;
  const imagen = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

  beforeAll(() => {
    mkdirSync(join(process.cwd(), 'uploads'), { recursive: true });
    carpeta = mkdtempSync(join(process.cwd(), 'uploads', 'test-pdf-'));
    writeFileSync(join(carpeta, 'firma.png'), imagen);
    url = `/uploads/${basename(carpeta)}/firma.png`;
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

  function payload(firmaImagenUrl: string): InformePayload {
    return {
      proyecto: { nombre: 'Proyecto', codigo: 'P-01', cliente: 'Cliente', sede: 'Sede', fechaInicio: '2026-10-01', fechaFin: '2026-10-23' },
      agente: { nombre: 'Ruido', descripcion: null }, fichas: [],
      generadoPor: 'Supervisor', generadoEn: '2026-10-23',
      firmas: [{ fichaId: 'ficha', rolFirmante: 'monitorista', nombreFirmante: 'Monitorista', dniFirmante: null,
        firmaImagenUrl, firmadoEn: null, fechaCampo: '2026-10-23', nombreEvaluado: 'Evaluado', dniEvaluado: null }],
    };
  }

  it('genera un informe legible con la firma leída del disco', async () => {
    const image = jest.spyOn(PDFDocument.prototype, 'image');
    const buffer = await ejecutarEnWorkerPdf(() => new PdfGeneratorService().generarPdf(payload(url)));
    expect((await PdfReader.load(buffer)).getPageCount()).toBeGreaterThan(0);
    expect(image.mock.calls.some(([ruta]) => ruta === realpathSync(join(carpeta, 'firma.png')))).toBe(true);
  });

  it.each(['https://example.com/uploads/firma.png', '/uploads/../package.json', '/uploads/ausente.png'])(
    'genera el informe sin intentar cargar el recurso inseguro o ausente: %s', async (ruta) => {
      const image = jest.spyOn(PDFDocument.prototype, 'image');
      const buffer = await ejecutarEnWorkerPdf(() => new PdfGeneratorService().generarPdf(payload(ruta)));
      expect((await PdfReader.load(buffer)).getPageCount()).toBeGreaterThan(0);
      expect(image).not.toHaveBeenCalled();
    },
  );

  it('incorpora en el workbook del PDF de Cerro Verde los bytes locales de la foto', () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Cadena');
    const service = new DosimetriaExportService({} as never);
    service['insertarImagenes'](wb, ws, [{ fotoUrl: url, fotoNombre: 'Fotografía 1', orden: 1 }], jest.fn());
    expect(ws.getImages()).toHaveLength(1);
    expect(wb.getImage(Number(ws.getImages()[0].imageId)).buffer).toEqual(imagen);
  });

  it('no incorpora rutas fuera de uploads en el workbook del PDF', () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Cadena');
    const service = new DosimetriaExportService({} as never);
    service['insertarImagenes'](wb, ws, [{ fotoUrl: '/uploads/../package.json', fotoNombre: 'Fotografía 1', orden: 1 }], jest.fn());
    expect(ws.getImages()).toHaveLength(0);
  });
});
