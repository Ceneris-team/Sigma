/*
  Editar los límites vigentes de un gas en Análisis de datos deja de heredar el
  permiso de consulta (campo.fichas_revisar). Hasta aquí, cualquiera que
  pudiera abrir la pantalla podía mover un setpoint del estándar (DEF-01,
  CP-035).

  - Nuevo permiso campo.umbrales_editar.
  - Lo reciben administrador y lider_proyecto. Gabinete y supervisor siguen
    viendo y revisando, pero no configuran límites.
  - El owner no necesita fila: recibe el catálogo completo al iniciar sesión.

  Las sesiones abiertas no lo ven hasta volver a entrar: el permiso viaja en el
  JWT.

  Idempotente.
*/

INSERT INTO permisos (modulo, accion, descripcion)
SELECT 'campo', 'umbrales_editar', 'Configurar los límites vigentes de cada gas en Análisis de datos'
WHERE NOT EXISTS (
  SELECT 1 FROM permisos WHERE modulo = 'campo' AND accion = 'umbrales_editar'
);
--> statement-breakpoint

INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre IN ('administrador', 'lider_proyecto')
  AND p.modulo = 'campo' AND p.accion = 'umbrales_editar'
  AND NOT EXISTS (
    SELECT 1 FROM roles_permisos rp WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
  );
