/*
  Fase 1, tarea 4 — un usuario puede tener un rol DISTINTO en cada programa.

  Hoy el rol vive en `usuarios.rol_id`: uno solo, global. Si mañana la misma
  persona es gabinetista en Cerro Verde y líder de proyecto en San Martín, no
  hay dónde escribirlo. Esta tabla lo permite.

  ADITIVA. No borra ni cambia nada: `usuarios.rol_id` y `usuarios.programa_id`
  se quedan donde están y siguen siendo la fuente de verdad mientras el código
  las lea. La tabla nueva se rellena a partir de ellas.

  El owner NO recibe membresía: su `programa_id` es NULL porque no pertenece a
  un programa, entra en todos. Quien resuelva el rol efectivo tiene que caer a
  `usuarios.rol_id` cuando no encuentre membresía.

  OJO: el runner ejecuta cada bloque por separado y SIN transacción envolvente.
  Por eso la comprobación va primero y cada bloque es idempotente por su cuenta.
*/

DO $$
DECLARE
  huerfanos integer;
  detalle   text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'programas') THEN
    RAISE EXCEPTION 'No existe la tabla programas. Aplica antes 0048/0073.';
  END IF;

  SELECT COUNT(*), string_agg(DISTINCT u.email, ', ')
    INTO huerfanos, detalle
    FROM usuarios u
   WHERE u.programa_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM programas g WHERE g.id = u.programa_id);

  IF huerfanos > 0 THEN
    RAISE EXCEPTION
      'Hay % usuario(s) cuyo programa_id no existe en programas: %. La clave ajena fallaria a medio camino.',
      huerfanos, detalle;
  END IF;

  RAISE NOTICE 'Verificacion previa OK: ningun usuario apunta a un programa inexistente.';
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS usuario_programa_rol (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL,
  programa_id uuid NOT NULL,
  rol_id      uuid NOT NULL,
  activo      boolean NOT NULL DEFAULT TRUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuario_programa_rol_usuario_id_fkey') THEN
    ALTER TABLE usuario_programa_rol
      ADD CONSTRAINT usuario_programa_rol_usuario_id_fkey
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuario_programa_rol_programa_id_fkey') THEN
    ALTER TABLE usuario_programa_rol
      ADD CONSTRAINT usuario_programa_rol_programa_id_fkey
      FOREIGN KEY (programa_id) REFERENCES programas(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuario_programa_rol_rol_id_fkey') THEN
    ALTER TABLE usuario_programa_rol
      ADD CONSTRAINT usuario_programa_rol_rol_id_fkey
      FOREIGN KEY (rol_id) REFERENCES roles(id);
  END IF;
END $$;
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS usuario_programa_rol_usuario_programa_key
  ON usuario_programa_rol (usuario_id, programa_id);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_usuario_programa_rol_usuario
  ON usuario_programa_rol (usuario_id) WHERE activo = TRUE;
--> statement-breakpoint

COMMENT ON TABLE usuario_programa_rol IS
  'Rol de un usuario DENTRO de un programa. Mientras el codigo lea usuarios.rol_id, las dos se mantienen sincronizadas. El owner no tiene fila: entra en todos los programas con su rol global.';
--> statement-breakpoint

COMMENT ON COLUMN usuario_programa_rol.activo IS
  'Membresia vigente. No es el estado de la cuenta: eso es usuarios.activo, que lo comprueba el login.';
--> statement-breakpoint

INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id)
SELECT u.id, u.programa_id, u.rol_id
  FROM usuarios u
 WHERE u.programa_id IS NOT NULL
ON CONFLICT (usuario_id, programa_id) DO NOTHING;
--> statement-breakpoint

DO $$
DECLARE
  esperadas integer;
  creadas   integer;
  desfase   integer;
BEGIN
  SELECT COUNT(*) INTO esperadas FROM usuarios WHERE programa_id IS NOT NULL;
  SELECT COUNT(*) INTO creadas FROM usuario_programa_rol;

  IF creadas < esperadas THEN
    RAISE EXCEPTION
      'Faltan membresias: se esperaban al menos % y hay %.', esperadas, creadas;
  END IF;

  SELECT COUNT(*) INTO desfase
    FROM usuarios u
    JOIN usuario_programa_rol m
      ON m.usuario_id = u.id AND m.programa_id = u.programa_id
   WHERE m.rol_id <> u.rol_id;

  IF desfase > 0 THEN
    RAISE WARNING
      '% membresia(s) tienen un rol distinto al de usuarios.rol_id. Si ya se editaron a mano es lo esperado; si no, revisalo.',
      desfase;
  END IF;

  RAISE NOTICE 'Membresias listas: % usuarios con programa, % filas en usuario_programa_rol.', esperadas, creadas;
END $$;
