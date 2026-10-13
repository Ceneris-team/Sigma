/*
  Revierte 0092. Solo es seguro si 0093 ya se revirtió: programa_modulos y
  programa_rol_modulos referencian modulos(clave).
*/

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name IN ('programa_modulos', 'programa_rol_modulos')) THEN
    RAISE EXCEPTION 'programa_modulos o programa_rol_modulos siguen existiendo. Revierte antes 0093.';
  END IF;
END $$;
--> statement-breakpoint

DROP TABLE IF EXISTS modulo_dependencias;
--> statement-breakpoint

DROP TABLE IF EXISTS modulos;
