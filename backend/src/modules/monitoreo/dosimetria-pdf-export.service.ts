import { Injectable } from '@nestjs/common';
import { DosimetriaExportService } from './dosimetria-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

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

/**
 * Ancla de la firma del gabinetista, superpuesta sobre la celda "Supervisor
 * Responsable" (`AB78:AL78`, fila con altura 61.35pt — mucho más alta que una
 * fila de solo texto, así que el propio template parece reservar esa altura
 * para firma + nombre juntos). Ocupa el 60% superior de la fila, ancho completo
 * de la celda de valor.
 *
 * ⚠ Sin verificar visualmente contra un PDF real (no hay poppler/pdfjs en el
 * entorno — mismo límite documentado en handoffs anteriores). Si al revisar
 * el PDF exportado la firma queda mal ubicada o se superpone al nombre, este
 * es el único valor a ajustar.
 */
const ANCLA_FIRMA_SUPERVISOR = {
  tl: { col: 27, row: 77 },
  br: { col: 38, row: 77.6 },
};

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
    await this.firmaAprobador.estamparFirmaSupervisor(wb, fichaId, ANCLA_FIRMA_SUPERVISOR);
    // La firma del administrador de contrato solo aparece si él la eligió
    // explícitamente (acción 'firmada' en el historial) — nunca por defecto.
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION);
    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
