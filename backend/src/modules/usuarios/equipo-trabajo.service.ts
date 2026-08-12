import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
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

    return filas.map(EquipoTrabajoService.mapear);
  }

  async cambiarHibrido(id: string, hibrido: boolean): Promise<MiembroEquipo> {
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

    await this.db
      .update(usuarios)
      .set({ hibrido, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, id));

    const [actualizado] = await this.db
      .select(EquipoTrabajoService.COLUMNAS)
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, id))
      .limit(1);

    return EquipoTrabajoService.mapear(actualizado);
  }

  private static readonly COLUMNAS = {
    id: usuarios.id,
    nombres: usuarios.nombres,
    apellidos: usuarios.apellidos,
    email: usuarios.email,
    activo: usuarios.activo,
    hibrido: usuarios.hibrido,
    rolNombre: roles.nombre,
  };

  private static mapear(f: {
    id: string;
    nombres: string;
    apellidos: string;
    email: string;
    activo: boolean;
    hibrido: boolean;
    rolNombre: string;
  }): MiembroEquipo {
    const puedeSerHibrido = ROLES_HIBRIDABLES.includes(f.rolNombre);
    // Un rol no hibridable ignora el flag aunque lo arrastre de un cambio de rol
    // posterior — así la UI no muestra un switch encendido que no hace nada.
    const hibrido = puedeSerHibrido && f.hibrido;
    return {
      id: f.id,
      nombres: f.nombres ?? '',
      apellidos: f.apellidos ?? '',
      nombre: [f.apellidos ?? '', f.nombres ?? ''].filter(Boolean).join(', '),
      email: f.email,
      rol: rolDbAFrontend(f.rolNombre),
      rolDb: f.rolNombre,
      activo: f.activo,
      hibrido,
      rolesEfectivos: rolesEfectivos(f.rolNombre, hibrido),
      puedeSerHibrido,
    };
  }
}
