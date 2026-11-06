-- SIG-29: configurar gases es distinto de consultar las fichas.
-- El permiso anterior se conserva para compatibilidad y para el rollback.
INSERT INTO permisos (modulo, accion, descripcion)
VALUES ('campo', 'gases_configurar', 'Configurar umbrales y justificaciones de gases')
ON CONFLICT (modulo, accion) DO NOTHING;
--> statement-breakpoint

-- Conserva las asignaciones explícitas del permiso de configuración anterior.
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT rp.rol_id, nuevo.id
FROM roles_permisos rp
JOIN permisos anterior ON anterior.id = rp.permiso_id
CROSS JOIN permisos nuevo
WHERE anterior.modulo = 'campo' AND anterior.accion = 'umbrales_editar'
  AND nuevo.modulo = 'campo' AND nuevo.accion = 'gases_configurar'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;
--> statement-breakpoint

INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permisos p
WHERE r.nombre IN ('administrador', 'lider_proyecto')
  AND p.modulo = 'campo' AND p.accion = 'gases_configurar'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;
