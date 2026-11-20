-- HU-35 OBS-44: una exportación solo puede apuntar a un agente de su mismo
-- espacio. 0120 dejó exportaciones_excel.agente_id con FK simple; la API ya lo
-- impedía (404), pero la base aceptaba la combinación cruzada. Se agrega la FK
-- compuesta (agente_id, tenant_id), igual que en exportacion_columnas_agente.
--
-- agente_id admite null (= Base de Datos completa) y al borrar el agente se
-- desvincula: SET NULL se limita a agente_id para no tocar tenant_id (NOT NULL),
-- como en 0137. La FK simple de 0120 se conserva.
ALTER TABLE public.exportaciones_excel
  DROP CONSTRAINT IF EXISTS fk_exportaciones_excel_agente_id_tenant,
  ADD CONSTRAINT fk_exportaciones_excel_agente_id_tenant
    FOREIGN KEY (agente_id, tenant_id)
    REFERENCES public.agentes_monitoreo (id, tenant_id)
    ON DELETE SET NULL (agente_id);
