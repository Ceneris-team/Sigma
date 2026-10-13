/*
  Fase 3b, tarea 5: el rol `administrador_contrato` (0060, nacido para un
  solo cliente y "un único usuario") pasa a ser el rol genérico
  `aprobador_firmante`.

  - Se RENOMBRA la fila (mismo id): usuarios, membresías
    (usuario_programa_rol), permisos (roles_permisos) y visibilidad
    (programa_rol_modulos) apuntan por id y siguen intactos.
  - `roles.alias`: el nombre viejo queda guardado en la fila. Un JWT emitido
    antes de esta migración trae rolNombre = 'administrador_contrato'; el
    backend lo traduce por este alias al validar el token, así que ninguna
    sesión abierta se invalida.
  - Se asigna por programa (usuario_programa_rol) como cualquier otro rol. La
    capacidad de firma final ya no sale del nombre del rol sino del preset del
    programa (presets_ficha.firma_final, 0098).

  ADITIVA (una columna) más un UPDATE de nombre/etiqueta que no pierde datos.
  Idempotente: si el rol ya se llama aprobador_firmante no hace nada; si no
  existía ninguno de los dos (base nueva), lo crea.
*/

ALTER TABLE roles ADD COLUMN IF NOT EXISTS alias varchar(50);
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roles_alias_key') THEN
    ALTER TABLE roles ADD CONSTRAINT roles_alias_key UNIQUE (alias);
  END IF;
END $$;
--> statement-breakpoint

COMMENT ON COLUMN roles.alias IS
  'Nombre anterior del rol. Un JWT con este nombre se traduce al nombre actual al validarse.';
--> statement-breakpoint

UPDATE roles
   SET nombre      = 'aprobador_firmante',
       etiqueta    = 'Aprobador / Firmante',
       descripcion = 'Firma final de las cadenas ya aprobadas por gabinete, en los programas cuyo preset tiene firma final.',
       alias       = 'administrador_contrato'
 WHERE nombre = 'administrador_contrato'
   AND NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'aprobador_firmante');
--> statement-breakpoint

INSERT INTO roles (nombre, etiqueta, descripcion, alias)
SELECT 'aprobador_firmante', 'Aprobador / Firmante',
       'Firma final de las cadenas ya aprobadas por gabinete, en los programas cuyo preset tiene firma final.',
       'administrador_contrato'
 WHERE NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'aprobador_firmante');
--> statement-breakpoint

/* Mismo permiso que le dio 0060 (revisión de fichas), por si el rol se acaba de crear. */
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
 CROSS JOIN permisos p
 WHERE r.nombre = 'aprobador_firmante'
   AND p.modulo = 'campo' AND p.accion = 'fichas_revisar'
   AND NOT EXISTS (SELECT 1 FROM roles_permisos rp WHERE rp.rol_id = r.id AND rp.permiso_id = p.id);
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM roles WHERE nombre = 'administrador_contrato') THEN
    RAISE EXCEPTION 'Sigue existiendo un rol administrador_contrato junto a aprobador_firmante: revisa a mano.';
  END IF;
  RAISE NOTICE 'Rol aprobador_firmante listo.';
END $$;
