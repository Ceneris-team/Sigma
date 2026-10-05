/*
  Revierte 0096. PIERDE las notificaciones guardadas y deja de crear nuevas;
  el panel mostrará «No hay notificaciones».
*/

DROP TRIGGER IF EXISTS trg_notificar_ficha_registrada ON fichas_monitoreo;
--> statement-breakpoint

DROP FUNCTION IF EXISTS fn_notificar_ficha_registrada();
--> statement-breakpoint

DROP TABLE IF EXISTS notificaciones_espacio;
