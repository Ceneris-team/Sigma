import { sql } from 'drizzle-orm';
import { pgTable, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { roles } from './auth';
import { organizaciones } from './organizaciones';

export const invitacionesOrganizacion = pgTable(
  'invitaciones_organizacion',
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organizaciones.id),
    email: varchar({ length: 150 }).notNull(),
    rolId: uuid('rol_id')
      .notNull()
      .references(() => roles.id),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    emitidaEn: timestamp('emitida_en', { withTimezone: true, mode: 'string' })
      .default(sql`statement_timestamp()`)
      .notNull(),
    expiraEn: timestamp('expira_en', { withTimezone: true, mode: 'string' })
      .default(sql`statement_timestamp() + interval '72 hours'`)
      .notNull(),
    consumidaEn: timestamp('consumida_en', {
      withTimezone: true,
      mode: 'string',
    }),
    revocadaEn: timestamp('revocada_en', {
      withTimezone: true,
      mode: 'string',
    }),
  },
  (t) => [
    unique('invitaciones_organizacion_destino_key').on(t.tenantId, t.email),
    unique('invitaciones_organizacion_token_key').on(t.tokenHash),
  ],
);
