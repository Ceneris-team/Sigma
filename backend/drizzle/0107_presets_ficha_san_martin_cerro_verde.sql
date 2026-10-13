/*
  Los presets de ficha se nombran por el programa del que salen, como los
  conoce quien configura un espacio: San Martín (PDF) primero y Cerro Verde
  (Excel) después. Hasta aquí se llamaban por su motor ("Fichas con PDF por
  descriptor", "Fichas con plantilla Excel") y no se sabía cuál era cuál.

  Solo cambian `etiqueta` y `orden`: la clave ('sm', 'cv') y el motor siguen
  igual, así que ningún programa ni ficha cambia de preset.
*/

UPDATE presets_ficha SET etiqueta = 'San Martín (PDF)', orden = 10 WHERE clave = 'sm';
--> statement-breakpoint

UPDATE presets_ficha SET etiqueta = 'Cerro Verde (Excel)', orden = 20 WHERE clave = 'cv';
