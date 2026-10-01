/*
  Revierte 0091.

  Quitar la columna invalida nada: los tokens que la llevan dentro siguen
  siendo válidos, porque la estrategia JWT acepta los que no la traen y, sin
  columna, no hay con qué comparar. Se vuelve al retraso de 8 horas.
*/

ALTER TABLE usuarios DROP COLUMN IF EXISTS permisos_version;
