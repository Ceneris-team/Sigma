import { Injectable } from '@nestjs/common';
import { A3_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { VibracionCvExportService } from './vibracion-cv-export.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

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

/**
 * Ancla de la firma del gabinetista sobre la celda "Supervisor Responsable"
 * (`U53:AF53`, fila con altura 86.25pt). Mismo criterio y misma advertencia de
 * "sin verificar visualmente" que en Dosimetría — ver `dosimetria-pdf-export.service.ts`.
 */
const ANCLA_FIRMA_SUPERVISOR = {
  tl: { col: 20, row: 52 },
  br: { col: 32, row: 52.45 },
};

/** Firma del administrador de contrato sobre "Responsable de la Revisión"
 *  (`AR53:AZ53`, misma fila). La plantilla trae la etiqueta pero el frontend
 *  todavía no escribe texto en el valor — el ancla igual funciona, se
 *  superpone a una celda vacía. */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 43, row: 52 },
  br: { col: 52, row: 52.45 },
};

@Injectable()
export class VibracionCvPdfExportService {
  constructor(
    private readonly exportService: VibracionCvExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    await this.firmaAprobador.estamparFirmaSupervisor(wb, fichaId, ANCLA_FIRMA_SUPERVISOR);
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION);
    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
