import { filtroPrograma } from '../../common/programa-contexto';
import { optionalUploadPath } from '../../common/upload-path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import { existsSync, readFileSync } from 'fs';
import { extname } from 'path';
import sharp from 'sharp';
import * as schema from '../../db/schema';
import { historialFicha } from '../../db/schema/monitoreo';
import { roles, usuarioProgramaRol, usuarios } from '../../db/schema/auth';
import { ROLES_FIRMA_FINAL } from '../../db/rbac-catalogo';
import { DB } from '../../db/tokens';
import { anclaNativa, anclaProporcional, cajaDeFirma } from './ancla-imagen.util';

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/**
 * Estampa, **solo en el PDF** (nunca en el Excel — el cliente pidió el Excel sin
 * ninguna firma), la firma del aprobador firmante según la última acción
 * registrada en `historial_ficha` para esa ficha — no de quien está
 * exportando en ese momento. Los gabinetistas ya no firman (decisión del
 * cliente: solo el aprobador firmante pone su firma en la cadena).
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

  /**
   * Firma del aprobador firmante que confirmó la ficha (última acción
   * `firmada`), sobre "Responsable de la revisión". Solo estampa si él la
   * seleccionó explícitamente — nunca por defecto.
   *
   * `celdaNombre` es la celda donde el export ya escribió el nombre elegido
   * del catálogo "Responsable de la revisión" (p. ej. `BA78` en Dosimetría).
   * La firma subida por el aprobador firmante ya trae su nombre,
   * título y colegiatura integrados en la propia imagen (decisión del
   * cliente), así que si la firma se estampa, ese texto se limpia para no
   * mostrar un nombre de catálogo distinto tachado por la firma encima.
   */
  async estamparFirmaRevision(
    wb: ExcelJS.Workbook,
    fichaId: string,
    ancla: Ancla,
    celdaNombre?: string,
  ): Promise<void> {
    await this.estampar(wb, fichaId, 'firmada', ROLES_FIRMA_FINAL, ancla, celdaNombre);
  }

  private async estampar(
    wb: ExcelJS.Workbook,
    fichaId: string,
    accion: string,
    rolesPermitidos: readonly string[],
    ancla: Ancla,
    celdaNombre?: string,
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
        .where(and(eq(usuarios.id, ultima.usuarioId), eq(usuarios.activo, true)))
        .limit(1);
      if (!firmante?.firmaImagenUrl) return;
      // El rol puede ser el global o el de una membresía por programa
      // (usuario_programa_rol): el aprobador firmante se asigna por programa.
      const membresias = await this.db
        .select({ rolNombre: roles.nombre })
        .from(usuarioProgramaRol)
        .innerJoin(roles, eq(usuarioProgramaRol.rolId, roles.id))
        .where(and(
          eq(usuarioProgramaRol.usuarioId, ultima.usuarioId),
          eq(usuarioProgramaRol.activo, true),
          filtroPrograma(usuarioProgramaRol.programaId),
        ));
      if (!membresias.length) return;
      const rolesFirmante = [firmante.rolNombre, ...membresias.map((m) => m.rolNombre)];
      if (!rolesFirmante.some((r) => rolesPermitidos.includes(r))) return;

      const abs = optionalUploadPath(firmante.firmaImagenUrl);
      if (!existsSync(abs)) return;

      const ext = extname(abs).toLowerCase().replace('.', '');
      const extension = ext === 'jpg' || ext === 'jpeg' ? 'jpeg' : 'png';
      const contenido = readFileSync(abs);
      const imageId = wb.addImage({ buffer: contenido as any, extension: extension as any });
      const hoja = wb.worksheets[0];

      // El ancla de cada agente define el HUECO disponible, no el tamaño final:
      // un ancla de dos celdas estira la imagen y deforma cualquier firma cuya
      // proporción no calce con la del recuadro (ver `anclaProporcional`). Se
      // mide la firma real y se encoge el ancla para conservar su relación de
      // aspecto, centrada en ese hueco.
      const anclaFinal = await this.anclaAjustadaAFirma(hoja, ancla, contenido);

      // `anclaNativa` porque las anclas de firma llevan fracción de fila (se
      // ocupa el 60% superior de la celda de responsables): sin convertir a EMU,
      // ExcelJS la guarda en su unidad propia y la firma cae más arriba de lo
      // pedido. Ver el comentario largo de `ancla-imagen.util.ts`.
      hoja.addImage(imageId, anclaNativa(hoja, anclaFinal) as any);
      if (celdaNombre) {
        hoja.getCell(celdaNombre).value = null;
      }
    } catch (e) {
      // La firma es un plus visual del PDF, no debe romper la exportación.
      this.logger.warn(`No se pudo estampar firma (${accion}) en ficha ${fichaId}: ${e}`);
    }
  }

  /**
   * Ancla encogida a la proporción real de la firma. Si no se pueden leer las
   * dimensiones (formato raro, archivo corrupto), devuelve el ancla original:
   * una firma estirada sigue siendo mejor que un PDF sin firma.
   */
  private async anclaAjustadaAFirma(
    hoja: ExcelJS.Worksheet,
    ancla: Ancla,
    contenido: Buffer,
  ): Promise<Ancla> {
    try {
      const { width, height } = await sharp(contenido).metadata();
      if (!width || !height) return ancla;
      // `cajaDeFirma` amplía el hueco a la celda combinada completa; sin eso la
      // firma sale correcta de forma pero diminuta (el alto recortado del ancla
      // original manda sobre el tamaño final).
      return anclaProporcional(hoja, cajaDeFirma(hoja, ancla), width, height);
    } catch (e) {
      this.logger.warn(`No se pudieron leer las dimensiones de la firma, se usa el ancla original: ${e}`);
      return ancla;
    }
  }
}
