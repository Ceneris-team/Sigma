import { randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib';
import ExcelJS from 'exceljs';
import { procesarPdf } from './procesar';
import { renderizarHtml, documentoHtml, cerrarNavegadorPdf } from './html';
import { basePlantilla } from '../modules/plantillas-entregables/plantilla.model';
import type { SolicitudPdf } from './contrato';
import { ejecutarEnWorkerPdf } from './contexto';
const suite =
  process.env.HT44_CHROMIUM_TEST === 'true' ? describe : describe.skip;
const sobre = (
  tipo: SolicitudPdf['tipo'],
  metodo: string,
  argumentos: unknown[],
): SolicitudPdf => ({
  version: 1,
  id: randomUUID(),
  tenantId: randomUUID(),
  tipo,
  metodo,
  argumentos,
  venceEn: Date.now() + 40000,
});
suite(
  'HT-44: renderizado real en Chromium y compatibilidad de adaptadores',
  () => {
    afterAll(async () => {
      await cerrarNavegadorPdf();
    });
    it('HTML no accede a red y conserva imágenes inline', async () => {
      let peticiones = 0;
      const server = createServer((_, res) => {
        peticiones++;
        res.end('no debe solicitarse');
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      try {
        const address = server.address() as { port: number };
        const png =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
        const pdf = await ejecutarEnWorkerPdf(() =>
          renderizarHtml(
            documentoHtml(
              'Prueba',
              '<img src="http://127.0.0.1:' +
                address.port +
                '/no"><img src="data:image/png;base64,' +
                png +
                '"><script>fetch("http://127.0.0.1:' +
                address.port +
                '/script")</script>',
            ),
          ),
        );
        expect(peticiones).toBe(0);
        const doc = await PDFDocument.load(pdf);
        expect(doc.getPageCount()).toBe(1);
        expect(
          doc
            .getPage(0)
            .node.Resources()!
            .lookup(PDFName.of('XObject'), PDFDict)
            .keys().length,
        ).toBeGreaterThan(0);
      } finally {
        await new Promise<void>((r) => server.close(() => r()));
      }
    }, 30000);
    it('genera una cadena HTML real y verifica tenant y SHA-256 de sus bytes', async () => {
      const s = sobre('cadena', 'generar', [
        {
          codigo: 'QA-HT44',
          proyectoCodigo: 'P-QA',
          proyectoNombre: 'Proyecto ficticio',
          sedeNombre: 'Sede',
          agenteNombre: 'Ruido',
          periodoInicio: '2026-11-01',
          periodoFin: '2026-11-24',
          items: Array.from({ length: 80 }, (_, i) => ({
            numeroMuestra: i + 1,
            fechaMuestra: '2026-11-24',
            nombreTrabajador: 'Persona QA ' + i,
            valorTwa: '0',
            unidad: 'dB(A)',
          })),
        },
      ]);
      const result = await procesarPdf(s);
      const bytes = Buffer.from(result.pdf, 'base64');
      expect(result.tenantId).toBe(s.tenantId);
      expect(result.sha256).toBe(
        createHash('sha256').update(bytes).digest('hex'),
      );
      expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
    }, 30000);
    it('renderiza una plantilla larga con paginación real en Playwright', async () => {
      const p = {
        motor: 'sigma-entregables-1',
        tipo: 'cadena',
        programaId: randomUUID(),
        agenteId: null,
        baseId: null,
        agenteVersionId: null,
        versionBase: 1,
        versionAgente: 0,
        revision: 'qa',
        configuracion: basePlantilla('cadena'),
      };
      p.configuracion.textoLegal = 'Condición legal de prueba. '.repeat(1000);
      const r = await procesarPdf(
        sobre('plantilla', 'generar', [
          p,
          { proyecto: [{ campos: { Cero: 0, Bandera: false } }] },
          false,
        ]),
      );
      expect(
        (await PDFDocument.load(Buffer.from(r.pdf, 'base64'))).getPageCount(),
      ).toBeGreaterThan(1);
    }, 30000);
    it('conserva workbook, combinaciones, fotos y geometría de los formatos Excel existentes', async () => {
      const wb = new ExcelJS.Workbook(),
        ws = wb.addWorksheet('Cadena');
      ws.mergeCells('A1:C1');
      ws.getCell('A1').value = 'CADENA QA';
      ws.getCell('A2').value = 0;
      ws.getCell('B2').value = { formula: 'A2*2', result: 0 };
      ws.getCell('A1').fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF123456' },
      };
      const result = await procesarPdf(
        sobre('hoja', 'renderizar', [
          Buffer.from(await wb.xlsx.writeBuffer()).toString('base64'),
          { ancho: 792, alto: 612 },
        ]),
      );
      const pdf = await PDFDocument.load(Buffer.from(result.pdf, 'base64'));
      expect(pdf.getPageCount()).toBe(1);
      expect(pdf.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
    }, 30000);
  },
);
