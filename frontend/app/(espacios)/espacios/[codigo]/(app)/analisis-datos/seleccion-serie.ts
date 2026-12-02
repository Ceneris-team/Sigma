/** SS-17 / DEF-41: respetar también un gas elegido sin fijar detector. */
export function seleccionarSerie<T extends { equipo: string; gas: string; lecturas: number }>(
  series: readonly T[], equipo: string, gas: string,
): T | undefined {
  const mayor = (filas: readonly T[]) => filas.reduce<T | undefined>((mejor, fila) => !mejor || fila.lecturas > mejor.lecturas ? fila : mejor, undefined);
  const predeterminada = mayor(series);
  const delEquipo = series.filter(s => s.equipo === equipo);
  if (delEquipo.length > 0) {
    return mayor(delEquipo.filter(s => s.gas === gas)) ?? mayor(delEquipo);
  }

  // Resolver primero el detector por defecto: otro detector puede tener más
  // lecturas de este gas sin ser el detector que el usuario está consultando.
  const delPredeterminado = series.filter(s => s.equipo === predeterminada?.equipo);
  return mayor(delPredeterminado.filter(s => s.gas === gas)) ??
    mayor(series.filter(s => s.gas === gas)) ?? predeterminada;
}

/** No presentar la fuente/avisos del gas anterior mientras llega la nueva serie. */
export function serieDeSeleccion<T>(serie: T | null, cargada: string, actual: string, conError: boolean): T | null {
  return actual !== '' && cargada === actual && !conError ? serie : null;
}
