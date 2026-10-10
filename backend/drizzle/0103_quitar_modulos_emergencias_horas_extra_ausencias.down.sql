/*
  Revierte 0103. Devuelve al catálogo los módulos `emergencias`, `horas_extra`
  y `ausencias`, APAGADOS en todos los programas (como los dejó 0094 para
  horas_extra y ausencias). Las visibilidades por rol y las dependencias que
  tuvieran no se reconstruyen: hay que encenderlos y asignarlos de nuevo.

  Para que vuelvan a funcionar también hay que restaurar el código retirado
  (páginas del frontend y endpoints del backend) desde git.
*/

INSERT INTO modulos (clave, etiqueta, descripcion, icono, ruta_base, orden, es_core) VALUES
  ('emergencias', 'Emergencias',             'Ausencias urgentes y registro de interrupciones.', 'emergency',  'emergencias', 70,  FALSE),
  ('horas_extra', 'Horas extra',             'Solicitud y aprobación de horas extra.',           'more_time',  'horas-extra', 90,  FALSE),
  ('ausencias',   'Solicitudes de ausencia', 'Bandeja de aprobación de permisos y vacaciones.',  'event_busy', 'ausencias',   100, FALSE)
ON CONFLICT (clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
SELECT p.id, m.clave, FALSE
  FROM programas p
 CROSS JOIN (VALUES ('emergencias'), ('horas_extra'), ('ausencias')) AS m(clave)
ON CONFLICT (programa_id, modulo_clave) DO NOTHING;
