-- Permite marcar (opt-in, como las fotos de evidencia visual) si el
-- gráfico generado a partir del archivo de equipo importado debe
-- visualizarse en el PDF exportado de la ficha.
ALTER TABLE ficha_archivos_equipo ADD COLUMN incluir_grafica_informe boolean DEFAULT false NOT NULL;
