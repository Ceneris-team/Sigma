/*
  Revierte 0101: el rol vuelve a llamarse administrador_contrato y se borra
  la columna de alias. Mismo id, así que usuarios y membresías no cambian.

  Los JWT emitidos después de 0101 (rolNombre = 'aprobador_firmante') dejan
  de reconocerse en los @Roles del código viejo: esos usuarios deben volver a
  iniciar sesión.
*/

UPDATE roles
   SET nombre      = 'administrador_contrato',
       etiqueta    = 'Administrador de Contrato',
       descripcion = 'Firma final de las cadenas ya aprobadas por gabinete, antes de entregarlas al cliente.'
 WHERE nombre = 'aprobador_firmante'
   AND NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'administrador_contrato');
--> statement-breakpoint

ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_alias_key;
--> statement-breakpoint

ALTER TABLE roles DROP COLUMN IF EXISTS alias;
