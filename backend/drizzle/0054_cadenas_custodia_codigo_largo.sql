-- Mismo problema que 0053 pero en cadenas_custodia.codigo: al generar el
-- reporte de una ficha de Cerro Verde, generarDesdeFicha() reutiliza el
-- codigo_cadena de la ficha (formato largo de CV) como "codigo" de la cadena
-- de custodia, que seguía limitado a varchar(30) (formato corto GLO.SM de SM).
ALTER TABLE cadenas_custodia ALTER COLUMN codigo TYPE varchar(300);
