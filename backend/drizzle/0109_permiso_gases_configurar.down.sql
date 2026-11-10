DELETE FROM roles_permisos WHERE permiso_id IN (
  SELECT id FROM permisos WHERE modulo = 'campo' AND accion = 'gases_configurar'
);
--> statement-breakpoint
DELETE FROM permisos WHERE modulo = 'campo' AND accion = 'gases_configurar';
