/*
  Revierte 0107: los presets vuelven a nombrarse por su motor.
*/

UPDATE presets_ficha SET etiqueta = 'Fichas con PDF por descriptor', orden = 10 WHERE clave = 'sm';
--> statement-breakpoint

UPDATE presets_ficha SET etiqueta = 'Fichas con plantilla Excel', orden = 20 WHERE clave = 'cv';
