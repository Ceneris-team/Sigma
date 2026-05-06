import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  boolean,
  json,
  varchar,
} from "drizzle-orm/pg-core";

export const personal = pgTable("personal", {
  id: serial("id").primaryKey(),
  dni: varchar("dni", { length: 20 }).notNull().unique(),
  nombres: text("nombres").notNull(),
  apellidoPaterno: text("apellido_paterno").notNull(),
  apellidoMaterno: text("apellido_materno"),
  cargo: text("cargo"),
  activo: boolean("activo").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const emosSyncLog = pgTable("emos_sync_log", {
  id: serial("id").primaryKey(),
  iniciadoEn: timestamp("iniciado_en").defaultNow().notNull(),
  finalizadoEn: timestamp("finalizado_en"),
  trigger: text("trigger").notNull(),
  usuarioId: integer("usuario_id"),
  totalProcesados: integer("total_procesados").default(0).notNull(),
  totalNuevos: integer("total_nuevos").default(0).notNull(),
  totalActualizados: integer("total_actualizados").default(0).notNull(),
  totalDescartados: integer("total_descartados").default(0).notNull(),
  estado: text("estado").notNull(),
  observaciones: text("observaciones"),
});

export const emosStaging = pgTable("emos_staging", {
  id: serial("id").primaryKey(),
  syncLogId: integer("sync_log_id")
    .references(() => emosSyncLog.id)
    .notNull(),
  dni: varchar("dni", { length: 20 }).notNull(),
  trabajadorExternoId: text("trabajador_externo_id").notNull(),
  nombres: text("nombres"),
  apellidoPaterno: text("apellido_paterno"),
  apellidoMaterno: text("apellido_materno"),
  cargo: text("cargo"),
  emoIdExterno: text("emo_id_externo"),
  aptitud: text("aptitud"),
  fechaVencimiento: timestamp("fecha_vencimiento"),
  fechaEmision: timestamp("fecha_emision"),
  tipoEmo: text("tipo_emo"),
  estadoEmo: text("estado_emo"),
  restriccion: text("restriccion"),
  archivoPdf: text("archivo_pdf"),
  // NUNCA sale de staging — datos privados del sistema externo
  datosClinicosJson: json("datos_clinicos_json"),
  estadoSync: text("estado_sync").default("pendiente").notNull(),
  motivoDescarte: text("motivo_descarte"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const emos = pgTable("emos", {
  id: serial("id").primaryKey(),
  personalId: integer("personal_id")
    .references(() => personal.id)
    .notNull(),
  refExternaId: text("ref_externa_id").unique(),
  fechaEmision: timestamp("fecha_emision"),
  fechaVencimiento: timestamp("fecha_vencimiento").notNull(),
  aptitud: text("aptitud").notNull(),
  restricciones: text("restricciones"),
  tipoEmo: text("tipo_emo"),
  vigente: boolean("vigente").default(true).notNull(),
  fuenteOrigen: text("fuente_origen").notNull(),
  archivoPdfUrl: text("archivo_pdf_url"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
