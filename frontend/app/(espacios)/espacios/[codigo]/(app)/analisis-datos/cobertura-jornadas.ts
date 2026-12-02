/** SS-19: el descanso entre días no pertenece a una jornada de medición. */
export function coberturaDeJornadas(
  jornadas: readonly { jornadaMin: number; coberturaMin: number }[],
  respaldo: { periodoMin: number; coberturaMin: number } | null,
): { periodoMin: number; coberturaMin: number; porcentaje: number | null } {
  const totales = jornadas.length > 0
    ? jornadas.reduce((suma, j) => ({
        periodoMin: suma.periodoMin + j.jornadaMin,
        coberturaMin: suma.coberturaMin + j.coberturaMin,
      }), { periodoMin: 0, coberturaMin: 0 })
    : respaldo ?? { periodoMin: 0, coberturaMin: 0 };
  return {
    ...totales,
    porcentaje: totales.periodoMin > 0
      ? Math.min(100, Math.round(totales.coberturaMin / totales.periodoMin * 100))
      : null,
  };
}
