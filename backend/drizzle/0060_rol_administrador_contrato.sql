-- Rol "Administrador de Contrato" (Cerro Verde): un único usuario (Christopher
-- Begazo). Ve las cadenas ya aprobadas por gabinete y decide, una por una, si
-- las firma — su firma es la definitiva antes de entregarlas al cliente, y
-- va bajo "Responsable de la revisión" en el PDF exportado (nunca en el Excel).
INSERT INTO roles (nombre, etiqueta, descripcion)
SELECT 'administrador_contrato', 'Administrador de Contrato',
  'Firma final de las cadenas de Cerro Verde ya aprobadas por gabinete, antes de entregarlas al cliente.'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'administrador_contrato');
--> statement-breakpoint

-- Reusa el mismo permiso de revisión que gabinete/líder — el alcance real de
-- este rol lo da su propio flujo (bandeja de aprobadas + firmar), no un
-- permiso nuevo.
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre = 'administrador_contrato'
  AND p.modulo = 'campo' AND p.accion = 'fichas_revisar'
  AND NOT EXISTS (
    SELECT 1 FROM roles_permisos rp WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
  );
--> statement-breakpoint

-- historial_ficha: nueva acción 'firmada' — el administrador de contrato
-- confirma/firma una cadena ya aprobada por gabinete (no cambia el estado de
-- la ficha, que sigue 'aprobada'; solo decide si el PDF exportado lleva
-- también su firma).
ALTER TABLE historial_ficha DROP CONSTRAINT IF EXISTS historial_ficha_accion_check;
ALTER TABLE historial_ficha ADD CONSTRAINT historial_ficha_accion_check
  CHECK (accion IN ('aprobada', 'observada', 'anulada', 'enviada', 'editada', 'firmada'));
