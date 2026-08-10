import { Injectable } from '@nestjs/common';
import { PolvoExportService } from './polvo-export.service';
import { CARTA_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Polvo Respirable y Sílice CV a PDF, renderizando la
 * misma hoja Excel que produce `PolvoExportService.construirWorkbook()`
 * (mismo motor y misma razón que Dosimetría/Vibración: no duplicar el mapeo
 * de datos ni el layout).
 */
/**
 * Carta apaisado, no A3 vertical: es el formato en el que el cliente emite
 * realmente esta cadena — verificado sobre su PDF firmado
 * `29.06_PRYSI-01_Operaciones Mina Acarreo_Op. Cisterna_70802.pdf`
 * (792×612 pt, una página). La hoja CEN.DS-01.1 de Polvo es apaisada
 * (relación ancho/alto ≈ 1.23 con las columnas ocultas ya descontadas), así
 * que en A3 vertical entraba ajustada por el ancho y quedaba como una franja
 * corta en medio de la página, con la mitad del papel en blanco.
 */
const PAGINA = CARTA_HORIZONTAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión", calculada desde la celda real de cada layout (`AP68:AT68` en el
 * layout "equipo"; `AJ63:AM63` en "sin equipo"). 60% superior de la fila,
 * mismo criterio que Dosimetría/Vibración. Los gabinetistas ya no firman.
 *
 * ⚠ Sin verificar visualmente contra un PDF real (no hay poppler/pdfjs en el
 * entorno — mismo límite documentado en handoffs anteriores).
 */
const ANCLAS_FIRMA = {
  equipo: {
    revision: { tl: { col: 41, row: 67 }, br: { col: 46, row: 67.6 } },
    celdaNombre: 'AP68',
  },
  sinEquipo: {
    revision: { tl: { col: 35, row: 62 }, br: { col: 39, row: 62.6 } },
    celdaNombre: 'AJ63',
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

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, anclas.revision, anclas.celdaNombre);

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
