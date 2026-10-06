import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { eq, and, desc, sql, gte, lte, inArray, isNull } from 'drizzle-orm';
import * as schema from '../../db/schema';
import { ausencias } from '../../db/schema/personal';
import { usuarios, personal } from '../../db/schema/auth';
import {
  clientes,
  sedesMineras,
  proyectos,
  proyectoPersonal,
  cronogramaDias,
  cronogramaBloques,
} from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

@Injectable()
export class AusenciasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ─── Saldo de vacaciones e historial ────────────────────────────────────────

  async getSaldoVacaciones(personalId: string) {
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
        proyectoCodigo: proyectos.codigo,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
        clienteNombre: clientes.razonSocial,
        proyectoSedeNombre: sedesMineras.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          inArray(proyectos.estado, ['activo', 'en_planificacion', 'reprogramado']),
        ),
      )
      .orderBy(desc(proyectos.fechaInicio));
  }

  // ─── Bloques traslado / inducción de proyectos asignados (calendario personal) ─

  async getBloquesCronogramaPorPersonal(personalId: string) {
    const asignaciones = await this.db
      .select({ proyectoId: proyectoPersonal.proyectoId })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          inArray(proyectos.estado, ['activo', 'en_planificacion', 'reprogramado']),
        ),
      );

    const proyectoIds = [...new Set(asignaciones.map((a) => a.proyectoId))];
    if (proyectoIds.length === 0) return [];

    const filas = await this.db
      .select({
        tipoBloque: cronogramaBloques.tipoBloque,
        fechaInicio: cronogramaBloques.fechaInicio,
        fechaFin: cronogramaBloques.fechaFin,
        proyectoId: cronogramaBloques.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
      })
      .from(cronogramaBloques)
      .innerJoin(proyectos, eq(cronogramaBloques.proyectoId, proyectos.id))
      .where(
        and(
          inArray(cronogramaBloques.proyectoId, proyectoIds),
          inArray(cronogramaBloques.tipoBloque, ['traslado', 'induccion']),
        ),
      )
      .orderBy(cronogramaBloques.fechaInicio);

    return filas.map((f) => ({
      tipo: f.tipoBloque as 'traslado' | 'induccion',
      fechaInicio: f.fechaInicio,
      fechaFin: f.fechaFin,
      proyectoId: f.proyectoId,
      proyectoNombre: f.proyectoNombre,
      proyectoCodigo: f.proyectoCodigo,
    }));
  }
}
