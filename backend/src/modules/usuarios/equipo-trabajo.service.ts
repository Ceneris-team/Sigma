import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { codigoProgramaEfectivo, filtroPrograma } from '../../common/programa-contexto';
import { and, eq, inArray, lte } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { ROLES_HIBRIDABLES, rolesEfectivos } from '../../common/roles-hibridos';
import * as schema from '../../db/schema';
import { roles, usuarios } from '../../db/schema/auth';
import { programas } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { UnidadDuracionHibrido } from './dto/cambiar-hibrido.dto';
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
  /** Rol con el que trabaja de hecho ahora mismo: "gabinete" mientras el
   *  híbrido está activo (solo aplica a monitoristas), o el suyo si no. */
  rolesEfectivos: string[];
  /** Solo un monitorista puede pasar a híbrido (temporalmente a gabinete);
   *  un gabinetista no se reasigna a monitorista por esta vía. */
  puedeSerHibrido: boolean;
  /** Id de quien activó el híbrido vigente (null si no es híbrido o si esa cuenta ya no existe). */
  hibridoAsignadoPor: string | null;
  /** "Apellidos, Nombres" de quien lo activó, para no resolverlo en el frontend. */
  hibridoAsignadoPorNombre: string | null;
  /** ISO del momento en que se activó el híbrido vigente. */
  hibridoAsignadoEn: string | null;
  /** ISO del momento en que vence el híbrido vigente y vuelve solo a su rol base. */
  hibridoExpiraEn: string | null;
  /** El "X" de "X días/semanas/meses/años" que eligió quien lo asignó. */
  hibridoDuracionCantidad: number | null;
  hibridoDuracionUnidad: UnidadDuracionHibrido | null;
}

/** Milisegundos que representa cada unidad de duración. Los meses y años se
 *  aproximan a 30 y 365 días: la vigencia es un plazo operativo (cuándo el
 *  líder quiere revisar de nuevo), no un cálculo calendario exacto. */
const MS_POR_UNIDAD: Record<UnidadDuracionHibrido, number> = {
  dias: 24 * 60 * 60 * 1000,
  semanas: 7 * 24 * 60 * 60 * 1000,
  meses: 30 * 24 * 60 * 60 * 1000,
  anios: 365 * 24 * 60 * 60 * 1000,
};

/**
 * Composición del equipo de un programa: quién monitorea, quién
 * gabinetea y a qué monitoristas se les prestó temporalmente a gabinete (modo
 * híbrido: switch, no suma — mientras dura, trabajan como gabinete y no como
 * monitoristas). Un solo sentido: un gabinetista no se reasigna a monitorista
 * por esta vía. Lo consume el módulo "Equipo de trabajo", visible solo para
 * líder de proyecto y supervisor.
 */
