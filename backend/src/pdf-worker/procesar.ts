import { AnalisisDatosReporteService } from '../modules/analisis-gases/reporte/analisis-datos-reporte.service';
import { MonitoreoFichaDinamicaExportService } from '../modules/monitoreo/monitoreo-ficha-dinamica-export.service';
import { HojaExcelPdfService } from '../modules/monitoreo/hoja-excel-pdf.service';
import { PdfGeneratorService } from '../modules/informes/services/pdf-generator.service';
import { CadenasCustodiaPdfService } from '../modules/cadenas-custodia/cadenas-custodia-pdf.service';
import { plantillaHtml } from './plantilla-html';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import ExcelJS from 'exceljs';
import { ejecutarEnWorkerPdf } from './contexto';
import {
  MAX_SALIDA,
  validarSolicitud,
  type SolicitudPdf,
  type ResultadoPdf,
} from './contrato';
import { renderizarHtml } from './html';
import { renderizarCadenaHtml, type DatosCadenaHtml } from './cadena-html';
import { programaContextoStorage } from '../common/programa-contexto';
import { optionalUploadPath } from '../common/upload-path';

export async function procesarPdf(sobre: SolicitudPdf): Promise<ResultadoPdf> {
  validarSolicitud(sobre);
  const inicio = performance.now();
  const pdf = await ejecutarEnWorkerPdf(() =>
    programaContextoStorage.run(
      {
        id: sobre.tenantId,
        codigo: 'PDF-WORKER',
        esDemo: false,
        plantillaCodigo: null,
      },
      async () => {
        const a = sobre.argumentos;
        switch (sobre.tipo) {
          case 'html':
            return renderizarHtml(a[0] as string);
          case 'plantilla': {
            return renderizarHtml(
              await plantillaHtml(
                a[0] as never,
                a[1] as never,
                a[2] as boolean,
              ),
            );
          }
          case 'cadena': {
            if (sobre.metodo === 'generar')
              return renderizarCadenaHtml(a[0] as DatosCadenaHtml);
            const service = new CadenasCustodiaPdfService();
            // La lista de métodos permitidos se valida antes de indexar; nunca una ruta o módulo del usuario.
            const fn = (
              service as unknown as Record<
                string,
                (arg: unknown) => Promise<Buffer>
              >
            )[sobre.metodo];
            return fn.call(service, a[0]) as Promise<Buffer>;
          }
          case 'informe': {
            return new PdfGeneratorService().generarPdf(a[0] as never);
          }
          case 'hoja': {
            const wb = new ExcelJS.Workbook();
            await wb.xlsx.load(Buffer.from(a[0] as string, 'base64') as never);
            return new HojaExcelPdfService().renderizar(wb, a[1] as never);
          }
          case 'ficha-dinamica': {
            type Datos = Parameters<
              MonitoreoFichaDinamicaExportService['renderizarDatos']
            >[0];
            const d = a[0] as Datos;
            const datos = {
              ...d,
              fotos: d.fotos.map((f) => ({
                ...f,
                ruta: optionalUploadPath(f.ruta),
              })),
              firmas: d.firmas.map((f) => ({
                ...f,
                imagen: f.imagen ? optionalUploadPath(f.imagen) : null,
              })),
            };
            return new MonitoreoFichaDinamicaExportService(
              undefined as never,
            ).renderizarDatos(datos);
          }
          case 'reporte-gases': {
            return new AnalisisDatosReporteService(
              undefined as never,
              undefined as never,
            ).renderizarDatos(
              a[0] as never,
              a[1] as never,
              a[2] as string,
              a[3] as never,
            );
          }
        }
      },
    ),
  );
  if (
    !pdf ||
    pdf.length > MAX_SALIDA ||
    pdf.subarray(0, 5).toString() !== '%PDF-'
  )
    throw new Error('Resultado PDF inválido.');
  return {
    id: sobre.id,
    tenantId: sobre.tenantId,
    pdf: pdf.toString('base64'),
    sha256: createHash('sha256').update(pdf).digest('hex'),
    workerId: process.env.PDF_WORKER_ID || hostname() + '-' + process.pid,
    renderMs: performance.now() - inicio,
  };
}
