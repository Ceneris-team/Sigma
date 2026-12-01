-- CP-307 · datos previos a 0147 (estado de d5a41f8e)
INSERT INTO roles(nombre, etiqueta) VALUES ('qa_solo_umbrales','QA solo umbrales_editar'), ('qa_ambos','QA ambos permisos'), ('qa_lector','QA lector');
INSERT INTO roles_permisos(rol_id, permiso_id) SELECT r.id, p.id FROM roles r, permisos p
 WHERE (r.nombre='qa_solo_umbrales' AND p.accion='umbrales_editar')
    OR (r.nombre='qa_ambos' AND p.accion IN ('umbrales_editar','gases_configurar'))
    OR (r.nombre='qa_lector' AND p.accion='fichas_revisar');
INSERT INTO organizaciones(nombre) VALUES ('QA-SS12-R2');
INSERT INTO roles_tenant(tenant_id, rol_base_id, nombre, etiqueta, permisos, version)
SELECT o.id, (SELECT id FROM roles WHERE nombre='gabinete'), x.n, x.n, x.p, 3
FROM organizaciones o, (VALUES
  ('qa_t_solo_umbrales', ARRAY['campo:umbrales_editar','campo:fichas_revisar']),
  ('qa_t_ambos',         ARRAY['campo:umbrales_editar','campo:gases_configurar','campo:fichas_revisar']),
  ('qa_t_lector',        ARRAY['campo:fichas_revisar'])) AS x(n,p)
WHERE o.nombre='QA-SS12-R2';
