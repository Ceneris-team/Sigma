-- Justificación de una alarma concreta, no de la hora que la contiene.
--
-- Hasta ahora lo único justificable era la hora (`gas_justificaciones`), y la
-- hora es una ventana de la pantalla, no un hecho del detector. Para el
-- informe hace falta lo contrario: el tramo exacto en que el gas estuvo
-- cruzado —el del 2026-08-24 duró trece segundos, de 06:39:14 a 06:39:27—
-- con su pico y su hora, y una explicación pegada a ese tramo. Justificar
-- "las 06:00" no dice qué pasó en esos trece segundos.
--
-- La alarma se calcula, no se guarda: es un tramo continuo de lecturas que
-- cruzan un nivel de SSOst0026 §6.1.5.A, cortado cuando pasan más de diez
-- minutos sin cruzar. Su identidad estable es el instante de la primera
-- lectura que cruzó, junto con el gas y el nivel: mientras esa lectura siga
-- en la base, la justificación sigue apuntando a su alarma.
--
-- `nivel` y `sentido` entran en la clave porque un mismo gas puede tener dos
-- alarmas abiertas en el mismo instante: el export repite el instante con dos
-- lecturas distintas, y una puede salirse por arriba y la otra por abajo.
CREATE TABLE IF NOT EXISTS gas_alarma_justificaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  equipo varchar(60) NOT NULL,
  gas varchar(20) NOT NULL,
  -- 'alta' = nivel de evacuación; 'baja' = punto de ajuste.
  nivel varchar(10) NOT NULL,
  -- 'bajo' = se salió por deficiencia (el O₂); 'sobre' = por acumulación.
  sentido varchar(10) NOT NULL,
  -- Primera lectura que cruzó, en el reloj del detector (igual que
  -- gas_lecturas.fecha_local). Con segundos: la alarma puede durar menos que
  -- un minuto.
  inicio timestamp NOT NULL,
  texto text NOT NULL,
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gas_alarma_justificaciones_unico UNIQUE (programa_id, equipo, gas, nivel, sentido, inicio)
);
--> statement-breakpoint

-- La pantalla pide las justificaciones de un equipo entero de una vez, para
-- repartirlas entre las jornadas del rango.
CREATE INDEX IF NOT EXISTS idx_gas_alarma_justificaciones_equipo
  ON gas_alarma_justificaciones (programa_id, equipo, inicio);
