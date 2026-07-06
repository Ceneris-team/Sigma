-- Cerro Verde — Dosimetría: la ficha no siempre referencia un equipo del
-- inventario compartido (modelo/serie de dosímetro y calibrador se registran
-- como texto libre, autocompletado desde PDF). Se relaja equipo_id a
-- opcional; San Martín sigue enviándolo siempre, así que no cambia su flujo.
ALTER TABLE fichas_monitoreo ALTER COLUMN equipo_id DROP NOT NULL;
