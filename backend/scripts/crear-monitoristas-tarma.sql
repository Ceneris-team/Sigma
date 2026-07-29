-- ============================================================
-- Script: crear-monitoristas-tarma.sql
-- Descripción: Inserta 3 usuarios monitoristas para generar
--              fichas de campo en producción.
-- Rol usado: monitorista (id = 35e68c9f-34d8-46a1-8ba5-1a31ab86bd11)
-- Contraseñas temporales (cada una con su propio hash bcrypt cost 12):
--   icuripuri@sigma.pe:  y+Kvd-X46+M7t$Me5M
--   vpuma@sigma.pe:      UM#@A+9MrX9373so2R
--   jrodriguez@sigma.pe: j?oYx4Umg2*%PH9Nv*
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

-- 2. Renombrar los correos genéricos previos, si las cuentas ya existen.
-- Idempotente: si el correo nuevo ya está en uso, no toca ninguna fila.
UPDATE public.usuarios SET email = 'icuripuri@sigma.pe', updated_at = NOW()
 WHERE email = 'monitorista1@sigma.pe'
   AND NOT EXISTS (SELECT 1 FROM public.usuarios u2 WHERE u2.email = 'icuripuri@sigma.pe');
UPDATE public.usuarios SET email = 'vpuma@sigma.pe', updated_at = NOW()
 WHERE email = 'monitorista2@sigma.pe'
   AND NOT EXISTS (SELECT 1 FROM public.usuarios u2 WHERE u2.email = 'vpuma@sigma.pe');
UPDATE public.usuarios SET email = 'jrodriguez@sigma.pe', updated_at = NOW()
 WHERE email = 'monitorista3@sigma.pe'
   AND NOT EXISTS (SELECT 1 FROM public.usuarios u2 WHERE u2.email = 'jrodriguez@sigma.pe');

-- 3. Insertar los 3 usuarios monitoristas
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
    'Israel',
    'Curipuri Curo',
    'icuripuri@sigma.pe',
    '$2b$12$yTsX.dXgf7zgKhbpS6oq4u.BhV8S.RgRod6ZCCe4s7A0ggG5P.bnC',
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
    'Vladimir',
    'Puma Sandoval',
    'vpuma@sigma.pe',
    '$2b$12$2aPFo95CWP/a4wNYwOhNDO1cYxrzHamUIWUFWYoR95LK5Fk8/6v5y',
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
    'Jim',
    'Rodriguez Tincopa',
    'jrodriguez@sigma.pe',
    '$2b$12$O51Y89GhlP8fSmC0BTQcouiwZFYcdiegJg6PCOY86qfzL7ztW0muS',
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

-- 4. Enlazar cada cuenta con su ficha de personal (usuarios.personal_id).
-- Sin este vínculo los reportes de campo no atribuyen las fichas a su autor.
-- La columna tiene índice UNIQUE: el NOT EXISTS evita el choque si otra cuenta
-- ya la ocupa. Si el DNI no está en `personal`, no se toca ninguna fila.
UPDATE public.usuarios u SET personal_id = p.id, updated_at = NOW()
  FROM public.personal p WHERE p.dni = '73893293' AND u.email = 'icuripuri@sigma.pe'
   AND NOT EXISTS (SELECT 1 FROM public.usuarios u2 WHERE u2.personal_id = p.id AND u2.id <> u.id);
UPDATE public.usuarios u SET personal_id = p.id, updated_at = NOW()
  FROM public.personal p WHERE p.dni = '72500001' AND u.email = 'vpuma@sigma.pe'
   AND NOT EXISTS (SELECT 1 FROM public.usuarios u2 WHERE u2.personal_id = p.id AND u2.id <> u.id);
UPDATE public.usuarios u SET personal_id = p.id, updated_at = NOW()
  FROM public.personal p WHERE p.dni = '76967181' AND u.email = 'jrodriguez@sigma.pe'
   AND NOT EXISTS (SELECT 1 FROM public.usuarios u2 WHERE u2.personal_id = p.id AND u2.id <> u.id);

-- 5. Confirmar inserciones
SELECT id, nombres, apellidos, email, activo, personal_id, created_at
FROM public.usuarios
WHERE email IN (
    'icuripuri@sigma.pe',
    'vpuma@sigma.pe',
    'jrodriguez@sigma.pe'
)
ORDER BY email;

COMMIT;
