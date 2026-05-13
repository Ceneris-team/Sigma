import { Injectable } from '@nestjs/common';
import { eq, and, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { personal } from '../../db/schema/auth';
import { sedesMineras } from '../../db/schema/proyectos';
import type { QueryPersonalDto } from './dto/query-personal.dto';

@Injectable()
export class PersonalService {
  /**
   * Retorna el listado de personal activo con filtros opcionales.
   * SM-81 / SM-83: solo devuelve personal con activo = true.
   */
  async findAll(query: QueryPersonalDto) {
    const conditions = [eq(personal.activo, true)];

    // Filtro por disponibilidad
    if (query.disponibilidad) {
      conditions.push(eq(personal.disponibilidad, query.disponibilidad));
    }

    // Filtro por sede (UUID)
    if (query.sedeId) {
      conditions.push(eq(personal.sedeId, query.sedeId));
    }

    const resultado = await db
      .select({
        id:                     personal.id,
        dni:                    personal.dni,
        nombres:                personal.nombres,
        apellidos:              personal.apellidos,
        cargo:                  personal.cargo,
        disponibilidad:         personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        fechaRetornoEstimada:   personal.fechaRetornoEstimada,
        activo:                 personal.activo,
        // Sede
        sedeId:     personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(and(...conditions))
      .orderBy(personal.apellidos, personal.nombres);

    return resultado;
  }

  /** Retorna un resumen con conteo por estado de disponibilidad */
  async getResumen() {
    const todos = await db
      .select({
        disponibilidad: personal.disponibilidad,
      })
      .from(personal)
      .where(eq(personal.activo, true));

    const conteo: Record<string, number> = {};
    for (const p of todos) {
      conteo[p.disponibilidad] = (conteo[p.disponibilidad] ?? 0) + 1;
    }

    return {
      total: todos.length,
      porEstado: conteo,
    };
  }
}
