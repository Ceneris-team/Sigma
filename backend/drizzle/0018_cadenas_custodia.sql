-- HU — Cadenas de Custodia automatizadas (Requerimiento #11, URGENTE)
-- Una cadena de custodia por agente (sílice, dosimetría, ergonomía, etc.) generada
-- desde el sistema, no manual. Toma data de las fichas digitalizadas. Sale con firma
-- de Ceneris (San Martín es subservicio). Descargable en PDF.

CREATE TABLE IF NOT EXISTS cadenas_custodia (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id     uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  agente_id       uuid NOT NULL REFERENCES agentes_monitoreo(id),
  sede_id         uuid NOT NULL REFERENCES sedes_mineras(id),
  periodo_inicio  date NOT NULL,
  periodo_fin     date NOT NULL,
  codigo          varchar(20) NOT NULL,
  total_fichas    integer NOT NULL DEFAULT 0,
  total_muestras  integer NOT NULL DEFAULT 0,
  estado          varchar(20) NOT NULL DEFAULT 'emitida',
  archivo_pdf_url varchar(500),
  archivo_pdf_nombre varchar(255),
  generado_en     timestamp with time zone NOT NULL DEFAULT now(),
  generado_por    uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  firmado_en      timestamp with time zone,
  firmado_por     uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  hash_documento  varchar(128),
  created_at      timestamp with time zone NOT NULL DEFAULT now(),
  updated_at      timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS cadenas_custodia_codigo_key
  ON cadenas_custodia(codigo);

CREATE INDEX IF NOT EXISTS idx_cadenas_custodia_proyecto
  ON cadenas_custodia(proyecto_id, agente_id, periodo_inicio, periodo_fin);

CREATE INDEX IF NOT EXISTS idx_cadenas_custodia_estado
  ON cadenas_custodia(estado, generado_en DESC);

-- Items: detalle por muestra dentro de la cadena de custodia
CREATE TABLE IF NOT EXISTS cadena_custodia_items (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cadena_custodia_id  uuid NOT NULL REFERENCES cadenas_custodia(id) ON DELETE CASCADE,
  ficha_id            uuid NOT NULL REFERENCES fichas_monitoreo(id) ON DELETE CASCADE,
  numero_muestra      integer NOT NULL,
  fecha_muestra       date NOT NULL,
  hora_muestra        time,
  dni_trabajador      varchar(15),
  nombre_trabajador   varchar(200),
  puesto_trabajador   varchar(150),
  area_trabajador     varchar(150),
  punto_monitoreo     varchar(200),
  valor_medido        numeric(10,4),
  valor_twa           numeric(10,4),
  unidad              varchar(30) NOT NULL,
  limite_permisible   numeric(10,4),
  supera_limite       boolean NOT NULL DEFAULT false,
  numero_serie_equipo varchar(100),
  created_at          timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cadena_custodia_items_cadena
  ON cadena_custodia_items(cadena_custodia_id, numero_muestra);
