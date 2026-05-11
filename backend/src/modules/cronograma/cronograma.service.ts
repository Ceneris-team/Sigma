import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { addDays, format, parseISO, isBefore } from 'date-fns';
import { db } from '../../db/client';
import {
  proyectos,
  sedesMineras,
  cronogramaBloques,
} from '../../db/schema';
import { eq, and } from 'drizzle-orm';
import { ActivarCronogramaDto } from './dto/activar-cronograma.dto';
import { PreviewBloquesQueryDto } from './dto/preview-bloques-query.dto';
import {
  BloqueProyectado,
  CronogramaActivadoResponse,
  PreviewBloquesResponse,
  TipoBloque,
} from './interfaces/cronograma.interfaces';

@Injectable()
export class CronogramaService {

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS
  // ─────────────────────────────────────────────────────────────────────────────

  private toDateStr(date: Date): string {
    return format(date, 'yyyy-MM-dd');
  }

  private calcularAlertaFacturacion(fechaFin: string): boolean {
    // Alerta si fecha_fin SUPERA el 7 de diciembre (desde el 8 en adelante).
    const [, month, day] = fechaFin.split('-').map(Number);
    if (month < 12) return false;
    return day > 7;
  }

  private calcularBloques(
    fechaInicioStr: string,
    fechaFinStr: string,
    diasTraslado: number,
    diasInduccion: number,
  ): BloqueProyectado[] {
    const bloques: BloqueProyectado[] = [];
    let cursor = parseISO(fechaInicioStr);
    const fechaFin = parseISO(fechaFinStr);
    let orden = 1;

    // ── Bloque TRASLADO ───────────────────────────────────────────────────────
    if (diasTraslado > 0) {
      const inicio = cursor;
      const fin = addDays(cursor, diasTraslado - 1);
      bloques.push({
        tipo_bloque: 'traslado',
        fecha_inicio: this.toDateStr(inicio),
        fecha_fin: this.toDateStr(fin),
        orden: orden++,
        duracion_dias: diasTraslado,
      });
      cursor = addDays(fin, 1);
    }

    // ── Bloque INDUCCIÓN ──────────────────────────────────────────────────────
    if (diasInduccion > 0) {
      const inicio = cursor;
      const fin = addDays(cursor, diasInduccion - 1);
      bloques.push({
        tipo_bloque: 'induccion',
        fecha_inicio: this.toDateStr(inicio),
        fecha_fin: this.toDateStr(fin),
        orden: orden++,
        duracion_dias: diasInduccion,
      });
      cursor = addDays(fin, 1);
    }

    // ── Bloque CAMPO ──────────────────────────────────────────────────────────
    if (cursor > fechaFin) {
      throw new BadRequestException(
        'El rango de fechas del proyecto es insuficiente. Los días de traslado e ' +
        `inducción de esta sede (${diasTraslado + diasInduccion} días) ocupan todo el rango. ` +
        'Por favor extiende la fecha de fin del proyecto.',
      );
    }

    const duracionCampo =
      Math.round((fechaFin.getTime() - cursor.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    bloques.push({
      tipo_bloque: 'campo',
      fecha_inicio: this.toDateStr(cursor),
      fecha_fin: this.toDateStr(fechaFin),
      orden,
      duracion_dias: duracionCampo,
    });

    return bloques;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Preview (sin persistir)
  // ─────────────────────────────────────────────────────────────────────────────

  async previewBloques(query: PreviewBloquesQueryDto): Promise<PreviewBloquesResponse> {
    const [sede] = await db
      .select()
      .from(sedesMineras)
      .where(
        and(
          eq(sedesMineras.id, query.sede_id),
          eq(sedesMineras.activa, true),
        ),
      )
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        `Sede minera con id ${query.sede_id} no encontrada o inactiva.`,
      );
    }

    const bloques = this.calcularBloques(
      query.fecha_inicio,
      query.fecha_fin,
      sede.diasTraslado,
      sede.diasInduccion,
    );

    const alerta = this.calcularAlertaFacturacion(query.fecha_fin);

    return {
      sede: {
        id: sede.id,
        nombre: sede.nombre,
        dias_traslado: sede.diasTraslado,
        dias_induccion: sede.diasInduccion,
      },
      bloques,
      fecha_fin_calculada: query.fecha_fin,
      alerta_facturacion: alerta,
      alerta_facturacion_mensaje: alerta
        ? 'Advertencia: el cierre del proyecto supera la primera semana de diciembre. Riesgo para la facturación anual.'
        : null,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Activar cronograma (persiste bloques)
  // ─────────────────────────────────────────────────────────────────────────────

  async activarCronograma(
    proyectoId: string,
    dto: ActivarCronogramaDto,
    usuarioId: string,
  ): Promise<CronogramaActivadoResponse> {
    // 1. Verificar que el proyecto existe
    const [proyecto] = await db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con id ${proyectoId} no encontrado.`);
    }

    // 2. Verificar que no tenga bloques ya generados (idempotencia)
    const bloquesExistentes = await db
      .select({ id: cronogramaBloques.id })
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .limit(1);

    if (bloquesExistentes.length > 0) {
      throw new ConflictException(
        'Este proyecto ya tiene un cronograma activado. ' +
        'Para modificarlo usa el flujo de reprogramación.',
      );
    }

    // 3. Obtener sede
    const [sede] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, proyecto.sedeMineraId))
      .limit(1);

    if (!sede) {
      throw new NotFoundException('La sede asociada al proyecto no fue encontrada.');
    }

    // 4. Validar fechas
    if (isBefore(parseISO(dto.fecha_fin), parseISO(dto.fecha_inicio))) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    // 5. Calcular bloques
    const bloques = this.calcularBloques(
      dto.fecha_inicio,
      dto.fecha_fin,
      sede.diasTraslado,
      sede.diasInduccion,
    );

    const alerta = this.calcularAlertaFacturacion(dto.fecha_fin);

    // 6. Persistir: actualizar proyecto + insertar bloques
    await db.transaction(async (tx) => {
      await tx
        .update(proyectos)
        .set({
          fechaInicio: dto.fecha_inicio,
          fechaFin: dto.fecha_fin,
          estado: 'activo',
          sustentoDocUrl: dto.sustento_doc_url,
          sustentoDocNombre: dto.sustento_doc_nombre,
          alertaFacturacion: alerta,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyectoId));

      await tx.insert(cronogramaBloques).values(
        bloques.map((b) => ({
          proyectoId,
          tipoBloque: b.tipo_bloque,
          fechaInicio: b.fecha_inicio,
          fechaFin: b.fecha_fin,
          orden: b.orden,
        })),
      );
    });

    // 7. Releer proyecto actualizado
    const [proyectoActualizado] = await db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    return {
      proyecto: {
        id: proyectoActualizado.id,
        nombre: proyectoActualizado.nombre,
        estado: proyectoActualizado.estado,
        fecha_inicio: proyectoActualizado.fechaInicio,
        fecha_fin: proyectoActualizado.fechaFin,
        alerta_facturacion: proyectoActualizado.alertaFacturacion ?? false,
        sustento_doc_url: proyectoActualizado.sustentoDocUrl ?? '',
        sustento_doc_nombre: proyectoActualizado.sustentoDocNombre ?? '',
      },
      bloques,
      alerta_facturacion_mensaje: alerta
        ? 'Advertencia: el cierre del proyecto supera la primera semana de diciembre. Riesgo para la facturación anual.'
        : null,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Obtener bloques persistidos
  // ─────────────────────────────────────────────────────────────────────────────

  async getBloquesByProyecto(proyectoId: string): Promise<BloqueProyectado[]> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto ${proyectoId} no encontrado.`);
    }

    const bloques = await db
      .select()
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .orderBy(cronogramaBloques.orden);

    return bloques.map((b) => ({
      tipo_bloque: b.tipoBloque as TipoBloque,
      fecha_inicio: b.fechaInicio,
      fecha_fin: b.fechaFin,
      orden: b.orden,
      duracion_dias:
        Math.round(
          (parseISO(b.fechaFin).getTime() - parseISO(b.fechaInicio).getTime()) /
          (1000 * 60 * 60 * 24),
        ) + 1,
    }));
  }
}