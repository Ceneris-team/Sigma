import { Injectable } from '@nestjs/common';
import { IluminacionCvExportService } from './iluminacion-cv-export.service';
import { A3_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Iluminación CV a PDF renderizando la misma hoja Excel
 * que produce `IluminacionCvExportService.construirWorkbook()` — mismo motor
 * y misma razón que el resto de agentes CV: no duplicar el mapeo de datos.
 *
 * A3 horizontal, no vertical: medido contra un Excel real emitido del cliente
 * (`14.05_IL-01_..._Laboratorio Metalúrgico C1.xlsx`, 10 filas de resultado),
 * la hoja mide ~1795×1619pt (relación ancho:alto ≈ 1.11, casi cuadrada pero
 * más ancha que alta). Con A3 vertical el motor de `HojaExcelPdfService`
 * (que ajusta por el lado más restrictivo, ver `renderizar()`) solo llenaba
 * el 62% del alto de la página — quedaban franjas en blanco arriba y abajo,
 * peor que el ~79% de Dosimetría. Con A3 horizontal sube a ~77% de ancho
 * usado (100% de alto), en línea con esa referencia.
 */
const PAGINA = A3_HORIZONTAL;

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
