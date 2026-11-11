-- HU-15 / HT-92: quitar el trigger heredado que bloqueaba el login 30 minutos.
--
-- `trg_bloqueo_login_fallido` venía de `sigma_schema.sql` (esquema inicial de
-- mayo, ya retirado del repo). Las bases creadas con ese archivo lo conservan:
-- al llegar `intentos_fallidos` a 5 fija `bloqueado_hasta = now() + 30 min` y
-- pisa lo que calcula `registrarFalloLogin`, que respeta la política
-- configurable (`LOGIN_BLOQUEO_MINUTOS`, 15 por defecto) y el reinicio tras un
-- bloqueo vencido. Con el trigger, el bloqueo dura siempre 30 minutos y un
-- fallo después de vencer vuelve a bloquear de inmediato.
--
-- El bloqueo vive entero en el servicio (bloqueo-login.ts). Idempotente: en una
-- base sin el trigger no hace nada.
DROP TRIGGER IF EXISTS trg_bloqueo_login_fallido ON usuarios;
--> statement-breakpoint
DROP FUNCTION IF EXISTS fn_bloqueo_login_fallido();
