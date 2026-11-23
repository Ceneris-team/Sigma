-- Migración: reemplazar valores de ubicacion_equipo por tipos de ubicación física
-- Solo tabla equipos (historial usa otro esquema en algunas instalaciones)

ALTER TYPE "public"."ubicacion_equipo" RENAME TO "ubicacion_equipo_old";
--> statement-breakpoint
CREATE TYPE "public"."ubicacion_equipo" AS ENUM(
  'OFICINA',
  'LABORATORIO',
  'ALMACEN',
  'PLANTA',
  'CAMPO',
  'CLIENTE',
  'REMOTO'
);
--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" TYPE "ubicacion_equipo" USING (
  CASE "ubicacion"::text
    WHEN 'en_oficina' THEN 'OFICINA'
    WHEN 'asignado_proyecto' THEN 'CAMPO'
    WHEN 'en_mantenimiento' THEN 'PLANTA'
    WHEN 'extraviado' THEN 'ALMACEN'
    ELSE 'OFICINA'
  END::"ubicacion_equipo"
);
--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DEFAULT 'OFICINA'::"ubicacion_equipo";
--> statement-breakpoint
DROP TYPE "public"."ubicacion_equipo_old";
