-- "Supervisor de Ceneris" (paso "Condiciones ambientales", ver
-- CondicionesAmbientalesModal.tsx) pasa a tener su propio catálogo
-- `cv_condiciones_ambientales_supervisor_ceneris`, en vez de reutilizar
-- `dosimetria_supervisor_responsable` (el "Supervisor responsable" del pie de
-- ficha): son roles distintos y hasta ahora compartían la misma lista, así
-- que editar uno desde /inicioCV/catalogos afectaba al otro sin querer.
-- Se copian los valores activos actuales para no dejar el desplegable vacío.
INSERT INTO catalogo_opciones (campo, valor, orden, activo)
SELECT 'cv_condiciones_ambientales_supervisor_ceneris', valor, orden, activo
FROM catalogo_opciones
WHERE campo = 'dosimetria_supervisor_responsable'
ON CONFLICT (campo, valor) DO NOTHING;
