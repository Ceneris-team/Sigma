import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgresql://postgres:123@localhost:5432/sigma_db',
});

const { rowCount } = await pool.query(`
  UPDATE fichas_monitoreo fm
  SET datos_agente = jsonb_set(
    COALESCE(fm.datos_agente, '{}'::jsonb),
    '{monitoristaPersonalId}',
    to_jsonb(pp.personal_id::text),
    true
  )
  FROM proyecto_personal pp
  JOIN personal per ON per.id = pp.personal_id
  WHERE fm.proyecto_id = pp.proyecto_id
    AND fm.dni_evaluado = per.dni
    AND fm.estado IN ('completa', 'sincronizada')
    AND pp.fecha_desasignacion IS NULL
    AND pp.rol_en_proyecto ILIKE '%monitorista%'
    AND (fm.datos_agente->>'monitoristaPersonalId' IS NULL
         OR fm.datos_agente->>'monitoristaPersonalId' = '')
`);

console.log(`Backfill monitoristaPersonalId: ${rowCount} fichas actualizadas`);
await pool.end();
