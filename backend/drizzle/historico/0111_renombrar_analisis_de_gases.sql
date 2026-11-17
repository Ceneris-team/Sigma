/*
  El módulo solo trabaja con lecturas de detectores de gases: su nombre visible
  pasa de "Análisis de datos" a "Análisis de gases". La clave analisis_datos, la
  ruta /analisis-datos y las tablas no cambian.
*/
UPDATE modulos SET etiqueta = 'Análisis de gases' WHERE clave = 'analisis_datos';

UPDATE permisos
SET descripcion = 'Configurar los límites vigentes de cada gas en Análisis de gases'
WHERE modulo = 'campo' AND accion = 'umbrales_editar';
