import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { eq, desc, and, ilike } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, proyectos } from '../../db/schema/proyectos';
import { equipos } from '../../db/schema/equipos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { CrearFichaDto } from './dto/crear-ficha.dto';

@Injectable()
export class MonitoreoService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async listarAgentes() {
    return this.db
      .select({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
        descripcion: agentesMonitoreo.descripcion,
        metaPuntosPorDia: agentesMonitoreo.metaPuntosPorDia,
      })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.activo, true))
      .orderBy(agentesMonitoreo.nombre);
  }

  async buscarEquipos(query?: string) {
    const baseQuery = this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        modelo: equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
      })
      .from(equipos)
      .where(eq(equipos.activo, true))
      .orderBy(equipos.numeroSerie)
      .limit(50);

    if (query) {
      return this.db
        .select({
          id: equipos.id,
          numeroSerie: equipos.numeroSerie,
          marca: equipos.marca,
          modelo: equipos.nombreModelo,
          estadoCalibracion: equipos.estadoCalibracion,
          fechaProximaCalibracion: equipos.fechaProximaCalibracion,
        })
        .from(equipos)
        .where(and(eq(equipos.activo, true), ilike(equipos.numeroSerie, `%${query}%`)))
        .orderBy(equipos.numeroSerie)
        .limit(50);
    }

    return baseQuery;
  }

  async buscarPersonalPorDni(dni: string) {
    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(and(eq(personal.activo, true), eq(personal.dni, dni)))
      .limit(1);

    if (!rows.length) throw new NotFoundException('Personal no encontrado con ese DNI');
    return rows[0];
  }

  async listarProyectos() {
    return this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
      })
      .from(proyectos)
      .orderBy(proyectos.nombre);
  }

  async crearFicha(dto: CrearFichaDto, usuarioId?: string) {
    const [ficha] = await this.db
      .insert(fichasMonitoreo)
      .values({
        proyectoId: dto.proyectoId,
        personalId: dto.personalId,
        equipoId: dto.equipoId,
        agenteId: dto.agenteId,
        fechaCampo: dto.fechaCampo,
        horaInicio: dto.horaInicio,
        horaFin: dto.horaFin,
        dniEvaluado: dto.dniEvaluado,
        nombreEvaluado: dto.nombreEvaluado,
        puestoEvaluado: dto.puestoEvaluado ?? null,
        areaEvaluado: dto.areaEvaluado ?? null,
        valorMin: dto.valorMin?.toString() ?? null,
        valorMax: dto.valorMax?.toString() ?? null,
        valorPico: dto.valorPico?.toString() ?? null,
        valorTwa: dto.valorTwa?.toString() ?? null,
        unidad: dto.unidad,
        limitePermisible: dto.limitePermisible?.toString() ?? null,
        superaLimite: dto.superaLimite ?? false,
        puntoMonitoreo: dto.puntoMonitoreo ?? null,
        pendienteOffline: dto.pendienteOffline ?? false,
        notasCampo: dto.notasCampo ?? null,
        creadoPor: usuarioId ?? null,
        estado: 'borrador',
      })
      .returning();

    return ficha;
  }

  async listarFichas(proyectoId?: string) {
    if (proyectoId) {
      return this.db
        .select()
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.proyectoId, proyectoId))
        .orderBy(desc(fichasMonitoreo.createdAt))
        .limit(100);
    }

    return this.db
      .select()
      .from(fichasMonitoreo)
      .orderBy(desc(fichasMonitoreo.createdAt))
      .limit(100);
  }

  async obtenerFicha(id: string) {
    const rows = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, id))
      .limit(1);

    if (!rows.length) throw new NotFoundException('Ficha no encontrada');
    return rows[0];
  }

  async sincronizarOffline(fichas: CrearFichaDto[], usuarioId?: string) {
    const results: Awaited<ReturnType<typeof this.crearFicha>>[] = [];
    for (const dto of fichas) {
      const ficha = await this.crearFicha(dto, usuarioId);
      results.push(ficha);
    }
    return { sincronizadas: results.length, fichas: results };
  }
}
