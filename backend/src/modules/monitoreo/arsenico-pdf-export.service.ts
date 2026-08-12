import { Injectable } from '@nestjs/common';
import { ArsenicoExportService } from './arsenico-export.service';
import { CARTA_HORIZONTAL, HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Arsénico CV a PDF renderizando la misma hoja Excel que
 * produce `ArsenicoExportService.construirWorkbook()` — mismo motor y misma
 * razón que Dosimetría/Vibración/Polvo: no duplicar el mapeo de datos ni el
 * layout. El Excel nunca lleva firma; solo el PDF.
 */
/**
 * Carta apaisado (792×612 pt), igual que Polvo. El cliente no envió un PDF
 * emitido de Arsénico, así que el tamaño se dedujo de la geometría de su propia
 * hoja, medida con la fórmula del motor (`(floor(width*7)+5)*0.75`, la real de
 * Excel) y con las columnas ocultas ya descontadas: **1581.0 × 1541.6 pt,
 * relación 1.026** — prácticamente la misma que la de Polvo sin-equipo (1.035),
 * que el cliente sí emite en carta apaisado (verificado sobre
 * `29.06_PRYSI-01_..._70802.pdf`). Entra completa a escala 0.371, ajustada por
 * el alto (74% × 93% del papel), exactamente el mismo comportamiento que la
 * cadena de Polvo que el cliente ya da por buena. Confirmado con el usuario
 * antes de fijarlo; si más adelante llega un PDF real de Arsénico, medirlo con
 * `pdf-lib` (`page.getSize()`) y ajustar solo esta constante.
 */
const PAGINA = CARTA_HORIZONTAL;

/**
 * Ancla de la firma del administrador de contrato sobre "Responsable de la
 * revisión" (`AK63:AN63` en la plantilla, 0-indexado col 36..39). Se ocupa el
 * 60% superior de la fila 63 (75.2 pt de alto, pensada para firma + nombre),
 * mismo criterio que Dosimetría/Vibración/Polvo. Los gabinetistas ya no firman.
 *
 * ⚠ Sin verificar visualmente contra un PDF abierto (no hay poppler/pdfjs en el
 * entorno — límite ya documentado en handoffs anteriores). Lo que sí se
 * comprueba es que la imagen no salga degenerada (ver verificación con pdf-lib).
 */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 36, row: 62 },
  br: { col: 40, row: 62.6 },
};

@Injectable()
export class ArsenicoPdfExportService {
  constructor(
    private readonly exportService: ArsenicoExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);

    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AK63');

    const buffer = await this.hojaPdf.renderizar(wb, PAGINA);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
