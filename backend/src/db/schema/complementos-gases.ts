import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { programas } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';

export const complementosGases = pgTable(
  'complementos_gases',
  {
    programaId: uuid('programa_id').primaryKey(),
    tenantId: columnaTenant(),
    contratadoEn: timestamp('contratado_en', {
      withTimezone: true,
      mode: 'string',
    }),
    pruebaHasta: timestamp('prueba_hasta', {
      withTimezone: true,
      mode: 'string',
    }),
    canceladoEn: timestamp('cancelado_en', {
      withTimezone: true,
      mode: 'string',
    }),
  },
  (t) => [
    indiceTenant('complementos_gases', t.tenantId),
    ...restriccionesTenant('complementos_gases', t.tenantId, undefined, [
      [t.programaId, programas.id, programas.tenantId],
    ]),
  ],
);
