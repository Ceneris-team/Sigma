-- HU-03 / SIG-275 / OBS-123: la sección citada no justifica por sí sola el máximo de O2.
-- Solo cambia la cita heredada; no altera límites del cliente ni inventa una fuente aprobada.
WITH anteriores AS MATERIALIZED (
  SELECT id, programa_id, fuente_norma
  FROM gas_umbrales
  WHERE gas = 'O2' AND fuente_norma = 'SSOst0026 6.1.5.A'
  FOR UPDATE
), cambiadas AS (
  UPDATE gas_umbrales u
  SET fuente_norma = 'SSOst0026 §6.1.5.A: mínimo O2; máximo O2 pendiente de fuente validada (OBS-02/CP-018)',
      updated_at = now()
  FROM anteriores a WHERE u.id = a.id
  RETURNING u.id, u.programa_id, a.fuente_norma AS antes, u.fuente_norma AS despues
)
INSERT INTO auditoria_acciones (usuario_id, accion, tabla_afectada, registro_id, datos_antes, datos_despues)
SELECT NULL, 'gas_umbral.aclarar_fuente_o2', 'gas_umbrales', id,
       jsonb_build_object('programaId', programa_id, 'gas', 'O2', 'fuenteNorma', antes),
       jsonb_build_object('programaId', programa_id, 'gas', 'O2', 'fuenteNorma', despues, 'origen', 'SIG-275/OBS-123')
FROM cambiadas;

