\pset format unaligned
\pset tuples_only on
RESET app.tenant_id;
SELECT 'vista sin contexto=' || count(*) FROM retencion_recursos_vivos;
SET app.tenant_id = '6d765758-1d36-4595-8f1f-d4a7171011ed';
SELECT 'vista con tenant SM=' || count(*) FROM retencion_recursos_vivos;
SET app.tenant_id = 'be693524-66db-4d6a-b003-4207339cd023';
SELECT 'vista con tenant MINSUR=' || count(*) FROM retencion_recursos_vivos;
BEGIN;
SET LOCAL ROLE sigma_plataforma;
SELECT 'vista como sigma_plataforma=' || count(*) FROM retencion_recursos_vivos;
ROLLBACK;
