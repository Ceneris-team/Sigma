import { Injectable } from '@nestjs/common';
import { NeblinaAcidaExportService } from './neblina-acida-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Ácido Sulfúrico (Neblinas Ácidas) CV a PDF renderizando
 * la misma hoja Excel que produce
 * `NeblinaAcidaExportService.construirWorkbook()` — mismo motor y misma razón
 * que Dosimetría/Vibración/Polvo/Arsénico/Humos Metálicos/Plomo: no duplicar el
 * mapeo de datos ni el layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * A3 vertical (841.89×1190.55 pt). El cliente no envió un PDF emitido de este
 * agente, así que el tamaño se dedujo de la geometría de su propia hoja, medida
 * con la fórmula del motor (`(floor(width*7)+5)*0.75`, la real de Excel) y con
 * las columnas ocultas ya descontadas: **1542.8 × 1729.8 pt, relación 0.892** —
 * es una hoja **vertical**, como las de Plomo (0.901) y Humos Metálicos (0.928)
 * y al revés que Polvo (1.035) y Arsénico (1.026), que sí son apaisadas y por
 * eso salen en carta horizontal. En A3 vertical entra completa a escala 0.520
 * (fuentes de 11 pt → 5.7 pt); en carta apaisado quedaría en 0.331 → 3.6 pt,
 * ilegible y con franjas en blanco a los lados. Si más adelante llega un PDF
 * real de este agente, medirlo con `pdf-lib` (`page.getSize()`) y ajustar solo
 * esta constante.
 */
const PAGINA = A3_VERTICAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AQ66:AX66` en la plantilla, 0-indexado col 42..49, `br` exclusivo
 * 50). Se ocupa el 60% superior de la fila 66 (75.2 pt de alto, pensada para
 * firma + nombre), mismo criterio que el resto de agentes CV. Los gabinetistas
 * ya no firman.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (no hay poppler/pdfjs en el
 * entorno — límite ya documentado en handoffs anteriores). Lo que sí se
 * comprueba es que la imagen no salga degenerada (ver verificación con pdf-lib).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 42, row: 65 },
  br: { col: 50, row: 65.6 },
};

@Injectable()
export class NeblinaAcidaPdfExportService {
  constructor(
    private readonly exportService: NeblinaAcidaExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AQ66');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
