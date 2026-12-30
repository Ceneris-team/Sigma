import { BadRequestException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../db/schema';
import { equipos, proyectoEquipos } from '../db/schema/equipos';
import { filtroPrograma, programaActual } from './programa-contexto';

export function filtroEquipoOperativoCampo() {
  return and(
    eq(equipos.activo, true),
    eq(equipos.estadoOperatividad, 'operativo'),
    filtroPrograma(equipos.programaId),
  );
}

export async function validarEquipoOperativoCampo(
  db: Pick<PostgresJsDatabase<typeof schema>, 'select'>,
  equipoId: string,
) {
  const [equipo] = await db
    .select({ id: equipos.id })
    .from(equipos)
    .where(and(eq(equipos.id, equipoId), filtroEquipoOperativoCampo()))
    .limit(1);
  if (!equipo) {
    throw new BadRequestException(
      'Seleccione un equipo activo y operativo del espacio.',
    );
  }
  return equipo.id;
}

export async function resolverEquipoCampo(
  db: Pick<PostgresJsDatabase<typeof schema>, 'select'>,
  proyectoId: string,
  equipoId?: string,
) {
  if (equipoId) return validarEquipoOperativoCampo(db, equipoId);
  const [asignacion] = await db
    .select({ equipoId: proyectoEquipos.equipoId })
    .from(proyectoEquipos)
    .innerJoin(equipos, eq(proyectoEquipos.equipoId, equipos.id))
    .where(
      and(
        eq(proyectoEquipos.proyectoId, proyectoId),
        isNull(proyectoEquipos.fechaDevolucion),
        filtroEquipoOperativoCampo(),
      ),
    )
    .limit(1);
  return asignacion?.equipoId ?? null;
}

/** En San Martín el inventario de campo se comparte entre todos sus proyectos. */
export function usarInventarioDelEspacioEnCampo(): boolean {
  return programaActual()?.codigo.trim().toUpperCase() === 'SM';
}
