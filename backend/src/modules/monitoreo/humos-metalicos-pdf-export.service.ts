import { Injectable } from '@nestjs/common';
import { HumosMetalicosExportService } from './humos-metalicos-export.service';
import { HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Humos Metálicos CV a PDF renderizando la misma hoja Excel
 * que produce `HumosMetalicosExportService.construirWorkbook()` — mismo motor y
 * misma razón que Dosimetría/Vibración/Polvo/Arsénico: no duplicar el mapeo de
 * datos ni el layout. El Excel nunca lleva firma; solo el PDF.
 *
 * La hoja mide 1509.0×1626.6 pt (relación 0.928, casi cuadrada). Un tamaño de
 * papel fijo (`A3_VERTICAL`, 0.707) no tiene esa proporción: al ajustar por el
 * lado más restrictivo (el ancho) sobraba mucho alto, dejando bandas en blanco
 * grandes arriba y abajo — reportado por el cliente comparándolo contra
 * Dosimetría. Mismo defecto de raíz que tenían Iluminación/Sonometría (antes
 * del 2026-08-20) y Vibración (antes de hoy), mismo fix: medir la página del
 * contenido real en vez de forzar un tamaño de papel.
 */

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

    const pagina = this.hojaPdf.medirTamanoAjustado(wb);
    const buffer = await this.hojaPdf.renderizar(wb, pagina);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
