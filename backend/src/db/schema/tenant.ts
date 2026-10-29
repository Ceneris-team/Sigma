import { getTableName, sql } from 'drizzle-orm';
import {
  index,
  uuid,
  unique,
  foreignKey,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { organizaciones } from './organizaciones';

/**
 * El trigger de 0117 deriva el dueño del programa/padre antes del NOT NULL.
 * El default de Drizzle permite omitirlo en INSERTs existentes; NO hay un
 * tenant de respaldo en la BD. Una raíz sin dueño explícito se rechaza.
 */
export const columnaTenant = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => organizaciones.id, { onDelete: 'restrict' })
    .$defaultFn(() => sql`NULL::uuid`);

export const indiceTenant = (nombre: string, columna: AnyPgColumn) =>
  index(`idx_${nombre}_tenant`).on(columna);

export function restriccionesTenant(
  nombre: string,
  tenant: AnyPgColumn,
  id: AnyPgColumn | undefined,
  referencias: [AnyPgColumn, AnyPgColumn, AnyPgColumn][],
) {
  return [
    ...(id ? [unique(`uq_${nombre}_id_tenant`).on(id, tenant)] : []),
    ...referencias.map(([columna, padreId, padreTenant]) =>
      foreignKey({
        name: `fk_${nombre}_${columna.name}_tenant`.slice(0, 63),
        columns: [columna, tenant],
        foreignColumns: [padreId, padreTenant],
      }).onDelete(
        getTableName(padreId.table) === 'programas' &&
          !['personal', 'proyectos'].includes(nombre)
          ? 'cascade'
          : 'no action',
      ),
    ),
  ];
}
