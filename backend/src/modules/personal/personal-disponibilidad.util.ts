/** Dos rangos inclusivos YYYY-MM-DD se solapan. */
export function fechasSolapan(
  inicioA: string,
  finA: string,
  inicioB: string,
  finB: string,
): boolean {
  return inicioA <= finB && finA >= inicioB;
}

export function calcularPeriodoDescansoProyectado(
  ultimaFechaJornada: string | null,
  diasAcumulados: number,
): { fechaInicio: string; fechaFin: string } | null {
  if (!ultimaFechaJornada || diasAcumulados <= 0) return null;

  const fechaUltima = new Date(ultimaFechaJornada + 'T00:00:00');
  const fechaInicio = new Date(fechaUltima);
  fechaInicio.setDate(fechaInicio.getDate() + 1);

  const fechaFin = new Date(fechaInicio);
  fechaFin.setDate(fechaFin.getDate() + Math.ceil(diasAcumulados) - 1);

  const toISO = (d: Date) => d.toISOString().split('T')[0];
  return { fechaInicio: toISO(fechaInicio), fechaFin: toISO(fechaFin) };
}

export function etiquetaTipoAusencia(tipo: string): string {
  const map: Record<string, string> = {
    vacaciones: 'Vacaciones',
    permiso: 'Permiso',
    enfermedad: 'Enfermedad',
    emergencia: 'Emergencia',
  };
  return map[tipo] ?? 'Ausencia';
}
