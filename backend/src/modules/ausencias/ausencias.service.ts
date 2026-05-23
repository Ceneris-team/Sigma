import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { eq, and, desc, sql, gte, lte } from 'drizzle-orm';
import * as schema from '../../db/schema';
import { ausencias } from '../../db/schema/personal';
import { usuarios, personal } from '../../db/schema/auth';
import { proyectos, proyectoPersonal } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { CrearAusenciaDto } from './dto/crear-ausencia.dto';

@Injectable()
export class AusenciasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ─── Crear ausencia (HU-44) ─────────────────────────────────────────────────

  async crear(dto: CrearAusenciaDto, usuarioId: string) {
    // Validar que el personal existe y está activo
    const [trabajador] = await this.db
      .select({ id: personal.id, nombres: personal.nombres, apellidos: personal.apellidos })
      .from(personal)
      .where(and(eq(personal.id, dto.personalId), eq(personal.activo, true)))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Trabajador con ID ${dto.personalId} no encontrado o inactivo.`);
    }

    // Validar rango de fechas
    const inicio = new Date(dto.fechaInicio + 'T00:00:00');
    const fin = new Date(dto.fechaFin + 'T00:00:00');
    if (fin < inicio) {
      throw new BadRequestException('La fecha de fin debe ser mayor o igual a la fecha de inicio.');
    }

    // Verificar conflictos con ausencias existentes en estado bloqueante
    const [conflicto] = await this.db
      .select({ id: ausencias.id, tipo: ausencias.tipo, estado: ausencias.estado })
      .from(ausencias)
      .where(
        and(
          eq(ausencias.personalId, dto.personalId),
          eq(ausencias.estado, 'aprobada'),
          lte(ausencias.fechaInicio, dto.fechaFin),
          gte(ausencias.fechaFin, dto.fechaInicio),
        ),
      )
      .limit(1);

    if (conflicto) {
      throw new BadRequestException(
        `El trabajador ya tiene una ausencia aprobada (${conflicto.tipo}) en ese rango de fechas.`,
      );
    }

    // Insertar la ausencia con estado inicial "pendiente"
    const [ausencia] = await this.db
      .insert(ausencias)
      .values({
        personalId: dto.personalId,
        tipo: dto.tipo,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        motivo: dto.motivo ?? null,
        estado: 'pendiente',
        solicitadoPor: usuarioId,
        fuente: 'manual',
      })
      .returning();

    return {
      id: ausencia.id,
      mensaje: 'Ausencia registrada correctamente. Queda en estado Pendiente hasta aprobación.',
    };
  }

  // ─── Saldo de vacaciones e historial ────────────────────────────────────────

  async getSaldoVacaciones(personalId: string) {
    // Verificar que el personal existe
    const [trabajador] = await this.db
      .select({
        id: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        saldoVacaciones: personal.saldoVacaciones,
      })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Trabajador con ID ${personalId} no encontrado.`);
    }

    // Obtener historial de vacaciones aprobadas
    const historial = await this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
        aprobadoPorNombre: sql<string>`COALESCE(${usuarios.nombres} || ' ' || ${usuarios.apellidos}, 'Sistema')`,
        aprobadoEn: ausencias.aprobadoRrhhEn,
        dias: sql<number>`EXTRACT(DAY FROM (${ausencias.fechaFin}::timestamp - ${ausencias.fechaInicio}::timestamp)) + 1`,
      })
      .from(ausencias)
      .leftJoin(usuarios, eq(ausencias.aprobadoRrhhPor, usuarios.id))
      .where(
        and(
          eq(ausencias.personalId, personalId),
          eq(ausencias.tipo, 'vacaciones'),
          eq(ausencias.estado, 'aprobada'),
        ),
      )
      .orderBy(desc(ausencias.fechaInicio));

    return {
      personalId: trabajador.id,
      nombre: `${trabajador.nombres} ${trabajador.apellidos}`,
      saldoVacaciones: trabajador.saldoVacaciones,
      historialVacaciones: historial,
    };
  }

  // ─── Obtener ausencias de un trabajador para calendario ─────────────────────

  async getAusenciasPorPersonal(personalId: string, desde?: string, hasta?: string) {
    const condiciones = [eq(ausencias.personalId, personalId)];

    if (desde) condiciones.push(gte(ausencias.fechaFin, desde));
    if (hasta) condiciones.push(lte(ausencias.fechaInicio, hasta));

    return this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        estado: ausencias.estado,
        motivo: ausencias.motivo,
        documentoRespaldoUrl: ausencias.documentoRespaldoUrl,
        documentoRespaldoNombre: ausencias.documentoRespaldoNombre,
        fuente: ausencias.fuente, // HU-10
      })
      .from(ausencias)
      .where(and(...condiciones))
      .orderBy(desc(ausencias.fechaInicio));
  }

  // ─── Obtener asignaciones de proyectos para calendario ──────────────────────

  async getAsignacionesPorPersonal(personalId: string) {
    return this.db
      .select({
        id: proyectoPersonal.id,
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          eq(proyectos.estado, 'activo'),
        ),
      )
      .orderBy(desc(proyectos.fechaInicio));
  }
}
