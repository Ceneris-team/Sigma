/*
  `admin_monitoristas` (Administrar monitoristas) deja de ser un módulo del
  catálogo: pasa a ser una pantalla del módulo `personal`
  (/monitoristas, antes módulo aparte).

  - Se borra de `modulos`; sus filas en programa_modulos,
    programa_rol_modulos y modulo_dependencias caen por ON DELETE CASCADE.
  - El acceso por rol ya no lo decide la matriz de módulos sino el
    controlador (RolesGuard: owner, administrador y lider_proyecto) y el menú.
  - Los programas que tenían `admin_monitoristas` apagado lo verán dentro de
    Personal, si su rol puede administrarlo.

  Idempotente.
*/

DELETE FROM modulos WHERE clave = 'admin_monitoristas';
--> statement-breakpoint

DO $$
DECLARE
  restantes integer;
BEGIN
  SELECT COUNT(*) INTO restantes
    FROM (
      SELECT clave FROM modulos WHERE clave = 'admin_monitoristas'
      UNION ALL
      SELECT modulo_clave FROM programa_modulos WHERE modulo_clave = 'admin_monitoristas'
    ) x;
  IF restantes > 0 THEN
    RAISE EXCEPTION 'Quedaron % fila(s) de admin_monitoristas.', restantes;
  END IF;
  RAISE NOTICE 'admin_monitoristas unificado en personal.';
END $$;
