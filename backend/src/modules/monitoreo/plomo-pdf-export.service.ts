import { Injectable } from '@nestjs/common';
import { PlomoExportService } from './plomo-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Plomo CV a PDF renderizando la misma hoja Excel que
 * produce `PlomoExportService.construirWorkbook()` — mismo motor y misma razón
 * que Dosimetría/Vibración/Polvo/Arsénico/Humos Metálicos: no duplicar el mapeo
 * de datos ni el layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * A3 vertical (841.89×1190.55 pt). El cliente no envió un PDF emitido de Plomo,
 * así que el tamaño se dedujo de la geometría de su propia hoja, medida con la
 * fórmula del motor (`(floor(width*7)+5)*0.75`, la real de Excel) y con las
 * columnas ocultas ya descontadas: **1527.0 × 1694.0 pt, relación 0.901** — es
 * una hoja **vertical**, como la de Humos Metálicos (0.928) y al revés que Polvo
 * (1.035) y Arsénico (1.026), que sí son apaisadas y por eso salen en carta
 * horizontal. En A3 vertical entra completa a escala 0.551 (fuentes de 11 pt →
 * 6.1 pt); en carta apaisado quedaría en 0.361 → 4.0 pt, ilegible y con franjas
 * en blanco a los lados. Si más adelante llega un PDF real de Plomo, medirlo con
 * `pdf-lib` (`page.getSize()`) y ajustar solo esta constante.
 */
const PAGINA = A3_VERTICAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AL62:AS62` en la plantilla, 0-indexado col 37..44, `br` exclusivo
 * 45). Se ocupa el 60% superior de la fila 62 (75.2 pt de alto, pensada para
 * firma + nombre), mismo criterio que Dosimetría/Vibración/Polvo/Arsénico/HM.
 * Los gabinetistas ya no firman.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (no hay poppler/pdfjs en el
 * entorno — límite ya documentado en handoffs anteriores). Lo que sí se
 * comprueba es que la imagen no salga degenerada (ver verificación con pdf-lib).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 37, row: 61 },
  br: { col: 45, row: 61.6 },
};

@Injectable()
export class PlomoPdfExportService {
  constructor(
    private readonly exportService: PlomoExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AL62');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
