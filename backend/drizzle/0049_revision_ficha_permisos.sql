-- Revisión de fichas (Cerro Verde y San Martín): agrega la acción 'enviada' al historial
-- (envío explícito a revisión, distinto del auto-completado por firmas) y el permiso
-- campo.fichas_revisar para aprobar/observar/anular, otorgado a gabinete, lider_proyecto
-- y administrador.
ALTER TABLE historial_ficha DROP CONSTRAINT IF EXISTS historial_ficha_accion_check;
--> statement-breakpoint
ALTER TABLE historial_ficha ADD CONSTRAINT historial_ficha_accion_check
  CHECK (accion IN ('aprobada', 'observada', 'anulada', 'enviada'));
--> statement-breakpoint
INSERT INTO permisos (modulo, accion, descripcion)
SELECT 'campo', 'fichas_revisar', 'Aprobar, observar o anular fichas de campo (revisor)'
WHERE NOT EXISTS (
  SELECT 1 FROM permisos WHERE modulo = 'campo' AND accion = 'fichas_revisar'
);
--> statement-breakpoint
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre IN ('gabinete', 'lider_proyecto', 'administrador')
  AND p.modulo = 'campo' AND p.accion = 'fichas_revisar'
  AND NOT EXISTS (
    SELECT 1 FROM roles_permisos rp WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
  );
