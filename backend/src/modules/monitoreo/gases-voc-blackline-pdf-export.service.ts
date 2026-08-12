import { Injectable } from '@nestjs/common';
import { GasesVocBlacklineExportService } from './gases-voc-blackline-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Gases VOC Blackline CV a PDF renderizando la misma
 * hoja Excel que produce
 * `GasesVocBlacklineExportService.construirWorkbook()`. El Excel nunca lleva
 * firma; solo el PDF.
 */
/**
 * A3 vertical (841.89×1190.55 pt). El cliente no envió un PDF emitido de
 * este agente, así que el tamaño se dedujo de la geometría de su propia
 * hoja: **1407.75 × 1521.60 pt, relación 0.925** — vertical, muy cerca de
 * Neblina Ácida (0.892) y Ácido Inorgánico Volátil (0.882). Si llega un PDF
 * real, medirlo con `pdf-lib` y ajustar esta constante.
 */
const PAGINA = A3_VERTICAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * Revisión" (`Q37:S37` en la plantilla, 0-indexado col 16..19, fila 36).
 * Ocupa el 60% superior de la fila, mismo criterio que el resto de agentes CV.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (sin poppler/pdfjs en
 * este entorno).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 16, row: 36 },
  br: { col: 19, row: 36.6 },
};

@Injectable()
export class GasesVocBlacklinePdfExportService {
  constructor(
    private readonly exportService: GasesVocBlacklineExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'Q37');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
