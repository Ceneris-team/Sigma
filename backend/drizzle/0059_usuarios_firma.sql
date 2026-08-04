-- Firma registrada por el propio usuario (gabinetista, y luego administrador de
-- contrato) para estampar en el PDF de la cadena de Cerro Verde al exportar.
-- Nunca viaja al Excel (el cliente pidió el Excel sin ninguna firma) — solo el
-- PDF, tomándola del usuario que aprobó la ficha (historial_ficha.accion='aprobada').
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS firma_imagen_url varchar(300);
