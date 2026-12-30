import { Injectable } from '@nestjs/common';
import { HojaExcelPdfService } from './hoja-excel-pdf.service';
import { SonometriaPlantillaExportService } from './sonometria-plantilla-export.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Sonometría de plantilla Excel a PDF renderizando la misma hoja Excel
 * que produce `SonometriaPlantillaExportService.construirWorkbook()` — mismo motor
 * y misma razón que el resto de agentes de plantilla Excel: no duplicar el mapeo de datos.
 *
 * Sonometría es un monitoreo **por punto** (de 1 a 40 filas de resultado
 * según cuántos puntos tenga la cadena, cada una con una fila alta de
 * ~128pt porque trae texto largo de zona/observaciones). Un tamaño de papel
 * fijo (A3 horizontal, calibrado alguna vez contra una cadena de 4 puntos)
 * deja franjas de espacio en blanco a los costados en cualquier cadena con
 * más o menos puntos que esa referencia, porque el alto de la hoja crece con
 * los puntos pero el ancho (columnas) no. Por eso la página se mide del
 * contenido real de cada cadena (`medirTamanoAjustado`) en vez de usar una
 * constante — así el PDF siempre llena la página entera, sin importar cuántos
 * puntos traiga.
 */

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
export class SonometriaPlantillaPdfExportService {
  constructor(
    private readonly exportService: SonometriaPlantillaExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'K66');
    const pagina = this.hojaPdf.medirTamanoAjustado(wb);
    const buffer = await this.hojaPdf.renderizar(wb, pagina);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
