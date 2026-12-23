import { BadRequestException, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { proyectos } from '../../db/schema/proyectos';
import { filtroPrograma, programaActual } from '../../common/programa-contexto';

export function usarPersonalDelEspacioEnCampo(): boolean {
  return programaActual()?.codigo.trim().toUpperCase() === 'SM';
}

/** Se aplica también al prefill y al guardado, no solo a las sugerencias. */
export function filtroPersonalCompartidoCampo() {
  return usarPersonalDelEspacioEnCampo()
    ? and(eq(personal.activo, true), filtroPrograma(personal.programaOrigenId))
    : undefined;
}

export function filtroProyectoCompartidoCampo() {
  return usarPersonalDelEspacioEnCampo()
    ? filtroPrograma(proyectos.programaId)
    : undefined;
}

export async function proyectoDePersonalCompartido(
  db: Pick<PostgresJsDatabase<typeof schema>, 'select'>,
  proyectoId: string,
) {
  if (!proyectoId?.trim()) {
    throw new BadRequestException(
      'Seleccione un proyecto para buscar trabajadores.',
    );
  }
  const [proyecto] = await db
    .select({
      id: proyectos.id,
      codigo: proyectos.codigo,
      nombre: proyectos.nombre,
      programaId: proyectos.programaId,
    })
    .from(proyectos)
    .where(
      and(eq(proyectos.id, proyectoId), filtroPrograma(proyectos.programaId)),
    )
    .limit(1);
  if (!proyecto) {
    throw new NotFoundException('Proyecto no encontrado en el espacio actual.');
  }
  return proyecto;
}
