/*
  Revierte 0100. Quita el módulo `subproyectos` del catálogo; sus filas en
  programa_modulos, programa_rol_modulos y modulo_dependencias caen por
  ON DELETE CASCADE.

  Un programa que lo tuviera APAGADO vuelve a ver la pestaña de subproyectos:
  sin el módulo, la pestaña no tiene interruptor.
*/

DELETE FROM modulos WHERE clave = 'subproyectos';
