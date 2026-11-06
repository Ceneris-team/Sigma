/*
  HU-16: al actualizar una base antigua, 0094 puede ejecutarse antes de que
  la siembra RBAC cree `administrador` y `lider_proyecto`. Sin su fila en
  programa_rol_modulos, el proxy devuelve 404 aunque tengan permiso para
  configurar gases. Completa solo filas ausentes con la misma matriz de 0094;
  nunca altera una visibilidad elegida por el administrador del espacio.
*/
INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
SELECT p.id, r.id, m.clave,
       CASE
         WHEN r.nombre = 'owner' THEN TRUE
         WHEN p.preset_ficha = 'SM' THEN
           CASE
             WHEN r.nombre = 'monitorista' THEN m.clave IN ('campo', 'informes', 'mi_firma', 'equipos')
             WHEN m.clave = 'admin_monitoristas' THEN r.nombre IN ('administrador', 'lider_proyecto')
             ELSE TRUE
           END
         ELSE
           CASE m.clave
             WHEN 'equipo_trabajo'     THEN r.nombre IN ('lider_proyecto', 'supervisor')
             WHEN 'catalogos'          THEN r.nombre = 'supervisor'
             WHEN 'cadenas_por_firmar' THEN r.nombre IN ('administrador_contrato', 'aprobador_firmante')
             WHEN 'mi_firma'           THEN r.nombre IN ('administrador_contrato', 'aprobador_firmante')
             WHEN 'base_datos'         THEN r.nombre IN ('gabinete', 'administrador_contrato', 'aprobador_firmante')
             ELSE TRUE
           END
       END
FROM programas p CROSS JOIN roles r CROSS JOIN modulos m
ON CONFLICT (programa_id, rol_id, modulo_clave) DO NOTHING;
