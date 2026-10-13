-- "Análisis de datos" (Cerro Verde): lo que el estándar SSOst0026 "Gases
-- Peligrosos" pide registrar del monitoreo y que el export del detector no
-- puede traer, porque no es dato del sensor sino de la persona que monitoreó:
--
-- - §6.1.4.C.e: hora de inicio y de fin del monitoreo. El archivo trae la
--   primera y la última lectura, que no son lo mismo: el detector se enciende
--   antes y se apaga después, y lo que se declara es la jornada.
-- - §6.1.4.D: el monitoreo se hace acompañado. Aquí queda quién acompañó.
-- - Al cruzar la alarma alta (§6.1.5.A, el nivel de evacuación) hay que
--   evacuar y comunicarlo: se registra si se hizo, a qué hora y a quién.
--
-- Una fila por equipo y día (la jornada), no por gas: el monitoreo es uno solo
-- aunque el detector mida cuatro gases a la vez.
CREATE TABLE IF NOT EXISTS gas_registro_seguridad (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  equipo varchar(60) NOT NULL,
  -- Día de la jornada, en el reloj del detector (igual que gas_lecturas.fecha_local).
  fecha date NOT NULL,
  hora_inicio time,
  hora_fin time,
  acompanante varchar(200),
  -- Evacuación: `false` mientras nadie la declare, incluso si hubo cruce de
  -- alarma alta. Que falte es justamente lo que la pantalla tiene que avisar.
  evacuacion boolean NOT NULL DEFAULT false,
  evacuacion_hora time,
  comunicado_a varchar(200),
  comunicacion_hora time,
  observaciones text,
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (programa_id, equipo, fecha)
);
