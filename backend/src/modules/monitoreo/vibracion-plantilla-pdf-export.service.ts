import { Injectable } from '@nestjs/common';
import { HojaExcelPdfService } from './hoja-excel-pdf.service';
import { VibracionPlantillaExportService } from './vibracion-plantilla-export.service';
import { FirmaAprobadorService } from './firma-aprobador.service';

/**
 * Exporta la cadena de Vibración de plantilla Excel (Cuerpo Completo y Mano-Brazo comparten formato)
 * a PDF, renderizando la **misma hoja Excel** que produce
 * `VibracionPlantillaExportService.construirWorkbook()` con el motor común
 * `HojaExcelPdfService`. Mismo enfoque que Dosimetría: el PDF no duplica el mapeo de
 * datos ni el layout, así que sigue solo a `templates/cadena-vibracion-plantilla.xlsx`.
 *
 * La hoja CEN.VB-01 es casi cuadrada (2012x2046 pt). Un tamaño de papel fijo
 * (`A3_HORIZONTAL`, 1190x842) no tiene ni de cerca esa proporción: al ajustar
 * por el lado más restrictivo (el alto), el ancho quedaba muy subutilizado y
 * el contenido —logo, fotos, todo— salía centrado en una franja angosta con
 * grandes bandas en blanco a los costados (reportado por el cliente, visible
 * comparándolo contra Dosimetría). Mismo defecto de raíz que tenían
 * Iluminación y Sonometría antes del 2026-08-20, y mismo fix: medir la página
 * del contenido real en vez de forzar un papel estándar.
 */

/** Firma del administrador de contrato sobre "Responsable de la Revisión"
 *  (`AR53:AZ53`, misma fila). Si hay firma estampada, se superpone al nombre
 *  y `celdaNombre` (más abajo) borra el texto para que no se encimen. */
const ANCLA_FIRMA_REVISION = {
  tl: { col: 43, row: 52 },
  br: { col: 52, row: 52.45 },
};

@Injectable()
export class VibracionPlantillaPdfExportService {
  constructor(
    private readonly exportService: VibracionPlantillaExportService,
    private readonly hojaPdf: HojaExcelPdfService,
    private readonly firmaAprobador: FirmaAprobadorService,
  ) {}

  async generarPdf(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.exportService.construirWorkbook(fichaId);
    await this.firmaAprobador.estamparFirmaRevision(wb, fichaId, ANCLA_FIRMA_REVISION, 'AR53');
    const pagina = this.hojaPdf.medirTamanoAjustado(wb);
    const buffer = await this.hojaPdf.renderizar(wb, pagina);
    return { buffer, nombreArchivo: `${nombreBase}.pdf` };
  }
}
