-- HU-45: otorgar permiso ausencias:registrar al rol lider_proyecto (BD ya existente sin re-seed)
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre = 'lider_proyecto'
  AND p.modulo = 'ausencias'
  AND p.accion = 'registrar'
  AND NOT EXISTS (
    SELECT 1 FROM roles_permisos rp
    WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
  );
