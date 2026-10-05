/*
  Fase 3b, tarea 3: el código de subproyecto deja de llevar un cliente
  cableado en la BD.

  `proyectos` tenía CHECK (codigo ~ '^SM-[0-9]{4}$'): un programa nuevo no
  podía crear subproyectos con su propio código. Ahora:

  - Se quita ese CHECK. El formato lo valida el backend al crear el proyecto.
  - `programas.formato_codigo_proyecto`: plantilla '{CODIGO}-{####}', donde
    {CODIGO} es el código del programa y {####} el correlativo (tantos dígitos
    como '#'). Todos los programas existentes arrancan con ella, que es
    exactamente el formato de hoy para el programa cuyo código lleva.
  - `contadores_codigo_proyecto`: último correlativo de cada programa. Se
    siembra con el mayor número ya usado con el prefijo del programa, mirando
    TODOS los proyectos (no solo los del programa): `proyectos.codigo` es
    UNIQUE global y un proyecto con ese prefijo en otro programa también
    ocupa el número. Así ningún correlativo se reinicia ni choca.

  `contadores_codigo_ficha` NO cambia: su clave es (proyecto, agente,
  subtipo) y cada proyecto pertenece a un solo programa, así que ya es un
  correlativo por programa. Ningún contador de ficha se toca.

  ADITIVA salvo el DROP del CHECK, que no borra datos. Idempotente.
*/

ALTER TABLE proyectos DROP CONSTRAINT IF EXISTS proyectos_codigo_sm_format_check;
--> statement-breakpoint

ALTER TABLE programas
  ADD COLUMN IF NOT EXISTS formato_codigo_proyecto varchar(40) NOT NULL DEFAULT '{CODIGO}-{####}';
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programas_formato_codigo_proyecto_check') THEN
    ALTER TABLE programas ADD CONSTRAINT programas_formato_codigo_proyecto_check
      CHECK (formato_codigo_proyecto ~ '\{#+\}');
  END IF;
END $$;
--> statement-breakpoint

COMMENT ON COLUMN programas.formato_codigo_proyecto IS
  'Plantilla del codigo de subproyecto. {CODIGO} = codigo del programa; {####} = correlativo con tantos digitos como #.';
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS contadores_codigo_proyecto (
  programa_id uuid        PRIMARY KEY REFERENCES programas(id) ON DELETE CASCADE,
  ultimo      integer     NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

COMMENT ON TABLE contadores_codigo_proyecto IS
  'Ultimo correlativo de codigo de subproyecto por programa. Lo incrementa el backend al crear un proyecto.';
--> statement-breakpoint

/*
  Siembra: para cada programa, el prefijo es lo que la plantilla pone antes
  de {####} con su código ya sustituido ('SM-' para SM). El correlativo es lo
  que sigue al prefijo en los códigos que encajan exactamente.
*/
INSERT INTO contadores_codigo_proyecto (programa_id, ultimo)
SELECT g.id,
       COALESCE((
         SELECT MAX(substring(p.codigo FROM length(f.prefijo) + 1)::integer)
           FROM proyectos p
          WHERE p.codigo IS NOT NULL
            AND left(p.codigo, length(f.prefijo)) = f.prefijo
            AND substring(p.codigo FROM length(f.prefijo) + 1) ~ '^[0-9]+$'
       ), 0)
  FROM programas g
 CROSS JOIN LATERAL (
   SELECT replace(split_part(g.formato_codigo_proyecto, '{#', 1), '{CODIGO}', g.codigo) AS prefijo
 ) f
ON CONFLICT (programa_id) DO NOTHING;
--> statement-breakpoint

DO $$
DECLARE
  detalle text;
BEGIN
  SELECT string_agg(g.codigo || '=' || c.ultimo, ', ' ORDER BY g.codigo) INTO detalle
    FROM contadores_codigo_proyecto c JOIN programas g ON g.id = c.programa_id;
  RAISE NOTICE 'Correlativos sembrados: %', detalle;
END $$;
