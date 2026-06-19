-- ============================================================
-- Script: crear-monitoristas-tarma.sql
-- Descripción: Inserta 3 usuarios monitoristas para generar
--              fichas de campo en producción.
-- Rol usado: monitorista (id = 35e68c9f-34d8-46a1-8ba5-1a31ab86bd11)
-- Password temporal para los 3 usuarios: Monitorista2026!
-- Hash bcrypt (cost 12): $2b$12$577WVHqdPp34JgC/djtxB.j6lDicSUCVU1vNFM3x0YfabuS9z9ire
-- ============================================================
-- ADVERTENCIA: Este script contiene caracteres '$'. Si lo ejecutas
-- a traves de PowerShell/bash sin cuidado, el shell puede interpolar
-- parte del hash y truncar la contrasena. Se recomienda usar el
-- script TypeScript: crear-monitoristas-tarma.ts
-- ============================================================

BEGIN;

-- 1. Verificar que el rol monitorista existe
DO $$
DECLARE
    v_rol_id UUID;
BEGIN
    SELECT id INTO v_rol_id FROM public.roles WHERE nombre = 'monitorista';
    IF v_rol_id IS NULL THEN
        RAISE EXCEPTION 'Rol monitorista no encontrado en public.roles';
    END IF;
    IF v_rol_id <> '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11'::uuid THEN
        RAISE WARNING 'El ID del rol monitorista en la BD (%) difiere del esperado. Revisa el script.', v_rol_id;
    END IF;
END $$;

-- 2. Insertar 3 usuarios monitoristas
-- Reemplaza nombres, apellidos y emails antes de ejecutar en producción.
-- Si un email ya existe, se omite la inserción (ON CONFLICT DO NOTHING).

INSERT INTO public.usuarios (
    id,
    rol_id,
    nombres,
    apellidos,
    email,
    password_hash,
    activo,
    ultimo_acceso,
    intentos_fallidos,
    bloqueado_hasta,
    token_reset,
    token_reset_expira,
    created_at,
    updated_at,
    personal_id
) VALUES
(
    '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f'::uuid,
    '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11'::uuid,
    'Monitorista',
    'Uno',
    'monitorista1@sigma.pe',
    '$2b$12$577WVHqdPp34JgC/djtxB.j6lDicSUCVU1vNFM3x0YfabuS9z9ire',
    true,
    NULL,
    0,
    NULL,
    NULL,
    NULL,
    NOW(),
    NOW(),
    NULL
),
(
    'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a'::uuid,
    '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11'::uuid,
    'Monitorista',
    'Dos',
    'monitorista2@sigma.pe',
    '$2b$12$577WVHqdPp34JgC/djtxB.j6lDicSUCVU1vNFM3x0YfabuS9z9ire',
    true,
    NULL,
    0,
    NULL,
    NULL,
    NULL,
    NOW(),
    NOW(),
    NULL
),
(
    'f801ad35-ee31-407d-9103-3c7acd687045'::uuid,
    '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11'::uuid,
    'Monitorista',
    'Tres',
    'monitorista3@sigma.pe',
    '$2b$12$577WVHqdPp34JgC/djtxB.j6lDicSUCVU1vNFM3x0YfabuS9z9ire',
    true,
    NULL,
    0,
    NULL,
    NULL,
    NULL,
    NOW(),
    NOW(),
    NULL
)
ON CONFLICT (email) DO NOTHING;

-- 3. Confirmar inserciones
SELECT id, nombres, apellidos, email, activo, created_at
FROM public.usuarios
WHERE id IN (
    '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f'::uuid,
    'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a'::uuid,
    'f801ad35-ee31-407d-9103-3c7acd687045'::uuid
)
ORDER BY email;

COMMIT;
