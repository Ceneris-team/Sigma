import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { roles, usuarios } from './auth';
import { programas } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';

export const rolesTenant = pgTable(
  'roles_tenant',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: columnaTenant(),
    rolBaseId: uuid('rol_base_id')
      .notNull()
      .references(() => roles.id),
    nombre: varchar({ length: 50 }).notNull(),
    etiqueta: varchar({ length: 100 }).notNull(),
    descripcion: varchar({ length: 500 }),
    permisos: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    esBase: boolean('es_base').notNull().default(false),
    protegido: boolean().notNull().default(false),
    activo: boolean().notNull().default(true),
    version: integer().notNull().default(1),
    creadoEn: timestamp('creado_en', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    actualizadoEn: timestamp('actualizado_en', {
      withTimezone: true,
      mode: 'string',
    })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...restriccionesTenant('roles_tenant', t.tenantId, t.id, []),
    indiceTenant('roles_tenant', t.tenantId),
    unique('uq_roles_tenant_nombre').on(t.tenantId, t.nombre),
    uniqueIndex('uq_roles_tenant_base')
      .on(t.tenantId, t.rolBaseId)
      .where(sql`${t.esBase}`),
  ],
);

export const rolesTenantAsignaciones = pgTable(
  'roles_tenant_asignaciones',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: columnaTenant(),
    programaId: uuid('programa_id').notNull(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    rolTenantId: uuid('rol_tenant_id').notNull(),
    actualizadoEn: timestamp('actualizado_en', {
      withTimezone: true,
      mode: 'string',
    })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...restriccionesTenant('roles_tenant_asignaciones', t.tenantId, t.id, [
      [t.programaId, programas.id, programas.tenantId],
      [t.rolTenantId, rolesTenant.id, rolesTenant.tenantId],
    ]),
    indiceTenant('roles_tenant_asignaciones', t.tenantId),
    unique('uq_roles_tenant_asignaciones_usuario').on(
      t.tenantId,
      t.programaId,
      t.usuarioId,
    ),
  ],
);
