import { pgTable, uuid, varchar, text, integer, boolean, timestamp, primaryKey, unique } from 'drizzle-orm/pg-core';
import { programas } from './proyectos';
import { usuarios } from './auth';

export const retencionPoliticas = pgTable('retencion_politicas', {
  programaId: uuid('programa_id').notNull().references(() => programas.id, { onDelete: 'cascade' }),
  tipo: varchar({ length: 20 }).notNull(), dias: integer().notNull(), activa: boolean().notNull().default(false),
  version: integer().notNull().default(1), actualizadoPor: uuid('actualizado_por').references(() => usuarios.id, { onDelete: 'set null' }),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.programaId, t.tipo] })]);
export const retencionBloqueos = pgTable('retencion_bloqueos', {
  id: uuid().primaryKey().defaultRandom(), programaId: uuid('programa_id').notNull().references(() => programas.id, { onDelete: 'cascade' }),
  tipo: varchar({ length: 20 }), fuente: varchar({ length: 70 }), recursoId: uuid('recurso_id'), proyectoId: uuid('proyecto_id'),
  motivo: text().notNull(), creadoPor: uuid('creado_por').references(() => usuarios.id, { onDelete: 'set null' }),
  creadoEn: timestamp('creado_en', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  liberadoPor: uuid('liberado_por').references(() => usuarios.id, { onDelete: 'set null' }),
  liberadoEn: timestamp('liberado_en', { withTimezone: true, mode: 'string' }), motivoLiberacion: text('motivo_liberacion'),
});
export const retencionRecursos = pgTable('retencion_recursos', {
  id: uuid().primaryKey().defaultRandom(), programaId: uuid('programa_id').notNull().references(() => programas.id, { onDelete: 'cascade' }),
  tipo: varchar({ length: 20 }).notNull(), fuente: varchar({ length: 70 }).notNull(), recursoId: uuid('recurso_id').notNull(),
  nombre: text().notNull(), fechaBase: timestamp('fecha_base', { withTimezone: true, mode: 'string' }).notNull(),
  ancestros: uuid().array().notNull(), urls: text().array().notNull(),
  eliminadoEn: timestamp('eliminado_en', { withTimezone: true, mode: 'string' }),
}, (t) => [unique().on(t.fuente, t.recursoId)]);
export const retencionEjecuciones = pgTable('retencion_ejecuciones', {
  id: uuid().primaryKey().defaultRandom(), programaId: uuid('programa_id').notNull().references(() => programas.id, { onDelete: 'cascade' }),
  origen: varchar({ length: 10 }).notNull(), usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  inicio: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(), fin: timestamp({ withTimezone: true, mode: 'string' }),
  candidatos: integer().notNull().default(0), eliminados: integer().notNull().default(0), bloqueados: integer().notNull().default(0),
  errores: integer().notNull().default(0), detalleError: text('detalle_error'),
});
export const retencionArchivosPendientes = pgTable('retencion_archivos_pendientes', {
  id: uuid().primaryKey().defaultRandom(), recursoRegistroId: uuid('recurso_registro_id').notNull().references(() => retencionRecursos.id, { onDelete: 'cascade' }),
  programaId: uuid('programa_id').notNull().references(() => programas.id, { onDelete: 'cascade' }), url: text().notNull(),
  estado: varchar({ length: 20 }).notNull().default('pendiente'), intentos: integer().notNull().default(0), ultimoError: text('ultimo_error'),
  creadoEn: timestamp('creado_en', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  procesadoEn: timestamp('procesado_en', { withTimezone: true, mode: 'string' }),
}, (t) => [unique().on(t.recursoRegistroId, t.url)]);
