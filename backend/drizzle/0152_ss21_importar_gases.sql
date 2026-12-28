-- SS-21: permiso para identificar detectores e importar lotes de gases.
DO $ss21$
BEGIN
  INSERT INTO permisos (modulo, accion, descripcion)
  VALUES ('campo', 'gases_importar', 'Identificar detectores e importar lotes de gases')
  ON CONFLICT (modulo, accion) DO NOTHING;

  INSERT INTO roles_permisos (rol_id, permiso_id)
  SELECT r.id, p.id
  FROM roles r CROSS JOIN permisos p
  WHERE r.nombre IN ('monitorista', 'administrador')
    AND p.modulo = 'campo' AND p.accion = 'gases_importar'
  ON CONFLICT (rol_id, permiso_id) DO NOTHING;

  -- Los perfiles editados por la organización conservan sus permisos.
  UPDATE roles_tenant rt
  SET permisos = array_append(rt.permisos, 'campo:gases_importar')
  FROM roles r
  WHERE r.id = rt.rol_base_id AND r.nombre IN ('monitorista', 'administrador')
    AND rt.es_base AND rt.version = 1
    AND NOT ('campo:gases_importar' = ANY(rt.permisos));
END $ss21$;
