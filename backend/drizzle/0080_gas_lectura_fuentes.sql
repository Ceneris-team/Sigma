-- De qué archivo salió cada lectura.
--
-- Los 5 exports de Blackline describen el mismo stream de sensores con distinto
-- detalle, así que al importarlos la misma lectura llega varias veces y se
-- fusiona por hash (gas + equipo + instante + valor + unidad). El `ON CONFLICT
-- DO UPDATE` completa lo que a la guardada le falta, pero `importacion_id` se
-- queda con el archivo que llegó primero: a partir del segundo export ya no se
-- sabe qué archivo trajo qué.
--
-- Esta tabla puente lo conserva: una fila por (lectura, archivo que la
-- contiene). Sirve para dos cosas: comparar los orígenes entre sí —dónde
-- discrepan, cuál aplasta las ráfagas— y borrar un archivo sin llevarse las
-- lecturas que otro también trae.
--
-- El backfill solo puede recuperar el archivo que quedó en `importacion_id`:
-- para lo ya importado la procedencia múltiple se perdió y hay que volver a
-- subir los archivos para reconstruirla. No se borra nada por eso.
CREATE TABLE IF NOT EXISTS gas_lectura_fuentes (
  lectura_id bigint NOT NULL,
  importacion_id uuid NOT NULL,
  CONSTRAINT gas_lectura_fuentes_pkey PRIMARY KEY (lectura_id, importacion_id),
  CONSTRAINT gas_lectura_fuentes_lectura_id_fkey FOREIGN KEY (lectura_id)
    REFERENCES gas_lecturas(id) ON DELETE CASCADE,
  CONSTRAINT gas_lectura_fuentes_importacion_id_fkey FOREIGN KEY (importacion_id)
    REFERENCES gas_importaciones(id) ON DELETE CASCADE
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_gas_lectura_fuentes_importacion
  ON gas_lectura_fuentes (importacion_id);
--> statement-breakpoint

INSERT INTO gas_lectura_fuentes (lectura_id, importacion_id)
SELECT id, importacion_id FROM gas_lecturas
ON CONFLICT DO NOTHING;
