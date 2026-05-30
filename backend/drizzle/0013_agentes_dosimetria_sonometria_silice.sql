-- Renombrar 3 agentes (mantiene IDs y FKs; total sigue en 17)
UPDATE agentes_monitoreo SET nombre = 'Dosimetría' WHERE nombre = 'Ruido Ocupacional';
UPDATE agentes_monitoreo SET nombre = 'Sonometría' WHERE nombre = 'Ruido de Impacto';
UPDATE agentes_monitoreo SET nombre = 'Sílice' WHERE nombre = 'Polvo Respirable (Sílice)';
