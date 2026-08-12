import { Injectable } from '@nestjs/common';
import { HumosMetalicosExportService } from './humos-metalicos-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Humos Metálicos CV a PDF renderizando la misma hoja Excel
 * que produce `HumosMetalicosExportService.construirWorkbook()` — mismo motor y
 * misma razón que Dosimetría/Vibración/Polvo/Arsénico: no duplicar el mapeo de
 * datos ni el layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * A3 vertical (841.89×1190.55 pt). El cliente no envió un PDF emitido de Humos
 * Metálicos, así que el tamaño se dedujo de la geometría de su propia hoja,
 * medida con la fórmula del motor (`(floor(width*7)+5)*0.75`, la real de Excel)
 * y con las columnas ocultas ya descontadas: **1509.0 × 1626.6 pt, relación
 * 0.928** — es una hoja **vertical**, al revés que Polvo (1.035) y Arsénico
 * (1.040), que sí son apaisadas y por eso salen en carta horizontal. En A3
 * vertical entra completa a escala 0.521 (fuentes de 11 pt → 5.7 pt, algo más
 * legible que Dosimetría); en carta apaisado quedaría en 0.342 → 3.8 pt,
 * ilegible. Confirmado con el usuario antes de fijarlo; si más adelante llega un
 * PDF real de HM, medirlo con `pdf-lib` (`page.getSize()`) y ajustar solo esta
 * constante.
 */
const PAGINA = A3_VERTICAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AI61:AQ61` en la plantilla, 0-indexado col 34..42, `br` exclusivo
 * 43). Se ocupa el 60% superior de la fila 61 (75.2 pt de alto, pensada para
 * firma + nombre), mismo criterio que Dosimetría/Vibración/Polvo/Arsénico. Los
 * gabinetistas ya no firman.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (no hay poppler/pdfjs en el
 * entorno — límite ya documentado en handoffs anteriores). Lo que sí se
 * comprueba es que la imagen no salga degenerada (ver verificación con pdf-lib).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 34, row: 60 },
  br: { col: 43, row: 60.6 },
};

@Injectable()
export class HumosMetalicosPdfExportService {
  constructor(
    private readonly exportService: HumosMetalicosExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AI61');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
