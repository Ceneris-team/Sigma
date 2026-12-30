import { Injectable } from '@nestjs/common';
import { IluminacionPlantillaExportService } from './iluminacion-plantilla-export.service';
import { HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Iluminación de plantilla Excel a PDF renderizando la misma hoja Excel
 * que produce `IluminacionPlantillaExportService.construirWorkbook()` — mismo motor
 * y misma razón que el resto de agentes de plantilla Excel: no duplicar el mapeo de datos.
 *
 * Iluminación es un monitoreo **por punto** (de 1 a 40 filas de resultado
 * según cuántos puntos tenga la cadena, cada fila ~140pt de alta porque trae
 * texto largo de descripción del ambiente). Un tamaño de papel fijo (antes
 * A3 horizontal, calibrado alguna vez contra una cadena de 10 puntos) deja
 * franjas de espacio en blanco a los costados en cualquier cadena con más o
 * menos puntos que esa referencia, porque el alto de la hoja crece con los
 * puntos pero el ancho (columnas) no. Por eso la página se mide del
 * contenido real de cada cadena (`medirTamanoAjustado`) en vez de usar una
 * constante — así el PDF siempre llena la página entera, sin importar
 * cuántos puntos traiga.
 */

/** Ancla de la firma del administrador de contrato sobre "Responsable de la
 *  Revisión" (`M53:O54` en la plantilla, 0-indexado col 12..14). Mismo
 *  criterio que el resto de agentes de plantilla Excel: los gabinetistas ya no firman. */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 12, row: 52 },
  br: { col: 15, row: 53.6 },
};

@Injectable()
export class IluminacionPlantillaPdfExportService {
  constructor(
    private readonly exportService: IluminacionPlantillaExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'M53');

    const pagina = this.hojaPdf.medirTamanoAjustado(wb);
    const buffer = await this.hojaPdf.renderizar(wb, pagina);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
