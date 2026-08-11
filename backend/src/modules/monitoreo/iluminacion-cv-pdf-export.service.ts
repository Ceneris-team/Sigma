import { Injectable } from '@nestjs/common';
import { IluminacionCvExportService } from './iluminacion-cv-export.service';
import { A3_VERTICAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Iluminación CV a PDF renderizando la misma hoja Excel
 * que produce `IluminacionCvExportService.construirWorkbook()` — mismo motor
 * y misma razón que el resto de agentes CV: no duplicar el mapeo de datos.
 *
 * ⚠ El cliente no envió un PDF emitido de Iluminación, así que el tamaño de
 * página no está calibrado contra un real. Se eligió A3 vertical porque el
 * formato puede llegar a tener hasta 40 filas de resultado (a diferencia de
 * Arsénico/Dosimetría, que son de una sola fila) — el motor escala a la hoja
 * de todos modos, así que no rompe nada si hace falta ajustarlo, pero
 * conviene revisar contra un PDF real de Iluminación en cuanto llegue uno.
 */
const PAGINA = A3_VERTICAL;

/** Ancla de la firma del administrador de contrato sobre "Responsable de la
 *  Revisión" (`M53:O54` en la plantilla, 0-indexado col 12..14). Mismo
 *  criterio que el resto de agentes CV: los gabinetistas ya no firman. */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 12, row: 52 },
  br: { col: 15, row: 53.6 },
};

@Injectable()
export class IluminacionCvPdfExportService {
  constructor(
    private readonly exportService: IluminacionCvExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'M53');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
