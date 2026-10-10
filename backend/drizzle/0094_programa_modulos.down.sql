/*
  Revierte 0094. PIERDE la configuración de módulos y de visibilidad por rol
  que se haya editado desde la UI después de aplicar 0094; la siembra original
  se recupera volviendo a aplicarla.
*/

DROP TABLE IF EXISTS programa_rol_modulos;
--> statement-breakpoint

DROP TABLE IF EXISTS programa_modulos;
