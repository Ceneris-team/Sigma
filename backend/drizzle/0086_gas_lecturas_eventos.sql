-- "Análisis de datos" (Cerro Verde): todos los eventos del detector en cada
-- lectura, no solo uno.
--
-- Blackline repite el mismo instante con varios Event Type y la misma
-- lectura: a las 06:39:28 del 2026-08-24 llegan "Peak reading", "High
-- threshold ended" y "All sensor threshold events ended", todos con O₂ en
-- 19.6 %vol. La lectura es una sola (el evento no entra en el hash), y
-- `evento` solo guardaba uno: se quedaba "Peak reading" y el final de la
-- alarma que anotó el propio detector se perdía. Entre archivos era peor,
-- porque ganaba el del primero que se subía: con los mismos cinco exports, un
-- espacio guardó "Peak reading" a las 06:39:24 y el otro "Location".
--
-- `eventos` acumula todos los que traiga cualquiera de los archivos, sin
-- repetir. `evento` se queda como el más informativo de ellos, para lo que
-- necesita uno solo (el Gas bump, las marcas del gráfico).
--
-- Las lecturas ya importadas arrancan con el que tenían; los eventos que se
-- perdieron vuelven al subir otra vez los mismos archivos, que completan la
-- lectura en vez de duplicarla.
ALTER TABLE gas_lecturas ADD COLUMN IF NOT EXISTS eventos text[] NOT NULL DEFAULT '{}';
--> statement-breakpoint

UPDATE gas_lecturas SET eventos = ARRAY[evento] WHERE evento IS NOT NULL AND eventos = '{}';
