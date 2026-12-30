import { Injectable } from '@nestjs/common';
import { DosimetriaExportService } from './dosimetria-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Dosimetría de plantilla Excel a PDF.
 *
 * No redibuja el formato CEN.DS-01.1 a mano: renderiza la **misma hoja Excel** que
 * produce `DosimetriaExportService.construirWorkbook()`, con el motor común
 * `HojaExcelPdfService`. El mapeo de datos no se duplica y cualquier cambio en
 * `templates/cadena-dosimetria-plantilla.xlsx` se refleja solo.
 */

/**
 * A3 vertical. La hoja mide ~1614x2573 pt (creció de 2045 el 2026-08-10, al
 * agrandar la fila del "Gráfico Histórico de Ruido en Minutos" para que quepa
 * la imagen compuesta tablas+gráfico sin estirarse — ver `dosimetria-pdf.service.ts`):
 * entra completa en una página a ~0.39 de escala (fuentes de 11pt → ~4.3pt,
 * legibles pero más chicas que antes). En A4 sería ilegible.
 */
const PAGINA = A3_VERTICAL;

/** Firma del administrador de contrato, sobre "Responsable de la revisión"
 *  (`BA78:BF78`, misma fila que "Supervisor Responsable"). Mismo criterio y
 *  misma advertencia de "sin verificar visualmente" que la ancla de arriba. */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 52, row: 77 },
  br: { col: 58, row: 77.6 },
};

@Injectable()
export class DosimetriaPdfExportService {
  constructor(
    private readonly exportService: DosimetriaExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    // Solo el PDF lleva firma — el Excel de esta misma ficha se genera con su
    // propia llamada a `construirWorkbook()`, nunca reutiliza este `wb`.
    // Solo firma el administrador de contrato — los gabinetistas ya no firman.
    // La firma del administrador de contrato solo aparece si él la eligió
    // explícitamente (acción 'firmada' en el historial) — nunca por defecto.
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'BA78');
    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
