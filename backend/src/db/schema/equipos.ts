import { programas } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
// src/db/schema/equipos.ts
// HU-13: Asignar equipos disponibles a un proyecto
// Incluye columnas de HU-04 (estado_devolucion, observacion_devolucion, registrado_devolucion_por)
// añadidas por migración 0002_sprint2_hu04_hu15.sql

import {
  pgTable,
  uuid,
  varchar,
  boolean,
  date,
  timestamp,
  foreignKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { usuarios } from './auth';
import { pgEnum } from 'drizzle-orm/pg-core';
import { proyectos } from './proyectos';
import {
  estadoCalibracion,
  estadoOperatividad,
  ubicacionEquipo,
  estadoDevolucionEquipo,
  tipoAlertaVencimiento,
} from './enums';

// ── TIPOS_EQUIPO ─────────────────────────────────────────────────────────────

export const tiposEquipo = pgTable(
  'tipos_equipo',
  {
	tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    nombre: varchar({ length: 100 }).notNull(),
    descripcion: varchar({ length: 300 }),
    activo: boolean().default(true).notNull(),
    programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
	...restriccionesTenant('tipos_equipo', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('tipos_equipo', table.tenantId),
    uniqueIndex('tipos_equipo_nombre_programa_key')
      .on(table.programaId, table.nombre)
      ,
    index('idx_tipos_equipo_programa').on(table.programaId),
  ],
);

// ── EQUIPOS ──────────────────────────────────────────────────────────────────

export const equipos = pgTable(
  'equipos',
  {
	tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    tipoEquipoId: uuid('tipo_equipo_id').notNull(),
    numeroSerie: varchar('numero_serie', { length: 100 }).notNull(),
    nombreModelo: varchar('nombre_modelo', { length: 150 }),
    marca: varchar({ length: 100 }),
    estadoCalibracion: estadoCalibracion('estado_calibracion')
      .default('sin_certificado')
      .notNull(),
    fechaProximaCalibracion: date('fecha_proxima_calibracion'),
    estadoOperatividad: estadoOperatividad('estado_operatividad')
      .default('operativo')
      .notNull(),
    ubicacion: ubicacionEquipo().default('OFICINA').notNull(),
    proyectoAsignadoId: uuid('proyecto_asignado_id'),
    fechaRetornoEstimada: date('fecha_retorno_estimada'),
    activo: boolean().default(true).notNull(),
    programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
	...restriccionesTenant('equipos', table.tenantId, table.id, [[table.tipoEquipoId, tiposEquipo.id, tiposEquipo.tenantId], [table.proyectoAsignadoId, proyectos.id, proyectos.tenantId], [table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('equipos', table.tenantId),
    index('idx_equipos_estado')
      .using(
        'btree',
        table.estadoOperatividad.asc(),
        table.estadoCalibracion.asc(),
      )
      .where(sql`activo = TRUE`),
    index('idx_equipos_proyecto')
      .using('btree', table.proyectoAsignadoId.asc())
      .where(sql`proyecto_asignado_id IS NOT NULL`),
    foreignKey({
      columns: [table.tipoEquipoId],
      foreignColumns: [tiposEquipo.id],
      name: 'equipos_tipo_equipo_id_fkey',
    }),
    foreignKey({
      columns: [table.proyectoAsignadoId],
      foreignColumns: [proyectos.id],
      name: 'equipos_proyecto_asignado_id_fkey',
    }).onDelete('set null'),
    uniqueIndex('equipos_numero_serie_programa_key')
      .on(table.programaId, table.numeroSerie)
      ,
    index('idx_equipos_programa').on(table.programaId),
  ],
);

// ── PROYECTO_EQUIPOS ─────────────────────────────────────────────────────────
// Columnas base del schema v1.4 + columnas HU-04 de la migración 0002

export const proyectoEquipos = pgTable(
  'proyecto_equipos',
  {
	tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    proyectoId: uuid('proyecto_id').notNull(),
    equipoId: uuid('equipo_id').notNull(),
    fechaAsignacion: date('fecha_asignacion').notNull(),
    fechaDevolucion: date('fecha_devolucion'),
    asignadoPor: uuid('asignado_por'),

    // ── Columnas añadidas por migración 0002 (HU-04) ─────────────────────────
    estadoDevolucion: estadoDevolucionEquipo('estado_devolucion'),
    observacionDevolucion: varchar('observacion_devolucion', { length: 500 }),
    registradoDevolucionPor: uuid('registrado_devolucion_por'),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
	...restriccionesTenant('proyecto_equipos', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.equipoId, equipos.id, equipos.tenantId]]),
	indiceTenant('proyecto_equipos', table.tenantId),
    index('idx_proy_equipos_activo')
      .using('btree', table.proyectoId.asc(), table.equipoId.asc())
      .where(sql`fecha_devolucion IS NULL`),
    foreignKey({
      columns: [table.proyectoId],
      foreignColumns: [proyectos.id],
      name: 'proyecto_equipos_proyecto_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.equipoId],
      foreignColumns: [equipos.id],
      name: 'proyecto_equipos_equipo_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.asignadoPor],
      foreignColumns: [usuarios.id],
      name: 'proyecto_equipos_asignado_por_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.registradoDevolucionPor],
      foreignColumns: [usuarios.id],
      name: 'proyecto_equipos_registrado_devolucion_por_fkey',
    }).onDelete('set null'),
  ],
);

// ── CERTIFICADOS_CALIBRACION ─────────────────────────────────────────────────

export const certificadosCalibracion = pgTable(
  'certificados_calibracion',
  {
	tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    equipoId: uuid('equipo_id').notNull(),
    numeroCertificado: varchar('numero_certificado', { length: 100 }).notNull(),
    laboratorio: varchar({ length: 200 }).notNull(),
    fechaEmision: date('fecha_emision').notNull(),
    fechaVencimiento: date('fecha_vencimiento').notNull(),
    archivoPdfUrl: varchar('archivo_pdf_url', { length: 500 }).notNull(),
    archivoPdfNombre: varchar('archivo_pdf_nombre', { length: 255 }),
    vigente: boolean().default(true).notNull(),
    subidoPor: uuid('subido_por'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
	...restriccionesTenant('certificados_calibracion', table.tenantId, table.id, [[table.equipoId, equipos.id, equipos.tenantId]]),
	indiceTenant('certificados_calibracion', table.tenantId),
    index('idx_calibracion_equipo').using(
      'btree',
      table.equipoId.asc(),
      table.vigente.asc(),
    ),
    index('idx_calibracion_vencimiento')
      .using('btree', table.fechaVencimiento.asc())
      .where(sql`vigente = TRUE`),
    foreignKey({
      columns: [table.equipoId],
      foreignColumns: [equipos.id],
      name: 'certificados_calibracion_equipo_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.subidoPor],
      foreignColumns: [usuarios.id],
      name: 'certificados_calibracion_subido_por_fkey',
    }).onDelete('set null'),
  ],
);

// ── EQUIPOS_HISTORIAL_ESTADO ─────────────────────────────────────────────────

export const equiposHistorialEstado = pgTable(
  'equipos_historial_estado',
  {
	tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    equipoId: uuid('equipo_id').notNull(),
    campoModificado: varchar('campo_modificado', { length: 100 }),
    valorAnterior: varchar('valor_anterior', { length: 255 }),
    valorNuevo: varchar('valor_nuevo', { length: 255 }),
    motivo: varchar({ length: 500 }),
    registradoPor: uuid('registrado_por'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
	...restriccionesTenant('equipos_historial_estado', table.tenantId, table.id, [[table.equipoId, equipos.id, equipos.tenantId]]),
	indiceTenant('equipos_historial_estado', table.tenantId),
    index('idx_historial_equipo').using('btree', table.equipoId.asc()),
    foreignKey({
      columns: [table.equipoId],
      foreignColumns: [equipos.id],
      name: 'equipos_historial_equipo_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.registradoPor],
      foreignColumns: [usuarios.id],
      name: 'equipos_historial_registrado_por_fkey',
    }).onDelete('set null'),
  ],
);

// ── ALERTAS_VENCIMIENTO ──────────────────────────────────────────────────────

export const alertasVencimiento = pgTable(
  'alertas_vencimiento',
  {
	tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    tipoEntidad: varchar('tipo_entidad', { length: 30 }).notNull(),
    entidadId: uuid('entidad_id').notNull(),
    tipoAlerta: tipoAlertaVencimiento('tipo_alerta').notNull(),
    enviadaEn: timestamp('enviada_en', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    emailDestino: varchar('email_destino', { length: 150 }).notNull(),
    leida: boolean().default(false).notNull(),
    leidaEn: timestamp('leida_en', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
	...restriccionesTenant('alertas_vencimiento', table.tenantId, table.id, []),
	indiceTenant('alertas_vencimiento', table.tenantId),
    index('idx_alertas_no_leidas')
      .using('btree', table.tipoEntidad.asc(), table.leida.asc())
      .where(sql`leida = FALSE`),
    index('idx_alertas_entidad')
      .using('btree', table.entidadId.asc(), table.tipoEntidad.asc()),
  ],
);