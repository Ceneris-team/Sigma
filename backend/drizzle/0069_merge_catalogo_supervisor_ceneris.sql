-- Revierte 0068: "Supervisor de Ceneris" (paso "Condiciones ambientales") y
-- "Supervisor responsable" (pie de ficha) vuelven a ser el mismo rol y
-- comparten catálogo único `dosimetria_supervisor_responsable` (pedido
-- explícito del cliente: quiere administrar una sola lista para ambos, y que
-- el valor elegido en Condiciones Ambientales prellene el pie de la ficha).
--
-- Copia a `dosimetria_supervisor_responsable` cualquier nombre que se haya
-- agregado solo en `cv_condiciones_ambientales_supervisor_ceneris` desde el
-- split de 0068, para no perder datos cargados por el administrador mientras
-- estuvieron separados. La fila vieja se deja tal cual (sin leerse ya desde
-- el frontend) en vez de borrarla, por si hace falta auditar el histórico.
INSERT INTO catalogo_opciones (campo, valor, orden, activo)
SELECT 'dosimetria_supervisor_responsable', valor, orden, activo
FROM catalogo_opciones
WHERE campo = 'cv_condiciones_ambientales_supervisor_ceneris'
ON CONFLICT (campo, valor) DO NOTHING;