@Injectable()
export class EquipoTrabajoService {
  private readonly logger = new Logger(EquipoTrabajoService.name);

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
        .where(eq(programas.codigo, codigoProgramaEfectivo(programaCodigo)))
        .limit(1);
      if (!programa) throw new NotFoundException(`Programa con código ${programaCodigo} no encontrado`);
      programaId = programa.id;
    }

    const filas = await this.db
      .select(EquipoTrabajoService.COLUMNAS)
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      // Sin código, el programa de la petición: antes era `undefined` y devolvía
      // los usuarios de TODOS los programas a cualquiera que llamara sin `?programa=`.
      .where(programaId ? eq(usuarios.programaId, programaId) : filtroPrograma(usuarios.programaId))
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
   * Activa o quita el modo híbrido de un monitorista (nunca de un gabinetista:
   * un solo sentido, ver `ROLES_HIBRIDABLES`).
   *
   * @param actorId líder/supervisor que hace el cambio — queda registrado junto
   *   con la fecha para que la lista de híbridos diga quién lo puso y cuándo.
   * @param duracion obligatorio al activar: por cuánto tiempo (el DTO ya lo
   *   valida). Se guarda tal cual la eligió el actor y de ahí se calcula
   *   `hibridoExpiraEn`, que es lo que consulta el cron de expiración.
   *   Al quitar el híbrido —a mano o por vencimiento— los cuatro campos se
   *   limpian: describen la asignación vigente, no un historial.
   */
  async cambiarHibrido(
    id: string,
    hibrido: boolean,
    actorId?: string | null,
    duracion?: { cantidad: number; unidad: UnidadDuracionHibrido },
  ): Promise<MiembroEquipo> {
    const integranteDelPrograma = and(eq(usuarios.id, id), filtroPrograma(usuarios.programaId));
    const [fila] = await this.db
      .select({ rolNombre: roles.nombre })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(integranteDelPrograma)
      .limit(1);
    if (!fila) throw new NotFoundException('Usuario no encontrado');

    if (hibrido && !ROLES_HIBRIDABLES.includes(fila.rolNombre)) {
      throw new BadRequestException(
        'El modo híbrido solo se puede activar en monitoristas: los reasigna temporalmente a gabinete. Un gabinetista no se puede pasar a monitorista por esta vía.',
      );
    }
    if (hibrido && !duracion) {
      throw new BadRequestException('Indica por cuánto tiempo va a trabajar como gabinetista.');
    }

    const ahora = new Date();
    const ahoraIso = ahora.toISOString();
    const expiraEn = hibrido && duracion
      ? new Date(ahora.getTime() + duracion.cantidad * MS_POR_UNIDAD[duracion.unidad]).toISOString()
      : null;

    const [modificado] = await this.db
      .update(usuarios)
      .set({
        hibrido,
        hibridoAsignadoPor: hibrido ? (actorId ?? null) : null,
        hibridoAsignadoEn: hibrido ? ahoraIso : null,
        hibridoExpiraEn: expiraEn,
        hibridoDuracionCantidad: hibrido ? (duracion?.cantidad ?? null) : null,
        hibridoDuracionUnidad: hibrido ? (duracion?.unidad ?? null) : null,
        updatedAt: ahoraIso,
      })
      .where(integranteDelPrograma)
      .returning({ id: usuarios.id });
    if (!modificado) throw new NotFoundException('Usuario no encontrado');

    const [actualizado] = await this.db
      .select(EquipoTrabajoService.COLUMNAS)
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(integranteDelPrograma)
      .limit(1);
    if (!actualizado) throw new NotFoundException('Usuario no encontrado');

    const asignadores = await this.nombresDeAsignadores([actualizado]);
    return EquipoTrabajoService.mapear(actualizado, asignadores);
  }

  /**
   * Apaga los híbridos cuyo plazo ya venció. Lo llama el cron
   * `EquipoTrabajoExpiracionCron`; vive en el servicio (no en el job) para
   * poder probarlo y para que cualquier otro disparador futuro lo reuse.
   *
   * @returns cuántas personas volvieron a su rol base.
   */
  async revertirExpirados(): Promise<number> {
    const ahoraIso = new Date().toISOString();
    // UPDATE...RETURNING con la MISMA condición de vencimiento en el WHERE,
    // en vez de un SELECT y luego un UPDATE por id: si entre ambos pasos
    // alguien reactiva a la persona (cambiarHibrido con una fecha nueva en el
    // futuro), un UPDATE que solo filtrara por id la volvería a apagar sin
    // querer, pisando la reactivación. Filtrando por la condición de
    // vencimiento en la propia UPDATE, esa fila deja de calzar y no se toca.
    const revertidos = await this.db
      .update(usuarios)
      .set({
        hibrido: false,
        hibridoAsignadoPor: null,
        hibridoAsignadoEn: null,
        hibridoExpiraEn: null,
        hibridoDuracionCantidad: null,
        hibridoDuracionUnidad: null,
        updatedAt: ahoraIso,
      })
      .where(and(eq(usuarios.hibrido, true), lte(usuarios.hibridoExpiraEn, ahoraIso)))
      .returning({ id: usuarios.id });

    if (revertidos.length === 0) return 0;

    this.logger.log(`Híbrido vencido y apagado para ${revertidos.length} persona(s).`);
    return revertidos.length;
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
    hibridoExpiraEn: usuarios.hibridoExpiraEn,
    hibridoDuracionCantidad: usuarios.hibridoDuracionCantidad,
    hibridoDuracionUnidad: usuarios.hibridoDuracionUnidad,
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
    hibridoExpiraEn: string | null;
    hibridoDuracionCantidad: number | null;
    hibridoDuracionUnidad: string | null;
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
      hibridoExpiraEn: hibrido ? f.hibridoExpiraEn : null,
      hibridoDuracionCantidad: hibrido ? f.hibridoDuracionCantidad : null,
      hibridoDuracionUnidad: hibrido ? (f.hibridoDuracionUnidad as UnidadDuracionHibrido | null) : null,
    };
  }
}
