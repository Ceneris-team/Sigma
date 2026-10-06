/*
  Revierte 0104. Devuelve `comercial` al catálogo, APAGADO en todos los
  programas, y restaura su dependencia de `subproyectos` (0100). Las
  visibilidades por rol no se reconstruyen: hay que asignarlas de nuevo.

  Para que vuelva a funcionar también hay que restaurar el código retirado
  (páginas del frontend y módulo del backend) desde git.
*/

INSERT INTO modulos (clave, etiqueta, descripcion, icono, ruta_base, orden, es_core) VALUES
  ('comercial', 'Comercial', 'Pipeline de oportunidades y alcance de servicio.', 'storefront', 'comercial', 60, FALSE)
ON CONFLICT (clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
SELECT p.id, 'comercial', FALSE
  FROM programas p
ON CONFLICT (programa_id, modulo_clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO modulo_dependencias (modulo_clave, requiere_clave) VALUES
  ('comercial', 'subproyectos')
ON CONFLICT (modulo_clave, requiere_clave) DO NOTHING;
