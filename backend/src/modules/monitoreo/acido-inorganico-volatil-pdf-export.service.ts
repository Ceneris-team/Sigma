import { Injectable } from '@nestjs/common';
import { AcidoInorganicoVolatilExportService } from './acido-inorganico-volatil-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Ácido Inorgánico Volátil CV a PDF renderizando la
 * misma hoja Excel que produce
 * `AcidoInorganicoVolatilExportService.construirWorkbook()`. El Excel nunca
 * lleva firma; solo el PDF.
 */
/**
 * A3 vertical (841.89×1190.55 pt). El cliente no envió un PDF emitido de
 * este agente, así que el tamaño se dedujo de la geometría de su propia
 * hoja: **1548.0 × 1755.0 pt, relación 0.882** — casi idéntica a la de
 * Neblina Ácida (0.892, también A3 vertical), tiene sentido: comparten la
 * misma familia de formato (sección B de Información Técnica + un solo
 * cassette). Si llega un PDF real, medirlo con `pdf-lib` y ajustar.
 */
const PAGINA = A3_VERTICAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AM63:AT63` en la plantilla, 0-indexado col 38..46, fila 62).
 * Ocupa el 60% superior de la fila, mismo criterio que el resto de agentes CV.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (sin poppler/pdfjs en
 * este entorno).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 38, row: 62 },
  br: { col: 46, row: 62.6 },
};

@Injectable()
export class AcidoInorganicoVolatilPdfExportService {
  constructor(
    private readonly exportService: AcidoInorganicoVolatilExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AM63');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
