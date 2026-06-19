-- ============================================================
-- Script: reemplazar-clientes-prueba.sql
-- Descripcion: Limpia la tabla clientes e inserta un unico
--              cliente de prueba. Los proyectos existentes se
--              reasignan al nuevo cliente para no romper FK.
-- ============================================================

BEGIN;

-- 1. Insertar cliente de prueba (o actualizar si ya existe)
INSERT INTO public.clientes (
    id,
    razon_social,
    ruc,
    contacto,
    email,
    telefono,
    activo,
    created_at,
    updated_at
) VALUES (
    'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5'::uuid,
    'Cliente de Prueba',
    '20123456789',
    'Contacto de Prueba',
    'prueba@cliente.pe',
    '999888777',
    true,
    NOW(),
    NOW()
)
ON CONFLICT (id) DO UPDATE SET
    razon_social = EXCLUDED.razon_social,
    ruc = EXCLUDED.ruc,
    contacto = EXCLUDED.contacto,
    email = EXCLUDED.email,
    telefono = EXCLUDED.telefono,
    activo = EXCLUDED.activo,
    updated_at = NOW();

-- 2. Reasignar proyectos existentes al cliente de prueba
UPDATE public.proyectos
SET cliente_id = 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5'::uuid
WHERE cliente_id <> 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5'::uuid;

-- 3. Reasignar oportunidades comerciales al cliente de prueba
UPDATE public.oportunidades_comerciales
SET cliente_id = 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5'::uuid
WHERE cliente_id IS NOT NULL
  AND cliente_id <> 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5'::uuid;

-- 4. Eliminar clientes anteriores (excepto el de prueba)
DELETE FROM public.clientes
WHERE id <> 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5'::uuid;

-- 5. Confirmar resultado
SELECT id, razon_social, ruc, contacto, email, telefono, activo
FROM public.clientes
ORDER BY razon_social;

COMMIT;
