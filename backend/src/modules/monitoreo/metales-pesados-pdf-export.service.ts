import { Injectable } from '@nestjs/common';
import { MetalesPesadosExportService } from './metales-pesados-export.service';
import { A4_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Metales Pesados CV a PDF renderizando la misma hoja Excel
 * que produce `MetalesPesadosExportService.construirWorkbook()` — mismo motor y
 * misma razón que el resto de agentes CV: no duplicar el mapeo de datos ni el
 * layout. El Excel nunca lleva firma; solo el PDF.
 */

/**
 * **A4 apaisado (841.89×595.28 pt).** No es una preferencia: es lo que declara
 * el propio `pageSetup` del Excel emitido del cliente (`paperSize: 9` = A4,
 * `orientation: 'landscape'`, `fitToPage` con `printArea A1:S45`). El cliente no
 * envió un PDF de este agente, así que esa declaración es la mejor evidencia
 * disponible, y además coincide con la geometría de la hoja: **1823.3 × 1346.0
 * pt, relación 1.355**, claramente apaisada (A4 horizontal es 1.414; A3 vertical
 * daría franjas en blanco arriba y abajo — el efecto "achatado" que reportó el
 * cliente con Polvo).
 *
 * En A4 apaisado entra completa a escala 0.401 (fuentes de 10 pt → 4.0 pt), del
 * mismo orden que Vibración (4.2 pt). Si más adelante llega un PDF real de este
 * agente, medirlo con `pdf-lib` (`page.getSize()`) y ajustar solo esta constante.
 */
const PAGINA = A4_HORIZONTAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión". En este layout esa celda es `M44:S45` (0-indexado col 12..18, `br`
 * exclusivo 19; filas 43..44, `br` exclusivo 45).
 *
 * ⚠ **No se usa la fusión entera**: mide 828 × 65.3 pt y una firma estirada a
 * ese rectángulo saldría aplastada (las imágenes se estiran al ancla, no se
 * ajustan). Se toma un recuadro de **335.3 × 45.0 pt** pegado al borde izquierdo
 * de la celda —justo al lado del rótulo `K44:L45`—, que es la misma altura y una
 * proporción parecida a la que ya usan los otros cinco agentes CV (287 × 45 pt).
 * Los gabinetistas ya no firman.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (no hay poppler/pdfjs en el
 * entorno — límite ya documentado en handoffs anteriores). Lo que sí se
 * comprueba es que la imagen no salga degenerada (ver verificación con pdf-lib).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 12, row: 43 },
  br: { col: 15, row: 44.481 },
};

@Injectable()
export class MetalesPesadosPdfExportService {
  constructor(
    private readonly exportService: MetalesPesadosExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'M44');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
