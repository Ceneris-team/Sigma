-- cadenas_custodia.codigo era varchar(20), pero el formato real
-- SM-0000-XXX-0000-0000 (proyecto-sigla-contador-año) puede llegar a 21
-- caracteres, causando "el valor es demasiado largo para el tipo
-- character varying(20)" al generar la cadena de custodia. Se alinea
-- con fichas_monitoreo.codigo_cadena, que ya usa varchar(30).
ALTER TABLE cadenas_custodia ALTER COLUMN codigo TYPE varchar(30);
