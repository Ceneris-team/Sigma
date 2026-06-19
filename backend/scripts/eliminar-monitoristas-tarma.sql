-- ============================================================
-- Script: eliminar-monitoristas-tarma.sql
-- Descripción: Revierte la inserción de los 3 usuarios monitoristas
--              creados por crear-monitoristas-tarma.sql.
-- ATENCIÓN: Esto elimina permanentemente los usuarios y sus sesiones.
-- ============================================================

BEGIN;

DELETE FROM public.sesiones
WHERE usuario_id IN (
    '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f'::uuid,
    'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a'::uuid,
    'f801ad35-ee31-407d-9103-3c7acd687045'::uuid
);

DELETE FROM public.usuarios
WHERE id IN (
    '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f'::uuid,
    'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a'::uuid,
    'f801ad35-ee31-407d-9103-3c7acd687045'::uuid
);

COMMIT;
