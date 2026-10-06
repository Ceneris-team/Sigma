/*
  Revierte 0105. Devuelve `admin_monitoristas` al catálogo, APAGADO en todos
  los programas. Las visibilidades por rol no se reconstruyen. Para que el
  menú vuelva a tratarlo como módulo aparte hay que restaurar también el
  código del frontend y del controlador desde git.
*/

INSERT INTO modulos (clave, etiqueta, descripcion, icono, ruta_base, orden, es_core) VALUES
  ('admin_monitoristas', 'Administrar monitoristas', 'Alta y gestión de monitoristas y líderes.', 'manage_accounts', 'monitoristas', 200, FALSE)
ON CONFLICT (clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
SELECT p.id, 'admin_monitoristas', FALSE
  FROM programas p
ON CONFLICT (programa_id, modulo_clave) DO NOTHING;
