-- SS-12 / DEF-36. Preservar concesiones personalizadas antes de retirar el alias.
-- Una sentencia DO: migración atómica e idempotente incluso con el runner manual.
DO $ss12$
BEGIN
  INSERT INTO permisos(modulo, accion, descripcion)
  VALUES ('campo', 'gases_configurar', 'Configurar umbrales y justificaciones de gases')
  ON CONFLICT (modulo, accion) DO NOTHING;

  INSERT INTO roles_permisos(rol_id, permiso_id)
  SELECT rp.rol_id, nuevo.id FROM roles_permisos rp
  JOIN permisos anterior ON anterior.id = rp.permiso_id
  CROSS JOIN permisos nuevo
  WHERE anterior.modulo='campo' AND anterior.accion='umbrales_editar'
    AND nuevo.modulo='campo' AND nuevo.accion='gases_configurar'
  ON CONFLICT (rol_id, permiso_id) DO NOTHING;

  UPDATE roles_tenant r SET permisos = ARRAY(
    SELECT DISTINCT CASE WHEN p='campo:umbrales_editar'
      THEN 'campo:gases_configurar' ELSE p END
    FROM unnest(r.permisos) AS p ORDER BY 1
  ), version=version+1, actualizado_en=now()
  WHERE 'campo:umbrales_editar'=ANY(r.permisos);

  DELETE FROM roles_permisos WHERE permiso_id IN (
    SELECT id FROM permisos WHERE modulo='campo' AND accion='umbrales_editar'
  );
  DELETE FROM permisos WHERE modulo='campo' AND accion='umbrales_editar';
END $ss12$;
