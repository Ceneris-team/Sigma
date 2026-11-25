-- SIG-245: el archivo conserva su organización y su contenido al borrar
-- una importación. La acción de la FK compuesta solo desvincula la importación.
ALTER TABLE public.gas_archivos_originales
  DROP CONSTRAINT IF EXISTS fk_gas_archivos_originales_importacion_id_tenant,
  ADD CONSTRAINT fk_gas_archivos_originales_importacion_id_tenant
    FOREIGN KEY (importacion_id, tenant_id)
    REFERENCES public.gas_importaciones (id, tenant_id)
    ON DELETE SET NULL (importacion_id);
