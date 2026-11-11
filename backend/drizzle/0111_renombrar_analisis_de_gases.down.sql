UPDATE modulos SET etiqueta = 'Análisis de datos' WHERE clave = 'analisis_datos';

UPDATE permisos
SET descripcion = 'Configurar los límites vigentes de cada gas en Análisis de datos'
WHERE modulo = 'campo' AND accion = 'umbrales_editar';
