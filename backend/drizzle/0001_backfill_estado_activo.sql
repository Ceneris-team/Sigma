UPDATE proyectos p
SET estado = 'activo'
WHERE p.estado = 'en_planificacion'
	AND (
		p.sustento_doc_url IS NOT NULL
		OR EXISTS (
			SELECT 1 FROM cronograma_bloques b
			WHERE b.proyecto_id = p.id
		)
	);
--> statement-breakpoint
