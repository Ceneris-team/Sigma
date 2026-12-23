-- SS-307: el monitorista consulta Panel y Jornadas con un permiso propio.
DO $ss307$
BEGIN
  INSERT INTO permisos (modulo, accion, descripcion)
  VALUES ('campo', 'gases_consultar', 'Consultar el panel y las jornadas de análisis de gases')
  ON CONFLICT (modulo, accion) DO NOTHING;

  INSERT INTO roles_permisos (rol_id, permiso_id)
  SELECT r.id, p.id
  FROM roles r CROSS JOIN permisos p
  WHERE r.nombre IN ('monitorista', 'administrador')
    AND p.modulo = 'campo' AND p.accion = 'gases_consultar'
  ON CONFLICT (rol_id, permiso_id) DO NOTHING;

  -- Los perfiles editados por la organización conservan sus permisos.
  UPDATE roles_tenant rt
  SET permisos = array_append(rt.permisos, 'campo:gases_consultar')
  FROM roles r
  WHERE r.id = rt.rol_base_id AND r.nombre IN ('monitorista', 'administrador')
    AND rt.es_base AND rt.version = 1
    AND NOT ('campo:gases_consultar' = ANY(rt.permisos));
END $ss307$;
