import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { organizaciones } from './organizaciones';

/** Metadatos sin bytes ni nombre original. La cuarentena nunca tiene URL pública. */
export const almacenamientoSubidas = pgTable(
  'almacenamiento_subidas',
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organizaciones.id, { onDelete: 'restrict' }),
    url: text().unique(),
    estado: varchar({ length: 20 }).notNull(),
    tamanoBytes: bigint('tamano_bytes', { mode: 'number' }).notNull(),
    sha256: varchar({ length: 64 }).notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index('idx_almacenamiento_subidas_tenant').on(t.tenantId),
    check(
      'almacenamiento_estado_check',
      sql`${t.estado} IN ('limpio','cuarentena')`,
    ),
    check('almacenamiento_tamano_check', sql`${t.tamanoBytes} >= 0`),
    check(
      'almacenamiento_url_check',
      sql`(${t.estado} = 'limpio' AND ${t.url} LIKE '/uploads/%') OR (${t.estado} = 'cuarentena' AND ${t.url} IS NULL)`,
    ),
  ],
);
