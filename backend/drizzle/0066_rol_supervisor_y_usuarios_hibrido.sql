-- Rol "Supervisor" + flag `hibrido` en usuarios (Cerro Verde).
--
-- 1) Supervisor: junto con el Líder de Proyecto es quien puede abrir el módulo
--    "Equipo de trabajo" de Cerro Verde (composición de monitoristas /
--    gabinetistas y quién trabaja en modo híbrido). No existía como rol en la
--    tabla `roles`; se crea aquí con el mismo alcance de revisión que el líder.
--
-- 2) usuarios.hibrido: un monitorista o gabinetista marcado como híbrido
--    trabaja en los DOS frentes a la vez — llena fichas en campo y además
--    revisa/aprueba las de gabinete. Es un flag por persona (lo activa el
--    líder/supervisor desde el módulo nuevo), no un modo global: en una misma
--    cuadrilla conviven híbridos y no híbridos.

INSERT INTO roles (nombre, etiqueta, descripcion)
SELECT 'supervisor', 'Supervisor',
  'Supervisión operativa de la cuadrilla: composición del equipo (monitoristas, gabinetistas, híbridos) y revisión de fichas.'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'supervisor');
--> statement-breakpoint

-- Permisos del supervisor. Mismo conjunto de lectura/revisión que el líder de
-- proyecto, sin la gestión de proyectos/cronograma (eso sigue siendo del líder).
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre = 'supervisor'
  AND (p.modulo, p.accion) IN (
    ('personal', 'ver'),
    ('proyectos', 'ver'),
    ('equipos', 'ver'),
    ('campo', 'fichas_ver'),
    ('campo', 'fichas_revisar'),
    ('informes', 'ver'),
    ('informes', 'exportar')
  )
  AND NOT EXISTS (
    SELECT 1 FROM roles_permisos rp WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
  );
--> statement-breakpoint

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS hibrido BOOLEAN NOT NULL DEFAULT FALSE;
--> statement-breakpoint

COMMENT ON COLUMN usuarios.hibrido IS
  'Trabaja como monitorista Y gabinetista a la vez. Lo activa el líder de proyecto o el supervisor desde el módulo "Equipo de trabajo" de Cerro Verde.';
