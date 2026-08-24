-- Catálogo de agentes de higiene de San Martín, explícito en la BD.
--
-- `agentes_monitoreo` es una tabla ÚNICA para toda la plataforma y tiene
-- `nombre` con constraint UNIQUE, así que los agentes que San Martín y Cerro
-- Verde comparten (Dosimetría, Sonometría, Iluminación, Humos Metálicos, ...)
-- son literalmente LA MISMA FILA: las pantallas de CV la buscan por nombre
-- exacto. Por eso no sirve una columna "cliente" — una fila puede pertenecer a
-- los dos catálogos a la vez.
--
-- La marca es entonces por catálogo, no por cliente: `catalogo_san_martin`
-- señala las filas que forman el catálogo de San Martín (hoy 17 activas). Todo
-- lo que Cerro Verde agregue después entra con FALSE por defecto y nunca se
-- cuela en /campo, /informes, /metas-monitoreo ni en el contador de agentes
-- del selector de espacios.
--
-- Cerro Verde NO se toca: sigue resolviendo sus agentes por nombre contra
-- `GET /monitoreo/agentes`, que se deja sin filtrar a propósito.
--
-- Las fichas nunca estuvieron mezcladas: `fichas_monitoreo` lleva
-- `proyecto_id`, y todos los conteos de Informes ya filtran por proyecto. Lo
-- único que se mezclaba era el CATÁLOGO listado.
ALTER TABLE agentes_monitoreo
  ADD COLUMN IF NOT EXISTS catalogo_san_martin boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE agentes_monitoreo
   SET catalogo_san_martin = TRUE
 WHERE nombre IN (
   'Dosimetría',
   'Sonometría',
   'Vibración Mano Brazo',
   'Vibración Cuerpo Completo',
   'Estrés Térmico por Frío',
   'Estrés Térmico por Calor',
   'Radiación UV',
   'Iluminación',
   'Partículas Inhalables',
   'Partículas Respirables',
   'Sílice',
   'Gases',
   'COV',
   'Humos Metálicos',
   'Biológicos',
   'F. Disergonómicos',
   'F. Psicosociales',
   'Ergonomía',
   'Compuestos Mecánicos Volátiles',
   'Uso de Pantallas de Visualización'
 );
