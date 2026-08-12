import { Injectable } from '@nestjs/common';
import { NeblinaAcidaExportService } from './neblina-acida-export.service';
import { A3_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Ácido Sulfúrico (Neblinas Ácidas) CV a PDF renderizando
 * la misma hoja Excel que produce
 * `NeblinaAcidaExportService.construirWorkbook()` — mismo motor y misma razón
 * que Dosimetría/Vibración/Polvo/Arsénico/Humos Metálicos/Plomo: no duplicar el
 * mapeo de datos ni el layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * A3 horizontal (1190.55×841.89 pt). El cliente no envió un PDF emitido de
 * este agente con el layout nuevo, así que el tamaño se dedujo de la
 * geometría de su propia hoja: **1808.25 × 1780.10 pt, relación 1.016** —
 * casi cuadrada, ligeramente más ancha que alta. Ninguna opción disponible
 * calza esa proporción exacta; se eligió A3 horizontal por dar la escala más
 * grande de las disponibles (0.473 contra 0.344 de carta horizontal), mismo
 * criterio que Ácido Inorgánico Volátil/Gases SO2 y H2S cuando no hay una
 * opción que coincida. Si llega un PDF real, medirlo con `pdf-lib` y ajustar
 * esta constante.
 *
 * ⚠ RECONSTRUIDA 2026-08-12 junto con el export Excel: la plantilla vieja
 * (50 columnas) usaba A3 vertical — ya no aplica, la nueva plantilla (46
 * columnas) tiene una geometría distinta.
 */
const PAGINA = A3_HORIZONTAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AM63:AT63` en la plantilla, 0-indexado col 38..46, fila 62).
 * Ocupa el 60% superior de la fila, mismo criterio que el resto de agentes CV.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (no hay poppler/pdfjs en
 * el entorno — límite ya documentado en handoffs anteriores).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 38, row: 62 },
  br: { col: 46, row: 62.6 },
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

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AM63');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
