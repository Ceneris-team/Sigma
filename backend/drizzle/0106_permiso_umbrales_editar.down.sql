/*
  Revierte 0106: quita el permiso campo.umbrales_editar y sus asignaciones.
  Editar un umbral vuelve a pedir solo el permiso de la clase.
*/

DELETE FROM roles_permisos
WHERE permiso_id IN (
  SELECT id FROM permisos WHERE modulo = 'campo' AND accion = 'umbrales_editar'
);
--> statement-breakpoint

DELETE FROM permisos WHERE modulo = 'campo' AND accion = 'umbrales_editar';
