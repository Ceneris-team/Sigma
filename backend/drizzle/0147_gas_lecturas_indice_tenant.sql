-- HU-04 / SIG-745: importar decenas de miles de lecturas no terminaba.
-- Cada fila de gas_lectura_fuentes comprueba (id, tenant_id) en gas_lecturas. Con
-- un índice solo de tenant_id, y estadísticas que aún no conocen a la
-- organización, PostgreSQL recorre todas sus lecturas por cada fila. Con id como
-- segunda columna la comprobación llega a una sola. Sigue empezando por tenant_id,
-- como exige HT-20.
DROP INDEX IF EXISTS public.idx_gas_lecturas_tenant;
CREATE INDEX idx_gas_lecturas_tenant ON public.gas_lecturas (tenant_id, id);
