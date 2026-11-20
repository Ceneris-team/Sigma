-- HT-21 / DEF-HT21-01: la vista debe evaluar permisos y RLS del invocador.
-- PostgreSQL >= 15. No cambia su definición, propietario ni datos.
ALTER VIEW IF EXISTS public.retencion_recursos_vivos
  SET (security_invoker = true);
