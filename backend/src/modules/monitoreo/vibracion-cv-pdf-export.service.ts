import { Injectable } from '@nestjs/common';
import { A3_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { VibracionCvExportService } from './vibracion-cv-export.service';

/**
 * Exporta la cadena de Vibración CV (Cuerpo Completo y Mano-Brazo comparten formato)
 * a PDF, renderizando la **misma hoja Excel** que produce
 * `VibracionCvExportService.construirWorkbook()` con el motor común
 * `HojaExcelPdfService`. Mismo enfoque que Dosimetría: el PDF no duplica el mapeo de
 * datos ni el layout, así que sigue solo a `templates/cadena-vibracion-cv.xlsx`.
 */

/**
 * A3 horizontal. La hoja CEN.VB-01 es casi cuadrada (2012x2046 pt) y su propio
 * `pageSetup` en el Excel del cliente está en apaisado, así que se imprime en
 * horizontal. Entra completa a ~0.38 de escala (fuentes de 11pt → ~4.2pt); en A4
 * haría falta 0.26 → ilegible. En vertical la escala es prácticamente la misma
 * (0.39) porque la hoja es cuadrada, pero deja una franja vacía abajo.
 */
const PAGINA = A3_HORIZONTAL;

@Injectable()
export class VibracionCvPdfExportService {
  constructor(
    private readonly exportService: VibracionCvExportService,
    private readonly hojaPdf: HojaExcelPdfService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
