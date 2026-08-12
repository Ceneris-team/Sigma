import { Injectable } from '@nestjs/common';
import { GasesVocExportService } from './gases-voc-export.service';
import { CARTA_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Gases VOC CV a PDF renderizando la misma hoja Excel que
 * produce `GasesVocExportService.construirWorkbook()` — mismo motor y misma
 * razón que Dosimetría/Vibración/Polvo/Arsénico: no duplicar el mapeo de datos
 * ni el layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * Carta apaisado (792×612 pt): medido directamente con `pdf-lib` sobre el PDF
 * real emitido por el cliente
 * (`06.08_VOC-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico - Aguas
 * C2_71129.pdf`, 2026-08-11) — a diferencia de Arsénico/Polvo, aquí sí hubo
 * PDF real disponible, así que este tamaño está confirmado, no deducido por
 * geometría.
 */
const PAGINA = CARTA_HORIZONTAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AK64:AN64` en la plantilla, 0-indexado col 36..39). Se ocupa el
 * 60% superior de la fila 64 (75.2 pt de alto, pensada para firma + nombre),
 * mismo criterio que Dosimetría/Vibración/Polvo/Arsénico.
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 36, row: 63 },
  br: { col: 40, row: 63.6 },
};

@Injectable()
export class GasesVocPdfExportService {
  constructor(
    private readonly exportService: GasesVocExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AK64');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
