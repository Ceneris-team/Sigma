/*
  Fase 1, tarea 5 — `usuarios.permisos_version`.

  El problema: el JWT lleva dentro la lista de permisos y dura 8 horas
  (JWT_EXPIRES_IN). Si a alguien le cambian el rol, su token sigue valiendo con
  los permisos viejos hasta que caduque o cierre sesión. En el peor caso, ocho
  horas con permisos que ya no le corresponden.

  La solución: un contador por usuario. El token se firma con el valor que
  tenía al emitirse y la estrategia JWT lo compara con el de la base en cada
  peticion — consulta que YA se hace para ver si la cuenta sigue activa, asi
  que no cuesta ni un viaje mas. Quien cambie un rol sube el contador y el
  token viejo deja de servir en la siguiente peticion.

  ADITIVA: una columna con default. Los tokens ya emitidos no traen el campo y
  la estrategia los acepta a propósito, para no echar a nadie de su turno;
  caducan solos en 8 horas.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'usuarios') THEN
    RAISE EXCEPTION 'No existe la tabla usuarios.';
  END IF;
  RAISE NOTICE 'Verificacion previa OK.';
END $$;
--> statement-breakpoint

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS permisos_version integer NOT NULL DEFAULT 1;
--> statement-breakpoint

COMMENT ON COLUMN usuarios.permisos_version IS
  'Sube cada vez que cambian el rol o las membresias del usuario. Va dentro del JWT y se compara en cada peticion: si no coincide, el token se rechaza y hay que volver a entrar. Corta el retraso de 8 horas de JWT_EXPIRES_IN.';
--> statement-breakpoint

DO $$
DECLARE
  nulos integer;
BEGIN
  SELECT COUNT(*) INTO nulos FROM usuarios WHERE permisos_version IS NULL;
  IF nulos > 0 THEN
    RAISE EXCEPTION 'Quedaron % usuarios con permisos_version NULL.', nulos;
  END IF;
  RAISE NOTICE 'permisos_version lista en todos los usuarios.';
END $$;
