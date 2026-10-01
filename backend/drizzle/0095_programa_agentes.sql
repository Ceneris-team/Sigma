/*
  Fase 2, tarea 5: qué agentes de higiene usa cada programa, y en qué orden.

  El catálogo de agentes ya es por programa desde la Fase 1
  (agentes_monitoreo.programa_id). Esta tabla es la elección del owner sobre
  ese catálogo: un agente puede existir en el catálogo del programa y no
  usarse en él.

  La pertenencia (el agente es del mismo programa) no se puede expresar con
  una clave ajena sin tocar agentes_monitoreo, así que la comprueba el
  servicio y el bloque final de esta migración.

  Siembra: cada agente del programa, con su `activo` actual y orden
  alfabético. Nadie consume todavía esta tabla: aplicarla no cambia lo que se
  ve en ninguna pantalla.

  ADITIVA: una tabla nueva y su siembra.
*/

DO $$
DECLARE
  sin_programa integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'agentes_monitoreo' AND column_name = 'clave') THEN
    RAISE EXCEPTION 'Falta agentes_monitoreo.clave. Aplica antes 0088.';
  END IF;
  SELECT COUNT(*) INTO sin_programa FROM agentes_monitoreo WHERE programa_id IS NULL;
  IF sin_programa > 0 THEN
    RAISE EXCEPTION 'Hay % agente(s) sin programa_id. Aplica antes el backfill de 0087.', sin_programa;
  END IF;
  RAISE NOTICE 'Verificacion previa OK.';
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS programa_agentes (
  programa_id uuid        NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  agente_id   uuid        NOT NULL REFERENCES agentes_monitoreo(id) ON DELETE CASCADE,
  activo      boolean     NOT NULL DEFAULT TRUE,
  orden       smallint    NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (programa_id, agente_id)
);
--> statement-breakpoint

COMMENT ON TABLE programa_agentes IS
  'Agentes de higiene que usa cada programa, elegidos del catalogo del propio programa (agentes_monitoreo.programa_id).';
--> statement-breakpoint

INSERT INTO programa_agentes (programa_id, agente_id, activo, orden)
SELECT a.programa_id, a.id, a.activo,
       ROW_NUMBER() OVER (PARTITION BY a.programa_id ORDER BY a.nombre)
  FROM agentes_monitoreo a
ON CONFLICT (programa_id, agente_id) DO NOTHING;
--> statement-breakpoint

DO $$
DECLARE
  ajenos integer;
BEGIN
  SELECT COUNT(*) INTO ajenos
    FROM programa_agentes pa
    JOIN agentes_monitoreo a ON a.id = pa.agente_id
   WHERE a.programa_id <> pa.programa_id;
  IF ajenos > 0 THEN
    RAISE EXCEPTION '% fila(s) de programa_agentes apuntan a un agente de otro programa.', ajenos;
  END IF;
  RAISE NOTICE 'programa_agentes sembrado.';
END $$;
