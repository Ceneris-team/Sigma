/** HU-45 — estimación simple de impacto operativo (no motor de planificación). */

export const PUNTOS_POR_DIA_DEFAULT = 5;
export const MIX_OPERATIVO_DEFAULT = 6;

export interface ImpactoProyectoInput {
  proyectoId: string;
  proyectoNombre: string;
  fechaFinActual: string;
  puntosTotalesMonitoreo: number | null;
  puntosAsignadosMetas: number;
  monitoristasAsignados: number;
  /** Días calendario de la ausencia (inicio–fin inclusive). Por defecto 1. */
  diasAusencia?: number;
}

export interface ImpactoProyectoResult {
  proyectoId: string;
  proyectoNombre: string;
  puntosPendientes: number;
  monitoristasRestantes: number;
  diasRetrasoEstimados: number;
  horasRetrasoEstimadas: number;
  fechaFinProyectada: string | null;
  mensajeAlerta: string;
}

/** Días inclusive entre dos fechas ISO (yyyy-mm-dd). */
export function diasInclusivosEntreFechas(fechaInicio: string, fechaFin: string): number {
  const i = new Date(`${fechaInicio}T12:00:00`);
  const f = new Date(`${fechaFin}T12:00:00`);
  if (f < i) return 1;
  return Math.max(1, Math.round((f.getTime() - i.getTime()) / 86_400_000) + 1);
}

export function calcularImpactoProyecto(
  input: ImpactoProyectoInput,
  puntosPorDia = PUNTOS_POR_DIA_DEFAULT,
): ImpactoProyectoResult {
  const diasAusencia = Math.max(1, input.diasAusencia ?? 1);
  const puntosTotales = input.puntosTotalesMonitoreo ?? 0;
  const puntosPendientes = Math.max(0, puntosTotales - input.puntosAsignadosMetas);
  const monitoristasRestantes = Math.max(0, input.monitoristasAsignados - 1);

  let diasRetrasoBacklog = 0;
  if (monitoristasRestantes > 0 && puntosPendientes > 0) {
    const capacidadDiaria = monitoristasRestantes * puntosPorDia;
    diasRetrasoBacklog = Math.ceil(puntosPendientes / capacidadDiaria);
  } else if (puntosPendientes > 0) {
    diasRetrasoBacklog = Math.max(1, Math.ceil(puntosPendientes / puntosPorDia));
  }

  const puntosPerdidosPorAusencia = diasAusencia * puntosPorDia;
  let diasRetrasoAusencia = 0;
  if (monitoristasRestantes > 0) {
    const capacidadDiaria = monitoristasRestantes * puntosPorDia;
    diasRetrasoAusencia = Math.ceil(puntosPerdidosPorAusencia / capacidadDiaria);
  } else if (diasAusencia > 0) {
    diasRetrasoAusencia = diasAusencia;
  }

  const diasRetrasoEstimados = Math.max(diasRetrasoBacklog, diasRetrasoAusencia);

  const horasRetrasoEstimadas = diasRetrasoEstimados * 24;
  const fechaFinProyectada =
    diasRetrasoEstimados > 0
      ? addDaysIso(input.fechaFinActual, diasRetrasoEstimados)
      : input.fechaFinActual;

  const mensajeAlerta =
    monitoristasRestantes === 0
      ? `Proyecto ${input.proyectoNombre} afectado: quedan ${puntosPendientes} puntos de monitoreo sin cubrir por falta de personal (sin capacidad restante en el mix). Ausencia de ${diasAusencia} día(s).`
      : `Proyecto ${input.proyectoNombre} afectado: ${puntosPendientes} puntos pendientes y ausencia de ${diasAusencia} día(s) con mix reducido a ${monitoristasRestantes} monitorista(s).`;

  return {
    proyectoId: input.proyectoId,
    proyectoNombre: input.proyectoNombre,
    puntosPendientes,
    monitoristasRestantes,
    diasRetrasoEstimados,
    horasRetrasoEstimadas,
    fechaFinProyectada,
    mensajeAlerta,
  };
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
