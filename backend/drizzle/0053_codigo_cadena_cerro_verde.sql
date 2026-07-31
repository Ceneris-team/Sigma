-- El código de cadena de Cerro Verde ({DD.MM}_DOS-{NN}_{superintendencia}_{puesto}_{codSap})
-- es mucho más largo que el formato GLO.SM.xx-xx-xx-xxx de San Martín, que es
-- lo único que cabía en varchar(30).
ALTER TABLE fichas_monitoreo ALTER COLUMN codigo_cadena TYPE varchar(300);
