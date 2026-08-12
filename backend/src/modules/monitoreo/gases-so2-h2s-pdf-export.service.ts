import { Injectable } from '@nestjs/common';
import { GasesSo2H2sExportService } from './gases-so2-h2s-export.service';
import { A3_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Gases SO2 y H2S CV a PDF renderizando la misma hoja
 * Excel que produce `GasesSo2H2sExportService.construirWorkbook()` — mismo
 * motor y misma razón que el resto de agentes CV: no duplicar el mapeo de
 * datos ni el layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * A3 horizontal (1190.55×841.89 pt). El cliente no envió un PDF emitido de
 * este agente (solo el Excel), así que el tamaño se dedujo de la geometría de
 * su propia hoja, medida con la fórmula real de Excel
 * (`(floor(width*7)+5)*0.75`): **1965.75 × 1151.60 pt, relación 1.707** — es
 * la hoja más apaisada de toda la familia de Polvo (Polvo 1.035, Arsénico
 * 1.026), así que se eligió la opción horizontal más grande disponible.
 * Sigue siendo más angosta que el contenido (1.414 de A3 horizontal contra
 * 1.707 real), así que entra ajustada por ancho con margen en blanco arriba y
 * abajo — igual de razonable que el resto de agentes sin PDF real todavía
 * (ver Iluminación, Neblina Ácida). Si llega un PDF real, medirlo con
 * `pdf-lib` y ajustar esta constante.
 */
const PAGINA = A3_HORIZONTAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`O36:U37` en la plantilla, 0-indexado col 14..21, filas 35..37).
 * Ocupa el 60% superior de las 2 filas de la fusión, mismo criterio que el
 * resto de agentes CV.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (sin poppler/pdfjs en
 * este entorno — límite ya documentado en handoffs anteriores).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 14, row: 35 },
  br: { col: 21, row: 36.2 },
};

@Injectable()
export class GasesSo2H2sPdfExportService {
  constructor(
    private readonly exportService: GasesSo2H2sExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'O36');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
