import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { ROLES_HIBRIDABLES, rolesEfectivos } from '../../common/roles-hibridos';
import * as schema from '../../db/schema';
import { roles, usuarios } from '../../db/schema/auth';
import { programas } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { rolDbAFrontend } from './usuarios.constants';

export interface MiembroEquipo {
  id: string;
  nombre: string;
  nombres: string;
  apellidos: string;
  email: string;
  /** Rol en la nomenclatura del frontend ('lider', 'gabinete', …). */
  rol: ReturnType<typeof rolDbAFrontend>;
  /** Rol tal cual está en la tabla `roles` ('lider_proyecto', …). */
  rolDb: string;
  activo: boolean;
  hibrido: boolean;
  /** Roles con los que trabaja de hecho: el suyo + el complementario si es híbrido. */
  rolesEfectivos: string[];
  /** Solo monitoristas y gabinetistas pueden ser híbridos. */
  puedeSerHibrido: boolean;
  /** Id de quien activó el híbrido vigente (null si no es híbrido o si esa cuenta ya no existe). */
  hibridoAsignadoPor: string | null;
  /** "Apellidos, Nombres" de quien lo activó, para no resolverlo en el frontend. */
  hibridoAsignadoPorNombre: string | null;
  /** ISO del momento en que se activó el híbrido vigente. */
  hibridoAsignadoEn: string | null;
}

/**
 * Composición del equipo de un programa (Cerro Verde): quién monitorea, quién
 * gabinetea y quién hace las dos cosas. Lo consume el módulo "Equipo de
 * trabajo", visible solo para líder de proyecto y supervisor.
 */
@Injectable()
export class EquipoTrabajoService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async listar(programaCodigo?: string): Promise<MiembroEquipo[]> {
    let programaId: string | undefined;
    if (programaCodigo) {
      const [programa] = await this.db
        .select({ id: programas.id })
        .from(programas)
        .where(eq(programas.codigo, programaCodigo.trim().toUpperCase()))
        .limit(1);
      if (!programa) throw new NotFoundException(`Programa con código ${programaCodigo} no encontrado`);
      programaId = programa.id;
    }

    const filas = await this.db
      .select(EquipoTrabajoService.COLUMNAS)
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(programaId ? eq(usuarios.programaId, programaId) : undefined)
      .orderBy(usuarios.apellidos, usuarios.nombres);

    const asignadores = await this.nombresDeAsignadores(filas);
    return filas.map((f) => EquipoTrabajoService.mapear(f, asignadores));
  }

  /**
   * Nombres de quienes asignaron los híbridos, en una sola consulta.
   *
   * Se resuelve aparte en vez de con un auto-join sobre `usuarios`: el alias de
   * la propia tabla rompe la inferencia de tipos de drizzle en este esquema.
   */
  private async nombresDeAsignadores(
    filas: { hibridoAsignadoPor: string | null }[],
  ): Promise<Map<string, string>> {
    const ids = [...new Set(filas.map((f) => f.hibridoAsignadoPor).filter((v): v is string => !!v))];
    if (ids.length === 0) return new Map();

    const personas = await this.db
      .select({ id: usuarios.id, nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios)
      .where(inArray(usuarios.id, ids));

    return new Map(
      personas.map((p) => [p.id, EquipoTrabajoService.nombreCompleto(p.apellidos, p.nombres)]),
    );
  }

  /**
   * Activa o quita el modo híbrido de una persona.
   *
   * @param actorId líder/supervisor que hace el cambio — queda registrado junto
   *   con la fecha para que la lista de híbridos diga quién lo puso y cuándo.
   *   Al quitar el híbrido ambos datos se limpian: describen la asignación
   *   vigente, no un historial.
   */
  async cambiarHibrido(id: string, hibrido: boolean, actorId?: string | null): Promise<MiembroEquipo> {
    const [fila] = await this.db
      .select({ rolNombre: roles.nombre })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, id))
      .limit(1);
    if (!fila) throw new NotFoundException('Usuario no encontrado');

    if (hibrido && !ROLES_HIBRIDABLES.includes(fila.rolNombre)) {
      throw new BadRequestException(
        'El modo híbrido solo aplica a monitoristas y gabinetistas: son los dos frentes que combina.',
      );
    }

    const ahora = new Date().toISOString();
    await this.db
      .update(usuarios)
      .set({
        hibrido,
        hibridoAsignadoPor: hibrido ? (actorId ?? null) : null,
        hibridoAsignadoEn: hibrido ? ahora : null,
        updatedAt: ahora,
      })
      .where(eq(usuarios.id, id));

    const [actualizado] = await this.db
      .select(EquipoTrabajoService.COLUMNAS)
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, id))
      .limit(1);

    const asignadores = await this.nombresDeAsignadores([actualizado]);
    return EquipoTrabajoService.mapear(actualizado, asignadores);
  }

  private static readonly COLUMNAS = {
    id: usuarios.id,
    nombres: usuarios.nombres,
    apellidos: usuarios.apellidos,
    email: usuarios.email,
    activo: usuarios.activo,
    hibrido: usuarios.hibrido,
    hibridoAsignadoPor: usuarios.hibridoAsignadoPor,
    hibridoAsignadoEn: usuarios.hibridoAsignadoEn,
    rolNombre: roles.nombre,
  };

  private static nombreCompleto(apellidos?: string | null, nombres?: string | null): string {
    return [apellidos ?? '', nombres ?? ''].filter(Boolean).join(', ');
  }

  private static mapear(f: {
    id: string;
    nombres: string;
    apellidos: string;
    email: string;
    activo: boolean;
    hibrido: boolean;
    hibridoAsignadoPor: string | null;
    hibridoAsignadoEn: string | null;
    rolNombre: string;
  }, asignadores: Map<string, string>): MiembroEquipo {
    const puedeSerHibrido = ROLES_HIBRIDABLES.includes(f.rolNombre);
    // Un rol no hibridable ignora el flag aunque lo arrastre de un cambio de rol
    // posterior — así la UI no muestra un switch encendido que no hace nada.
    const hibrido = puedeSerHibrido && f.hibrido;
    return {
      id: f.id,
      nombres: f.nombres ?? '',
      apellidos: f.apellidos ?? '',
      nombre: EquipoTrabajoService.nombreCompleto(f.apellidos, f.nombres),
      email: f.email,
      rol: rolDbAFrontend(f.rolNombre),
      rolDb: f.rolNombre,
      activo: f.activo,
      hibrido,
      rolesEfectivos: rolesEfectivos(f.rolNombre, hibrido),
      puedeSerHibrido,
      // Si el flag quedó anulado por un cambio de rol, la asignación tampoco
      // aplica: se reporta como si no hubiera híbrido.
      hibridoAsignadoPor: hibrido ? f.hibridoAsignadoPor : null,
      hibridoAsignadoPorNombre:
        hibrido && f.hibridoAsignadoPor ? (asignadores.get(f.hibridoAsignadoPor) ?? null) : null,
      hibridoAsignadoEn: hibrido ? f.hibridoAsignadoEn : null,
    };
  }
}
