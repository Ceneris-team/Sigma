-- =============================================================================
-- Demo: Solicitudes de ausencia — Operaciones → /ausencias/solicitudes
-- Bandeja Líder: estado = pendiente
-- Bandeja Admin (RRHH): estado = aprobado_lider + tipo permiso/vacaciones
-- Idempotente por motivo [DEMO-SOL-XX]
-- Ejecutar: npm run db:seed:ausencias-solicitudes  (desde backend/)
-- =============================================================================

WITH lider AS (
  SELECT u.id
  FROM usuarios u
  INNER JOIN roles r ON r.id = u.rol_id
  WHERE r.nombre = 'lider_proyecto'
    AND u.activo = TRUE
  ORDER BY u.created_at
  LIMIT 1
),
admin AS (
  SELECT u.id
  FROM usuarios u
  INNER JOIN roles r ON r.id = u.rol_id
  WHERE r.nombre = 'administrador'
    AND u.activo = TRUE
  ORDER BY u.created_at
  LIMIT 1
),
solicitante AS (
  SELECT COALESCE(
    (SELECT id FROM lider),
    (SELECT id FROM admin),
    (SELECT id FROM usuarios WHERE activo = TRUE ORDER BY created_at LIMIT 1)
  ) AS id
),
trabajadores AS (
  SELECT
    p.id,
    row_number() OVER (ORDER BY p.apellidos, p.nombres) AS rn
  FROM personal p
  WHERE p.activo = TRUE
),
total_trab AS (
  SELECT GREATEST(COUNT(*)::int, 1) AS n FROM trabajadores
),
filas AS (
  SELECT *
  FROM (
    VALUES
      -- Pendientes (bandeja del Líder)
      (1, 'permiso'::tipo_ausencia,     'pendiente'::estado_ausencia,
       (CURRENT_DATE + 3)::date,  (CURRENT_DATE + 3)::date,
       '[DEMO-SOL-01] Permiso por trámite personal', NULL::uuid, NULL::timestamptz),
      (2, 'vacaciones'::tipo_ausencia,  'pendiente'::estado_ausencia,
       (CURRENT_DATE + 10)::date, (CURRENT_DATE + 14)::date,
       '[DEMO-SOL-02] Vacaciones programadas — descanso anual', NULL::uuid, NULL::timestamptz),
      (3, 'enfermedad'::tipo_ausencia,  'pendiente'::estado_ausencia,
       (CURRENT_DATE + 1)::date,  (CURRENT_DATE + 2)::date,
       '[DEMO-SOL-03] Reposo médico — certificado adjunto', NULL::uuid, NULL::timestamptz),
      (4, 'emergencia'::tipo_ausencia,   'pendiente'::estado_ausencia,
       CURRENT_DATE,              CURRENT_DATE,
       '[DEMO-SOL-04] Emergencia familiar', NULL::uuid, NULL::timestamptz),
      (5, 'permiso'::tipo_ausencia,     'pendiente'::estado_ausencia,
       (CURRENT_DATE + 7)::date,  (CURRENT_DATE + 8)::date,
       '[DEMO-SOL-05] Permiso por capacitación externa', NULL::uuid, NULL::timestamptz),
      -- Validadas por Líder (bandeja RRHH / Administrador)
      (6, 'permiso'::tipo_ausencia,     'aprobado_lider'::estado_ausencia,
       (CURRENT_DATE + 5)::date,  (CURRENT_DATE + 6)::date,
       '[DEMO-SOL-06] Permiso validado por Líder — pendiente RRHH', NULL::uuid, NULL::timestamptz),
      (7, 'vacaciones'::tipo_ausencia,  'aprobado_lider'::estado_ausencia,
       (CURRENT_DATE + 20)::date, (CURRENT_DATE + 27)::date,
       '[DEMO-SOL-07] Vacaciones validadas por Líder — pendiente RRHH', NULL::uuid, NULL::timestamptz),
      (8, 'permiso'::tipo_ausencia,     'aprobado_lider'::estado_ausencia,
       (CURRENT_DATE + 2)::date,  (CURRENT_DATE + 2)::date,
       '[DEMO-SOL-08] Permiso medio día — pendiente RRHH', NULL::uuid, NULL::timestamptz),
      -- Desde Emergencias urgentes (permiso/vacaciones → pendiente_rrhh, sin paso Líder)
      (1, 'permiso'::tipo_ausencia,     'pendiente_rrhh'::estado_ausencia,
       (CURRENT_DATE + 4)::date,  (CURRENT_DATE + 5)::date,
       '[DEMO-SOL-09] Permiso urgente desde Emergencias — pendiente RRHH', NULL::uuid, NULL::timestamptz),
      (2, 'vacaciones'::tipo_ausencia,  'pendiente_rrhh'::estado_ausencia,
       (CURRENT_DATE + 15)::date, (CURRENT_DATE + 19)::date,
       '[DEMO-SOL-10] Vacaciones urgentes desde Emergencias — pendiente RRHH', NULL::uuid, NULL::timestamptz)
  ) AS v(
    rn, tipo, estado, fecha_inicio, fecha_fin, motivo, validado_lider_por, validado_lider_en
  )
)
INSERT INTO ausencias (
  personal_id,
  tipo,
  fecha_inicio,
  fecha_fin,
  motivo,
  estado,
  solicitado_por,
  validado_lider_por,
  validado_lider_en,
  documento_respaldo_url,
  documento_respaldo_nombre,
  fuente,
  created_at
)
SELECT
  (
    SELECT t.id
    FROM trabajadores t, total_trab tt
    WHERE t.rn = ((f.rn - 1) % tt.n) + 1
  ) AS personal_id,
  f.tipo,
  f.fecha_inicio,
  f.fecha_fin,
  f.motivo,
  f.estado,
  s.id,
  CASE
    WHEN f.estado = 'aprobado_lider'::estado_ausencia THEN COALESCE(l.id, s.id)
    ELSE NULL
  END,
  CASE
    WHEN f.estado = 'aprobado_lider'::estado_ausencia THEN NOW() - ((9 - f.rn) || ' days')::interval
    ELSE NULL
  END,
  CASE
    WHEN f.motivo = '[DEMO-SOL-03] Reposo médico — certificado adjunto'
      THEN '/uploads/ausencias/demo-certificado-medico.pdf'
    ELSE NULL
  END,
  CASE
    WHEN f.motivo = '[DEMO-SOL-03] Reposo médico — certificado adjunto'
      THEN 'certificado-medico-demo.pdf'
    ELSE NULL
  END,
  'manual'::fuente_ausencia,
  NOW() - ((9 - f.rn) || ' hours')::interval
FROM filas f
CROSS JOIN solicitante s
LEFT JOIN lider l ON TRUE
WHERE EXISTS (SELECT 1 FROM trabajadores)
  AND NOT EXISTS (
    SELECT 1
    FROM ausencias a
    WHERE a.motivo = f.motivo
  );

-- Resumen para verificación
SELECT
  a.estado,
  a.tipo,
  COUNT(*)::int AS total
FROM ausencias a
WHERE a.motivo LIKE '[DEMO-SOL-%'
GROUP BY a.estado, a.tipo
ORDER BY a.estado, a.tipo;

SELECT
  p.apellidos,
  p.nombres,
  a.tipo,
  a.estado,
  a.fecha_inicio,
  a.fecha_fin,
  a.motivo
FROM ausencias a
INNER JOIN personal p ON p.id = a.personal_id
WHERE a.motivo LIKE '[DEMO-SOL-%'
ORDER BY a.estado, a.created_at DESC;
