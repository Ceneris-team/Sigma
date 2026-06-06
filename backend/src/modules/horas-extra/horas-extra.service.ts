import { Injectable, Inject, NotFoundException, BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { eq, and, desc, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { horasExtraSolicitudes, estadoHorasExtra } from '../../db/schema/personal';
import { personal } from '../../db/schema/auth';
import { proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

const UMBRAL_COSTO_GERENCIA = 500;

@Injectable()
export class HorasExtraService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ── Listar solicitudes (con filtros) ────────────────────────────────────────

  async listar(filtros: { proyectoId?: string; personalId?: string; estado?: string }) {
    const conditions: ReturnType<typeof eq>[] = [];
    if (filtros.proyectoId) conditions.push(eq(horasExtraSolicitudes.proyectoId, filtros.proyectoId));
    if (filtros.personalId) conditions.push(eq(horasExtraSolicitudes.personalId, filtros.personalId));
    if (filtros.estado) conditions.push(eq(horasExtraSolicitudes.estado, filtros.estado as typeof estadoHorasExtra.enumValues[number]));

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    return this.db
      .select({
        id: horasExtraSolicitudes.id,
        personalId: horasExtraSolicitudes.personalId,
        personalNombre: personal.nombres,
        personalApellidos: personal.apellidos,
        personalDni: personal.dni,
        proyectoId: horasExtraSolicitudes.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        fechaTrabajo: horasExtraSolicitudes.fechaTrabajo,
        horasSolicitadas: horasExtraSolicitudes.horasSolicitadas,
        costoEstimado: horasExtraSolicitudes.costoEstimado,
        justificacion: horasExtraSolicitudes.justificacion,
        estado: horasExtraSolicitudes.estado,
        solicitadoEn: horasExtraSolicitudes.solicitadoEn,
        aprobadoJefeEn: horasExtraSolicitudes.aprobadoJefeEn,
        aprobadoJefeComentario: horasExtraSolicitudes.aprobadoJefeComentario,
        aprobadoGerenciaEn: horasExtraSolicitudes.aprobadoGerenciaEn,
        aprobadoGerenciaComentario: horasExtraSolicitudes.aprobadoGerenciaComentario,
        rechazoMotivo: horasExtraSolicitudes.rechazoMotivo,
        notificadoComercialEn: horasExtraSolicitudes.notificadoComercialEn,
      })
      .from(horasExtraSolicitudes)
      .leftJoin(personal, eq(horasExtraSolicitudes.personalId, personal.id))
      .leftJoin(proyectos, eq(horasExtraSolicitudes.proyectoId, proyectos.id))
      .where(where)
      .orderBy(desc(horasExtraSolicitudes.solicitadoEn));
  }

  async obtener(id: string) {
    const [sol] = await this.db
      .select()
      .from(horasExtraSolicitudes)
      .where(eq(horasExtraSolicitudes.id, id))
      .limit(1);
    if (!sol) throw new NotFoundException('Solicitud no encontrada');
    return sol;
  }

  // ── Crear solicitud (monitorista) ──────────────────────────────────────────

  async crear(data: {
    personalId: string;
    proyectoId: string;
    fechaTrabajo: string;
    horasSolicitadas: number;
    costoEstimado?: number | null;
    justificacion: string;
    solicitadoPor: string;
  }) {
    if (!data.solicitadoPor) {
      throw new UnauthorizedException('Usuario no autenticado.');
    }
    if (!data.justificacion || data.justificacion.trim().length < 10) {
      throw new BadRequestException('La justificación es obligatoria y debe tener al menos 10 caracteres.');
    }
    if (data.horasSolicitadas <= 0 || data.horasSolicitadas > 12) {
      throw new BadRequestException('Las horas solicitadas deben estar entre 0.1 y 12.');
    }

    const [pers] = await this.db
      .select({ id: personal.id, activo: personal.activo })
      .from(personal)
      .where(eq(personal.id, data.personalId))
      .limit(1);
    if (!pers) throw new NotFoundException('Personal no encontrado');
    if (!pers.activo) throw new BadRequestException('El personal no está activo');

    const [proy] = await this.db
      .select({ id: proyectos.id, estado: proyectos.estado })
      .from(proyectos)
      .where(eq(proyectos.id, data.proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');
    if (proy.estado === 'cerrado' || proy.estado === 'completado') {
      throw new BadRequestException(`El proyecto está en estado ${proy.estado} y no acepta horas extra.`);
    }

    const [sol] = await this.db
      .insert(horasExtraSolicitudes)
      .values({
        personalId: data.personalId,
        proyectoId: data.proyectoId,
        fechaTrabajo: data.fechaTrabajo,
        horasSolicitadas: data.horasSolicitadas.toString(),
        costoEstimado: data.costoEstimado?.toString() ?? null,
        justificacion: data.justificacion,
        solicitadoPor: data.solicitadoPor,
        estado: 'solicitada' as typeof estadoHorasExtra.enumValues[number],
      })
      .returning();

    return sol;
  }

  // ── Aprobar por jefe inmediato (primer nivel) ──────────────────────────────

  private _requiereGerencia(costoEstimado: string | null): boolean {
    if (!costoEstimado) return false;
    const costo = parseFloat(costoEstimado);
    return !Number.isNaN(costo) && costo >= UMBRAL_COSTO_GERENCIA;
  }

  async aprobarJefe(id: string, usuarioId: string, comentario: string | null) {
    const [sol] = await this.db
      .select({
        id: horasExtraSolicitudes.id,
        estado: horasExtraSolicitudes.estado,
        costoEstimado: horasExtraSolicitudes.costoEstimado,
      })
      .from(horasExtraSolicitudes)
      .where(eq(horasExtraSolicitudes.id, id))
      .limit(1);
    if (!sol) throw new NotFoundException('Solicitud no encontrada');
    if (sol.estado !== 'solicitada') {
      throw new BadRequestException(`La solicitud está en estado ${sol.estado}, no se puede aprobar por jefe.`);
    }

    const ahora = new Date().toISOString();
    const baseJefe = {
      aprobadoJefePor: usuarioId,
      aprobadoJefeEn: ahora,
      aprobadoJefeComentario: comentario ?? null,
      updatedAt: ahora,
    };

    if (!this._requiereGerencia(sol.costoEstimado)) {
      const [updated] = await this.db
        .update(horasExtraSolicitudes)
        .set({
          ...baseJefe,
          estado: 'aprobada_gerencia',
          aprobadoGerenciaPor: usuarioId,
          aprobadoGerenciaEn: ahora,
          aprobadoGerenciaComentario: 'Auto-aprobada (costo menor a S/500).',
          notificadoComercialEn: ahora,
        })
        .where(eq(horasExtraSolicitudes.id, id))
        .returning();
      return updated;
    }

    const [updated] = await this.db
      .update(horasExtraSolicitudes)
      .set({
        ...baseJefe,
        estado: 'aprobada_jefe',
      })
      .where(eq(horasExtraSolicitudes.id, id))
      .returning();

    return updated;
  }

  // ── Aprobar por gerencia (segundo nivel — solo si hay costo) ──────────────

  async aprobarGerencia(id: string, usuarioId: string, comentario: string | null) {
    const [sol] = await this.db
      .select({ id: horasExtraSolicitudes.id, estado: horasExtraSolicitudes.estado, costoEstimado: horasExtraSolicitudes.costoEstimado })
      .from(horasExtraSolicitudes)
      .where(eq(horasExtraSolicitudes.id, id))
      .limit(1);
    if (!sol) throw new NotFoundException('Solicitud no encontrada');
    if (sol.estado !== 'aprobada_jefe') {
      throw new BadRequestException(`La solicitud debe estar aprobada por jefe. Estado actual: ${sol.estado}.`);
    }

    if (!this._requiereGerencia(sol.costoEstimado)) {
      throw new BadRequestException(
        `Esta solicitud no requiere aprobación de gerencia (costo menor a S/${UMBRAL_COSTO_GERENCIA}).`,
      );
    }

    const [updated] = await this.db
      .update(horasExtraSolicitudes)
      .set({
        estado: 'aprobada_gerencia',
        aprobadoGerenciaPor: usuarioId,
        aprobadoGerenciaEn: new Date().toISOString(),
        aprobadoGerenciaComentario: comentario ?? null,
        notificadoComercialEn: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(horasExtraSolicitudes.id, id))
      .returning();
    return updated;
  }

  // ── Rechazar ───────────────────────────────────────────────────────────────

  async rechazar(id: string, usuarioId: string, motivo: string) {
    if (!motivo || motivo.trim().length < 5) {
      throw new BadRequestException('El motivo de rechazo es obligatorio y debe tener al menos 5 caracteres.');
    }
    const [sol] = await this.db
      .select({ id: horasExtraSolicitudes.id, estado: horasExtraSolicitudes.estado })
      .from(horasExtraSolicitudes)
      .where(eq(horasExtraSolicitudes.id, id))
      .limit(1);
    if (!sol) throw new NotFoundException('Solicitud no encontrada');
    if (['rechazada', 'cancelada', 'ejecutada'].includes(sol.estado)) {
      throw new BadRequestException(`La solicitud está en estado ${sol.estado} y no se puede rechazar.`);
    }
    const [updated] = await this.db
      .update(horasExtraSolicitudes)
      .set({
        estado: 'rechazada',
        rechazadoPor: usuarioId,
        rechazadoEn: new Date().toISOString(),
        rechazoMotivo: motivo,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(horasExtraSolicitudes.id, id))
      .returning();
    return updated;
  }

  // ── Cancelar (solicitante) ─────────────────────────────────────────────────

  async cancelar(id: string, usuarioId: string) {
    const [sol] = await this.db
      .select({ id: horasExtraSolicitudes.id, estado: horasExtraSolicitudes.estado, solicitadoPor: horasExtraSolicitudes.solicitadoPor })
      .from(horasExtraSolicitudes)
      .where(eq(horasExtraSolicitudes.id, id))
      .limit(1);
    if (!sol) throw new NotFoundException('Solicitud no encontrada');
    if (sol.solicitadoPor !== usuarioId) {
      throw new ForbiddenException('Solo el solicitante puede cancelar la solicitud.');
    }
    if (['ejecutada', 'cancelada', 'rechazada'].includes(sol.estado)) {
      throw new BadRequestException(`La solicitud está en estado ${sol.estado} y no se puede cancelar.`);
    }
    const [updated] = await this.db
      .update(horasExtraSolicitudes)
      .set({
        estado: 'cancelada',
        updatedAt: new Date().toISOString(),
      })
      .where(eq(horasExtraSolicitudes.id, id))
      .returning();
    return updated;
  }

  // ── Marcar como ejecutada (RRHH tras verificar asistencia) ─────────────────

  async marcarEjecutada(id: string) {
    const [sol] = await this.db
      .select({ id: horasExtraSolicitudes.id, estado: horasExtraSolicitudes.estado })
      .from(horasExtraSolicitudes)
      .where(eq(horasExtraSolicitudes.id, id))
      .limit(1);
    if (!sol) throw new NotFoundException('Solicitud no encontrada');
    if (sol.estado !== 'aprobada_gerencia') {
      throw new BadRequestException(`La solicitud debe estar aprobada_gerencia. Estado actual: ${sol.estado}.`);
    }
    const [updated] = await this.db
      .update(horasExtraSolicitudes)
      .set({
        estado: 'ejecutada',
        updatedAt: new Date().toISOString(),
      })
      .where(eq(horasExtraSolicitudes.id, id))
      .returning();
    return updated;
  }
}
