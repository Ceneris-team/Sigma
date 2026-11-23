/** Admite extremos abiertos; evita mostrar una jornada vacía por fechas inválidas. */
export function errorRangoAnalisis(
  desde: string,
  hasta: string,
): string | null {
  const inicio = desde ? Date.parse(desde) : null;
  const fin = hasta ? Date.parse(hasta) : null;
  if (
    (inicio !== null && !Number.isFinite(inicio)) ||
    (fin !== null && !Number.isFinite(fin))
  ) {
    return "Selecciona fechas válidas para consultar la jornada.";
  }
  if (inicio !== null && fin !== null && inicio > fin) {
    return "La fecha Desde no puede ser posterior a Hasta. Corrige el rango para continuar.";
  }
  return null;
}
