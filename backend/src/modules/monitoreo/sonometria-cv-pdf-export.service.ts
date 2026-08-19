import { Injectable } from '@nestjs/common';
import { A3_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { SonometriaCvExportService } from './sonometria-cv-export.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Sonometría CV a PDF renderizando la misma hoja Excel
 * que produce `SonometriaCvExportService.construirWorkbook()` — mismo motor
 * y misma razón que el resto de agentes CV: no duplicar el mapeo de datos.
 *
 * A3 horizontal: medido contra el Excel real emitido del cliente
 * (`28.01_SON-01_..._Túnel CV023.xlsx`, 4 filas de resultado), la hoja mide
 * ~1387×931pt (relación ancho:alto ≈ 1.49). Con A3 horizontal
 * (`HojaExcelPdfService.renderizar()`, que ajusta por el lado más
 * restrictivo) el contenido llena 100% del ancho y ~97% del alto — mejor
 * ajuste que la referencia de Dosimetría (~79% de ancho con A3 vertical), sin
 * franjas de espacio en blanco a los costados.
 */
const PAGINA = A3_HORIZONTAL;

/** Firma del administrador de contrato sobre "Responsable de la Revisión"
 *  (celda `K66`, columna sola sin merge — a diferencia de Iluminación/
 *  Dosimetría no hay columnas extra a la derecha del footer). Si hay firma
 *  estampada, se superpone al nombre y `celdaNombre` borra el texto para que
 *  no se encimen. */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 10, row: 65 },
  br: { col: 11, row: 66.6 },
};

@Injectable()
export class SonometriaCvPdfExportService {
  constructor(
    private readonly exportService: SonometriaCvExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'K66');
    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
