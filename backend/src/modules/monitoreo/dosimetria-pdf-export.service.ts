import { Injectable } from '@nestjs/common';
import { DosimetriaExportService } from './dosimetria-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';

/**
 * Exporta la cadena de Dosimetría CV a PDF.
 *
 * No redibuja el formato CEN.DS-01.1 a mano: renderiza la **misma hoja Excel** que
 * produce `DosimetriaExportService.construirWorkbook()`, con el motor común
 * `HojaExcelPdfService`. El mapeo de datos no se duplica y cualquier cambio en
 * `templates/cadena-dosimetria-cv.xlsx` se refleja solo.
 */

/** A3 vertical. La hoja mide 1614x2045 pt: entra completa en una página a ~0.49 de
 *  escala (fuentes de 11pt → ~5.4pt, legibles). En A4 haría falta 0.33 → ilegible. */
const PAGINA = A3_VERTICAL;

@Injectable()
export class DosimetriaPdfExportService {
  constructor(
    private readonly exportService: DosimetriaExportService,
    private readonly hojaPdf: HojaExcelPdfService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
