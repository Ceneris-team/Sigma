import { Injectable } from '@nestjs/common';
import { PolvoExportService } from './polvo-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Polvo Respirable y Sílice CV a PDF, renderizando la
 * misma hoja Excel que produce `PolvoExportService.construirWorkbook()`
 * (mismo motor y misma razón que Dosimetría/Vibración: no duplicar el mapeo
 * de datos ni el layout).
 */
const PAGINA = A3_VERTICAL;

/**
 * Anclas de firma sobre "Supervisor Responsable" / "Responsable de la
 * revisión", calculadas desde las celdas reales de cada layout (`W68:AD68` /
 * `AP68:AT68` en el layout "equipo"; `T63:Z63` / `AJ63:AM63` en "sin
 * equipo"). 60% superior de la fila, mismo criterio que Dosimetría/Vibración.
 *
 * ⚠ Sin verificar visualmente contra un PDF real (no hay poppler/pdfjs en el
 * entorno — mismo límite documentado en handoffs anteriores).
 */
const ANCLAS_FIRMA = {
  equipo: {
    supervisor: { tl: { col: 22, row: 67 }, br: { col: 30, row: 67.6 } },
    revision: { tl: { col: 41, row: 67 }, br: { col: 46, row: 67.6 } },
  },
  sinEquipo: {
    supervisor: { tl: { col: 19, row: 62 }, br: { col: 26, row: 62.6 } },
    revision: { tl: { col: 35, row: 62 }, br: { col: 39, row: 62.6 } },
  },
};

@Injectable()
export class PolvoPdfExportService {
  constructor(
    private readonly exportService: PolvoExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase, operaEquipo } = await this.exportService.construirWorkbook(fichaId);
    const anclas = operaEquipo ? ANCLAS_FIRMA.equipo : ANCLAS_FIRMA.sinEquipo;

    await this.firmaAprobador.estamparFirmaSupervisor(wb, fichaId, anclas.supervisor);
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, anclas.revision);

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
