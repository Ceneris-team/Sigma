import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import { existsSync, readFileSync } from 'fs';
import { extname, join } from 'path';
import * as schema from '../../db/schema';
import { historialFicha } from '../../db/schema/monitoreo';
import { roles, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/**
 * Estampa, **solo en el PDF** (nunca en el Excel — el cliente pidió el Excel sin
 * ninguna firma), la firma de quien corresponda según la última acción
 * registrada en `historial_ficha` para esa ficha — no de quien está
 * exportando en ese momento.
 *
 * Se aplica sobre el `Workbook` ya construido, ANTES de pasarlo a
 * `HojaExcelPdfService`. Como `construirWorkbook()` genera un workbook nuevo
 * en cada request (no hay caché compartida), mutar aquí no afecta al export a
 * Excel de una request distinta.
 */
@Injectable()
export class FirmaAprobadorService {
  private readonly logger = new Logger(FirmaAprobadorService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  /** Firma del gabinetista que aprobó la ficha (última acción `aprobada`),
   *  sobre "Supervisor Responsable". */
  async estamparFirmaSupervisor(wb: ExcelJS.Workbook, fichaId: string, ancla: Ancla): Promise<void> {
    await this.estampar(wb, fichaId, 'aprobada', ['gabinete'], ancla);
  }

  /** Firma del administrador de contrato que confirmó la ficha (última acción
   *  `firmada`), sobre "Responsable de la revisión". Solo estampa si él la
   *  seleccionó explícitamente — nunca por defecto. */
  async estamparFirmaRevision(wb: ExcelJS.Workbook, fichaId: string, ancla: Ancla): Promise<void> {
    await this.estampar(wb, fichaId, 'firmada', ['administrador_contrato'], ancla);
  }

  private async estampar(
    wb: ExcelJS.Workbook,
    fichaId: string,
    accion: string,
    rolesPermitidos: string[],
    ancla: Ancla,
  ): Promise<void> {
    try {
      const [ultima] = await this.db
        .select({ usuarioId: historialFicha.usuarioId })
        .from(historialFicha)
        .where(and(eq(historialFicha.fichaId, fichaId), eq(historialFicha.accion, accion)))
        .orderBy(desc(historialFicha.fecha))
        .limit(1);
      if (!ultima?.usuarioId) return;

      const [firmante] = await this.db
        .select({ firmaImagenUrl: usuarios.firmaImagenUrl, rolNombre: roles.nombre })
        .from(usuarios)
        .innerJoin(roles, eq(usuarios.rolId, roles.id))
        .where(eq(usuarios.id, ultima.usuarioId))
        .limit(1);
      if (!firmante?.firmaImagenUrl || !rolesPermitidos.includes(firmante.rolNombre)) {
        return;
      }

      const abs = join(process.cwd(), firmante.firmaImagenUrl.replace(/^\//, ''));
      if (!existsSync(abs)) return;

      const ext = extname(abs).toLowerCase().replace('.', '');
      const extension = ext === 'jpg' || ext === 'jpeg' ? 'jpeg' : 'png';
      const imageId = wb.addImage({ buffer: readFileSync(abs) as any, extension: extension as any });
      wb.worksheets[0].addImage(imageId, { tl: ancla.tl as any, br: ancla.br as any });
    } catch (e) {
      // La firma es un plus visual del PDF, no debe romper la exportación.
      this.logger.warn(`No se pudo estampar firma (${accion}) en ficha ${fichaId}: ${e}`);
    }
  }
}
