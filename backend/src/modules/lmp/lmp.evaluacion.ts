import { and, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import {
  lmpConfiguraciones,
  lmpEvaluaciones,
  lmpNormas,
} from '../../db/schema/lmp';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { registrarEventoNotificacion } from '../notificaciones-organizacion/notificaciones.service';
import { evaluarLmp } from './lmp.reglas';
type Tx = Parameters<
  Parameters<PostgresJsDatabase<typeof schema>['transaction']>[0]
>[0];

/** Se llama dentro de la misma transacción que cambia la ficha e inserta su aprobación. */
export async function evaluarAprobacionLmp(
  tx: Tx,
  ficha: typeof fichasMonitoreo.$inferSelect,
  aprobacionId: string,
) {
  const reglas = await tx
    .select({ config: lmpConfiguraciones, norma: lmpNormas })
    .from(lmpConfiguraciones)
    .innerJoin(lmpNormas, eq(lmpNormas.id, lmpConfiguraciones.normaId))
    .where(
      and(
        eq(lmpConfiguraciones.tenantId, ficha.tenantId),
        eq(lmpConfiguraciones.agenteId, ficha.agenteId),
        eq(lmpConfiguraciones.activo, true),
      ),
    )
    .for('share', { of: lmpConfiguraciones });
  let excedidas = 0;
  for (const { config, norma } of reglas) {
    const detalle = evaluarLmp({ ...norma, valor: config.valor }, ficha);
    await tx.insert(lmpEvaluaciones).values({
      tenantId: ficha.tenantId,
      fichaId: ficha.id,
      aprobacionId,
      configuracionId: config.id,
      estado: detalle.estado,
      detalle,
    });
    if (detalle.estado === 'excedido') excedidas++;
  }
  if (excedidas)
    await registrarEventoNotificacion(
      tx,
      ficha.tenantId,
      'ficha_excedencia',
      aprobacionId,
      {
        referencia: ficha.codigoCadena ?? ficha.id,
        autorId: ficha.creadoPor,
        fichaId: ficha.id,
      },
    );
}
