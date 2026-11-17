-- HU-19 (SIG-227, SIG-228): sesiones con refresh token rotativo, cierre en
-- todos los dispositivos y recuperación de contraseña por correo.
--
-- `sesiones` venía del esquema inicial pero nadie la llenaba: el login emitía
-- un JWT de 8 horas sin registro alguno. Desde HU-19 cada inicio de sesión es
-- una fila; el JWT de acceso dura minutos y lleva su id (`sid`), y el refresh
-- token (opaco, en cookie HttpOnly) se guarda solo como hash SHA-256.
--
--   token_hash           hash del refresh token VIGENTE de la sesión.
--   token_hash_anterior  el que se acaba de rotar. Si vuelve a presentarse
--                        pasada la gracia, alguien lo copió: se cierra la sesión.
--   rotada_en            cuándo se rotó por última vez (para la gracia entre
--                        pestañas que refrescan a la vez).
--   expira_absoluta_en   tope de vida de la sesión aunque se siga usando.
--   programa_id          espacio activo, para que el refresco reemita el token
--                        con el rol de ese espacio (POST /auth/cambiar-programa).
--   motivo_cierre        logout | cerrar_todas | reuso_refresh |
--                        restablecer_contrasena | contrasena_admin | cuenta_inactiva
--
-- `usuarios.sesiones_revocadas_en`: un JWT emitido antes de esta marca no vale.
-- Cubre los tokens de 8 h sin `sid` emitidos antes del despliegue.
--
-- `usuarios.token_reset` (ya existía, sin uso) guarda el hash SHA-256 del
-- token del enlace de recuperación, nunca el token.
--
-- Idempotente.
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS token_hash_anterior varchar(255);
--> statement-breakpoint
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS rotada_en timestamptz;
--> statement-breakpoint
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS ultimo_uso_en timestamptz;
--> statement-breakpoint
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS expira_absoluta_en timestamptz;
--> statement-breakpoint
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS programa_id uuid;
--> statement-breakpoint
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS motivo_cierre varchar(30);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_sesiones_token_hash_anterior
  ON sesiones (token_hash_anterior)
  WHERE token_hash_anterior IS NOT NULL;
--> statement-breakpoint
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sesiones_revocadas_en timestamptz;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_usuarios_token_reset
  ON usuarios (token_reset)
  WHERE token_reset IS NOT NULL;
