-- Completa únicamente filas de MINSUR que fueron creadas por una importación
-- anterior sin límites. Los valores editados y su fuente se conservan.
UPDATE gas_umbrales u
SET limite_inferior = s.limite_inferior,
    limite_superior = s.limite_superior,
    evacuacion = s.evacuacion,
    stel = s.stel,
    twa = s.twa,
    umbral_cambio = s.umbral_cambio,
    fuente_norma = 'SSOst0026 6.1.5.A',
    updated_at = now()
FROM programas p,
  (VALUES
    ('O2',  19.5::numeric, 23.5::numeric, NULL::numeric, NULL::numeric, NULL::numeric, 0.5::numeric),
    ('H2S', NULL, 10, 15, 15, 10, 1),
    ('SO2', NULL, 2, 5, 5, 2, 0.5),
    ('CO', NULL, 25, 50, NULL, 25, 5),
    ('CO2', NULL, 5000, 30000, NULL, NULL, 250),
    ('CL2', NULL, 0.5, 1, NULL, NULL, 0.1),
    ('NH3', NULL, 25, 35, NULL, NULL, 5),
    ('NOX', NULL, 3, 5, NULL, NULL, 0.5),
    ('CS2', NULL, 10, 30, NULL, NULL, 2)
  ) AS s(gas, limite_inferior, limite_superior, evacuacion, stel, twa, umbral_cambio)
WHERE u.programa_id = p.id
  AND p.codigo = 'MINSUR'
  AND u.gas = s.gas
  AND u.limite_inferior IS NULL
  AND u.limite_superior IS NULL
  AND u.evacuacion IS NULL
  AND u.holgura IS NULL
  AND u.stel IS NULL
  AND u.twa IS NULL
  AND u.fuente_norma IS NULL
  AND u.umbral_cambio = 1;
