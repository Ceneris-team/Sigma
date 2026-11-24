-- SIG-85: los administradores de la organización pueden gestionar sus catálogos.
INSERT INTO public.programa_modulos (tenant_id, programa_id, modulo_clave, activo)
SELECT p.id, p.id, m.clave, true
FROM public.programas p JOIN public.modulos m ON m.clave = 'catalogos'
ON CONFLICT (programa_id, modulo_clave) DO UPDATE
  SET activo = true
  WHERE EXISTS (
    SELECT 1 FROM public.programas p WHERE p.id = programa_modulos.programa_id AND p.preset_ficha = 'SM'
  );

INSERT INTO public.programa_rol_modulos (tenant_id, programa_id, rol_id, modulo_clave, visible)
SELECT p.id, p.id, r.id, m.clave, true
FROM public.programas p
JOIN public.roles r ON r.nombre IN ('administrador', 'supervisor')
JOIN public.modulos m ON m.clave = 'catalogos'
ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true;
