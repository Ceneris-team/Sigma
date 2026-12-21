import * as ExcelJS from 'exceljs';
import { VibracionPlantillaPdfExportService } from './vibracion-plantilla-pdf-export.service';
import { IluminacionPlantillaPdfExportService } from './iluminacion-plantilla-pdf-export.service';
import { SonometriaPlantillaPdfExportService } from './sonometria-plantilla-pdf-export.service';
import { ejecutarEnWorkerPdf } from '../../pdf-worker/contexto';
import { HojaExcelPdfService } from './hoja-excel-pdf.service';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Workbook real y renderer real, sin datos personales ni conexión a PostgreSQL.
 * El proveedor del workbook y la firma se sustituyen; no certifica la consulta SQL.
 */
describe('SS-50: documentos del motor de plantillas después de retirar nombres de cliente', () => {
  jest.setTimeout(30000);
  const casos = [
    ['vibracion', VibracionPlantillaPdfExportService, 'AR53'],
    ['iluminacion', IluminacionPlantillaPdfExportService, 'M53'],
    ['sonometria', SonometriaPlantillaPdfExportService, 'K66'],
  ] as const;

  it.each(casos)(
    '%s conserva la plantilla, firma y produce un PDF real',
    async (agente, Servicio, celdaFirma) => {
      const ruta = `backend/templates/cadena-${agente}-plantilla.xlsx`;
      const base = resolve(__dirname, '../../../..');
      const bytes = readFileSync(resolve(base, ruta));
      const inventario = JSON.parse(
        readFileSync(
          resolve(base, 'docs/arquitectura/SS-50_inventario.json'),
          'utf8',
        ),
      ) as { movimientos: { nuevo: string; sha256: string }[] };
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(
        inventario.movimientos.find((m) => m.nuevo === ruta)?.sha256,
      );
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer);
      const exportador = {
        construirWorkbook: jest
          .fn()
          .mockResolvedValue({ wb, nombreBase: `prueba-${agente}` }),
      };
      const firma = {
        estamparFirmaRevision: jest.fn().mockResolvedValue(undefined),
      };
      const renderer = new HojaExcelPdfService();
      // Las tres clases comparten la misma interfaz de dependencias.
      const servicio = new Servicio(
        exportador as never,
        renderer,
        firma as never,
      );
      const resultado = await ejecutarEnWorkerPdf(() =>
        servicio.generarPdf('ficha-sintetica'),
      );
      expect(exportador.construirWorkbook).toHaveBeenCalledWith(
        'ficha-sintetica',
      );
      expect(firma.estamparFirmaRevision).toHaveBeenCalledWith(
        wb,
        'ficha-sintetica',
        expect.any(Object),
        celdaFirma,
      );
      expect(resultado.nombreArchivo).toBe(`prueba-${agente}.pdf`);
      expect(resultado.buffer.subarray(0, 5).toString()).toBe('%PDF-');
      expect(resultado.buffer.length).toBeGreaterThan(1000);
      expect(resultado.buffer.toString('latin1')).toMatch(/\/Type \/Page\b/);
      if (process.env.SS50_PDF_EVIDENCIAS_DIR) {
        const salida = resolve(base, process.env.SS50_PDF_EVIDENCIAS_DIR);
        mkdirSync(salida, { recursive: true });
        writeFileSync(
          resolve(salida, resultado.nombreArchivo),
          resultado.buffer,
        );
      }
    },
  );
});
