import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { usuarios } from './auth';
import { indiceTenant, restriccionesTenant, columnaTenant } from './tenant';
import type {
  CanalNotificacion,
  ContextoNotificacion,
  EstadoEnvio,
  EventoNotificacion,
  ReglaNotificacion,
} from './notificaciones-tipos';

const evento = () => text().$type<EventoNotificacion>().notNull();
const marca = (nombre: string) =>
  timestamp(nombre, { withTimezone: true, mode: 'string' });
const eventoValido = sql`evento IN ('calibracion','emo','ficha_observada','ficha_aprobada','ficha_excedencia')`;

export const notificacionReglas = pgTable(
  'notificacion_reglas',
  {
    tenantId: columnaTenant(),
    evento: evento(),
    regla: jsonb().$type<ReglaNotificacion>().notNull(),
  },
  (t) => [
    indiceTenant('notificacion_reglas', t.tenantId),
    unique('uq_notificacion_reglas_evento').on(t.tenantId, t.evento),
    check('ck_notificacion_reglas_evento', eventoValido),
  ],
);

export const notificacionPreferencias = pgTable(
  'notificacion_preferencias',
  {
    tenantId: columnaTenant(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    evento: evento(),
    canales: jsonb().$type<CanalNotificacion[]>().notNull(),
  },
  (t) => [
    indiceTenant('notificacion_preferencias', t.tenantId),
    unique('uq_notificacion_preferencias_usuario_evento').on(
      t.tenantId,
      t.usuarioId,
      t.evento,
    ),
    check('ck_notificacion_preferencias_evento', eventoValido),
  ],
);

export const notificacionEventos = pgTable(
  'notificacion_eventos',
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: columnaTenant(),
    evento: evento(),
    clave: text().notNull(),
    datos: jsonb().$type<ContextoNotificacion>().notNull(),
    creadoEn: marca('creado_en').notNull().defaultNow(),
    procesadoEn: marca('procesado_en'),
  },
  (t) => [
    ...restriccionesTenant('notificacion_eventos', t.tenantId, t.id, []),
    indiceTenant('notificacion_eventos', t.tenantId),
    unique('uq_notificacion_eventos_clave').on(t.tenantId, t.evento, t.clave),
    index('idx_notificacion_eventos_pendientes')
      .on(t.tenantId, t.creadoEn)
      .where(sql`procesado_en IS NULL`),
    check('ck_notificacion_eventos_evento', eventoValido),
  ],
);

export const notificacionEnvios = pgTable(
  'notificacion_envios',
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: columnaTenant(),
    eventoId: uuid('evento_id').notNull(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    canal: text().$type<CanalNotificacion>().notNull(),
    titulo: text().notNull(),
    mensaje: text().notNull(),
    estado: text().$type<EstadoEnvio>().default('pendiente').notNull(),
    detalle: text(),
    creadoEn: marca('creado_en').notNull().defaultNow(),
    iniciadoEn: marca('iniciado_en'),
    enviadoEn: marca('enviado_en'),
    rebotadoEn: marca('rebotado_en'),
  },
  (t) => [
    indiceTenant('notificacion_envios', t.tenantId),
    foreignKey({
      name: 'fk_notificacion_envios_evento_id_tenant',
      columns: [t.eventoId, t.tenantId],
      foreignColumns: [notificacionEventos.id, notificacionEventos.tenantId],
    }),
    unique('uq_notificacion_envios_destino').on(
      t.eventoId,
      t.usuarioId,
      t.canal,
    ),
    index('idx_notificacion_envios_pendientes')
      .on(t.tenantId, t.creadoEn)
      .where(sql`estado = 'pendiente'`),
    check('ck_notificacion_envios_canal', sql`canal IN ('correo','push')`),
    check(
      'ck_notificacion_envios_estado',
      sql`estado IN (
    'pendiente','en_proceso','aceptado','rebotado','error','omitido','sin_confirmar'
  )`,
    ),
  ],
);
