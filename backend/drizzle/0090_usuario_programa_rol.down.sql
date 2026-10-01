/*
  Revierte 0090. Borra la tabla de membresias completa.

  Es seguro mientras `usuarios.rol_id` y `usuarios.programa_id` sigan
  sincronizadas, porque entonces la tabla es un espejo y se puede reconstruir
  volviendo a aplicar 0090.

  DEJA DE SER SEGURO en cuanto exista una sola membresia que no se pueda
  deducir de `usuarios`: un usuario con rol distinto en dos programas. Ese dato
  solo vive aqui y no habria de donde recuperarlo.
*/

DO $$
DECLARE
  solo_aqui integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'usuario_programa_rol') THEN
    RAISE NOTICE 'La tabla usuario_programa_rol no existe: nada que revertir.';
    RETURN;
  END IF;

  SELECT COUNT(*) INTO solo_aqui
    FROM usuario_programa_rol m
   WHERE NOT EXISTS (
     SELECT 1 FROM usuarios u
      WHERE u.id = m.usuario_id
        AND u.programa_id = m.programa_id
        AND u.rol_id = m.rol_id
   );

  IF solo_aqui > 0 THEN
    RAISE EXCEPTION
      'Hay % membresia(s) que no se pueden deducir de usuarios: se perderian. Expórtalas antes de revertir.',
      solo_aqui;
  END IF;
END $$;
--> statement-breakpoint

DROP TABLE IF EXISTS usuario_programa_rol;
