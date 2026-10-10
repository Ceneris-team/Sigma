/* Revierte 0097: quita el CHECK y devuelve admin_monitoristas a 'admin/monitoristas'. */

ALTER TABLE modulos DROP CONSTRAINT IF EXISTS modulos_ruta_base_no_reservada;
--> statement-breakpoint

UPDATE modulos SET ruta_base = 'admin/monitoristas'
 WHERE clave = 'admin_monitoristas' AND ruta_base = 'monitoristas';
