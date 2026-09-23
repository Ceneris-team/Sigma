-- Setpoints oficiales de Cerro Verde en `gas_umbrales`.
--
-- Hasta ahora la tabla solo tenía un nivel ("límite superior/inferior") y se
-- sembraba con valores de referencia del D.S. 015-2005-SA. El estándar de la
-- mina —SSOst0026 "Gases Peligrosos" v.02, sección 6.1.5.A "Valores para el
-- ajuste de la alarma"— define dos: la alarma baja, que es el punto de ajuste
-- donde hay que actuar, y la alarma alta, que es el nivel de evacuación del
-- personal que no lleva EPP para permanecer en el área. Aplica igual a
-- detectores personales y a sensores fijos.
--
-- La alarma baja ya vive en `limite_superior` (o en `limite_inferior` para el
-- O2, donde el peligro es la deficiencia), así que aquí se añade la alta.
-- `holgura` es un tercer nivel, por debajo del punto de ajuste, para avisar
-- antes de llegar: no lo pide la norma, lo pidió el ingeniero.
--
-- El LEL no está en SSOst0026: sus valores salen de cómo están configurados
-- los detectores del turno C1 ("1: COMB_ALARMA_BAJA (>= 10 %LEL)"), y por eso
-- llevan otra procedencia en `fuente_norma`.
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS evacuacion numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS holgura numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS fuente_norma varchar(120);
--> statement-breakpoint

UPDATE gas_umbrales u
SET
  limite_inferior = COALESCE(u.limite_inferior, s.limite_inferior),
  limite_superior = COALESCE(u.limite_superior, s.limite_superior),
  evacuacion      = COALESCE(u.evacuacion, s.evacuacion),
  stel            = COALESCE(u.stel, s.stel),
  twa             = COALESCE(u.twa, s.twa),
  fuente_norma    = COALESCE(u.fuente_norma, s.fuente_norma),
  updated_at      = now()
FROM (VALUES
  ('O2',  19.5::numeric, 23.5::numeric,  NULL::numeric,  NULL::numeric, NULL::numeric, 'SSOst0026 6.1.5.A'),
  ('H2S', NULL,          10,             15,             15,            10,            'SSOst0026 6.1.5.A'),
  ('SO2', NULL,          2,              5,              5,             2,             'SSOst0026 6.1.5.A'),
  ('CO',  NULL,          25,             50,             NULL,          25,            'SSOst0026 6.1.5.A'),
  ('CO2', NULL,          5000,           30000,          NULL,          NULL,          'SSOst0026 6.1.5.A'),
  ('CL2', NULL,          0.5,            1,              NULL,          NULL,          'SSOst0026 6.1.5.A'),
  ('NH3', NULL,          25,             35,             NULL,          NULL,          'SSOst0026 6.1.5.A'),
  ('NOX', NULL,          3,              5,              NULL,          NULL,          'SSOst0026 6.1.5.A'),
  ('CS2', NULL,          10,             30,             NULL,          NULL,          'SSOst0026 6.1.5.A'),
  ('LEL', NULL,          10,             20,             NULL,          NULL,          'Config. detectores C1')
) AS s(gas, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
WHERE s.gas = u.gas;
--> statement-breakpoint

INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, umbral_cambio, fuente_norma)
SELECT p.id, s.gas, s.unidad, s.limite_inferior, s.limite_superior, s.evacuacion, s.stel, s.twa, s.umbral_cambio, s.fuente_norma
FROM (VALUES
  ('O2',  '%vol', 19.5::numeric, 23.5::numeric, NULL::numeric, NULL::numeric, NULL::numeric, 0.5::numeric, 'SSOst0026 6.1.5.A'),
  ('H2S', 'ppm',  NULL,          10,            15,            15,            10,            1,            'SSOst0026 6.1.5.A'),
  ('SO2', 'ppm',  NULL,          2,             5,             5,             2,             0.5,          'SSOst0026 6.1.5.A'),
  ('CO',  'ppm',  NULL,          25,            50,            NULL,          25,            5,            'SSOst0026 6.1.5.A'),
  ('CO2', 'ppm',  NULL,          5000,          30000,         NULL,          NULL,          250,          'SSOst0026 6.1.5.A'),
  ('CL2', 'ppm',  NULL,          0.5,           1,             NULL,          NULL,          0.1,          'SSOst0026 6.1.5.A'),
  ('NH3', 'ppm',  NULL,          25,            35,            NULL,          NULL,          5,            'SSOst0026 6.1.5.A'),
  ('NOX', 'ppm',  NULL,          3,             5,             NULL,          NULL,          0.5,          'SSOst0026 6.1.5.A'),
  ('CS2', 'ppm',  NULL,          10,            30,            NULL,          NULL,          2,            'SSOst0026 6.1.5.A'),
  ('LEL', '%LEL', NULL,          10,            20,            NULL,          NULL,          2,            'Config. detectores C1')
) AS s(gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, umbral_cambio, fuente_norma)
CROSS JOIN (
  SELECT id FROM programas WHERE codigo = 'CV' OR plantilla_codigo = 'CV'
  UNION
  SELECT DISTINCT programa_id FROM gas_umbrales
) p
ON CONFLICT (programa_id, gas) DO NOTHING;
