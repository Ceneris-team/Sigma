-- Alcance temporal del módulo de análisis de gases: espacio MINSUR.
-- Los datos analizados llegan por la importación de archivos XLSX/CSV; este
-- cambio solo controla la visibilidad y el acceso, no crea lecturas.
INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
SELECT id, 'analisis_datos', TRUE FROM programas WHERE codigo = 'MINSUR'
ON CONFLICT (programa_id, modulo_clave)
DO UPDATE SET activo = TRUE, updated_at = now();
--> statement-breakpoint
UPDATE programa_modulos pm
SET activo = FALSE, updated_at = now()
FROM programas p
WHERE p.id = pm.programa_id
  AND pm.modulo_clave = 'analisis_datos'
  AND p.codigo <> 'MINSUR'
  AND pm.activo = TRUE;
