-- HU-35: exportación Excel de la Base de Datos por agente.
--
-- exportacion_columnas_agente: por programa y agente, qué columnas de la Base
-- de Datos salen en su Excel y en qué orden (lista de códigos). Sin fila, el
-- agente usa el layout completo auditado de siempre.
--
-- exportaciones_excel: cola de exportaciones pedidas. El API las genera en
-- segundo plano y avisa a quien la pidió al terminar. El archivo vive en
-- storage/exportaciones (no se sirve como estático) y caduca a los 7 días.
--
-- Cumplen la regla de HT-20 por sí mismas: tenant_id NOT NULL, índice por
-- tenant y claves compuestas (referencia, tenant_id) contra programas y
-- agentes. El tenant lo envía siempre el API (es el del programa); no hay
-- trigger. No van en TABLAS_NEGOCIO de tenant-manifest.ts: esa lista es la
-- que 0117 convierte desde la base anterior a HT-20 (y lo que prueba
-- test:ht20); estas tablas nacen ya con tenant y se listan en
-- TABLAS_TENANT_POSTERIORES_A_0117.
CREATE TABLE IF NOT EXISTS exportacion_columnas_agente (
  tenant_id uuid NOT NULL REFERENCES organizaciones(id) ON DELETE RESTRICT,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  agente_id uuid NOT NULL REFERENCES agentes_monitoreo(id) ON DELETE CASCADE,
  columnas jsonb NOT NULL,
  actualizado_por uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_exportacion_columnas_agente_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT uq_exportacion_columnas_programa_agente UNIQUE (programa_id, agente_id),
  CONSTRAINT fk_exportacion_columnas_agente_programa_id_tenant
    FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT fk_exportacion_columnas_agente_agente_id_tenant
    FOREIGN KEY (agente_id, tenant_id) REFERENCES agentes_monitoreo(id, tenant_id) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_exportacion_columnas_agente_tenant ON exportacion_columnas_agente(tenant_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS exportaciones_excel (
  tenant_id uuid NOT NULL REFERENCES organizaciones(id) ON DELETE RESTRICT,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  agente_id uuid REFERENCES agentes_monitoreo(id) ON DELETE SET NULL,
  solicitado_por uuid,
  filtros jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado varchar(15) NOT NULL DEFAULT 'pendiente',
  filas integer,
  nombre_archivo varchar(200),
  archivo text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  terminado_en timestamptz,
  expira_en timestamptz,
  aviso_visto_en timestamptz,
  CONSTRAINT exportaciones_excel_estado_check CHECK (estado IN ('pendiente', 'procesando', 'lista', 'error')),
  CONSTRAINT uq_exportaciones_excel_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT fk_exportaciones_excel_programa_id_tenant
    FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_exportaciones_excel_tenant ON exportaciones_excel(tenant_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_exportaciones_excel_solicitante ON exportaciones_excel(solicitado_por, created_at);
