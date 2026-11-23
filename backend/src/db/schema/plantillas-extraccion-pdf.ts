import { sql } from 'drizzle-orm';
import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid, boolean } from 'drizzle-orm/pg-core';
import { agentesMonitoreo } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';

export interface ReglaExtraccionPdf {
  campo: string;
  rotulo: string;
  lineaSiguiente: boolean;
}

export const plantillasExtraccionPdf = pgTable('plantillas_extraccion_pdf', {
  id: uuid().defaultRandom().primaryKey(),
  tenantId: columnaTenant(),
  agenteId: uuid('agente_id').notNull(),
  marca: text().notNull(),
  modelo: text().notNull(),
  identificadores: jsonb().$type<string[]>().notNull(),
  separadorDecimal: text('separador_decimal').$type<'.' | ','>().default('.').notNull(),
  reglas: jsonb().$type<ReglaExtraccionPdf[]>().notNull(),
  activa: boolean().default(true).notNull(),
  actualizadoEn: timestamp('actualizado_en', { mode: 'string', withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  ...restriccionesTenant('plantillas_extraccion_pdf', t.tenantId, t.id, [
    [t.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId],
  ]),
  indiceTenant('plantillas_extraccion_pdf', t.tenantId),
  uniqueIndex('uq_plantillas_extraccion_pdf_modelo').on(t.tenantId, t.agenteId, sql`lower(${t.marca})`, sql`lower(${t.modelo})`),
]);
