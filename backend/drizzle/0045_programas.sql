-- Programas: nivel superior de agrupación multi-proyecto (San Martín, Cerro Verde, etc.)
-- "San Martín" no existe como cliente real (ver comentario en obtenerResumenPorCliente);
-- esta migración crea el programa y adopta todos los proyectos existentes bajo él,
-- ya que hasta hoy todo el sistema pertenece conceptualmente a San Martín.
CREATE TABLE IF NOT EXISTS programas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre varchar(200) NOT NULL,
  codigo varchar(20) NOT NULL,
  responsable_usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  ubicacion varchar(300),
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT programas_codigo_key UNIQUE (codigo)
);
--> statement-breakpoint
ALTER TABLE proyectos ADD COLUMN IF NOT EXISTS programa_id uuid;
--> statement-breakpoint
ALTER TABLE proyectos DROP CONSTRAINT IF EXISTS proyectos_programa_id_fkey;
--> statement-breakpoint
ALTER TABLE proyectos ADD CONSTRAINT proyectos_programa_id_fkey
  FOREIGN KEY (programa_id) REFERENCES programas(id) ON DELETE SET NULL;
--> statement-breakpoint
INSERT INTO programas (nombre, codigo, responsable_usuario_id)
SELECT
  'San Martín',
  'SM',
  (SELECT id FROM usuarios WHERE email = 'liliana@sigma.pe' LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM programas WHERE codigo = 'SM');
--> statement-breakpoint
UPDATE proyectos
SET programa_id = (SELECT id FROM programas WHERE codigo = 'SM' LIMIT 1)
WHERE programa_id IS NULL;
