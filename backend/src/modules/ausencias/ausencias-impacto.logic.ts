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

export function calcularImpactoProyecto(
  input: ImpactoProyectoInput,
  puntosPorDia = PUNTOS_POR_DIA_DEFAULT,
): ImpactoProyectoResult {
  const puntosTotales = input.puntosTotalesMonitoreo ?? 0;
  const puntosPendientes = Math.max(0, puntosTotales - input.puntosAsignadosMetas);
  const monitoristasRestantes = Math.max(0, input.monitoristasAsignados - 1);

  let diasRetrasoEstimados = 0;
  if (monitoristasRestantes > 0 && puntosPendientes > 0) {
    const capacidadDiaria = monitoristasRestantes * puntosPorDia;
    diasRetrasoEstimados = Math.ceil(puntosPendientes / capacidadDiaria);
  } else if (puntosPendientes > 0) {
    diasRetrasoEstimados = Math.max(1, Math.ceil(puntosPendientes / puntosPorDia));
  }

  const horasRetrasoEstimadas = diasRetrasoEstimados * 24;
  const fechaFinProyectada =
    diasRetrasoEstimados > 0
      ? addDaysIso(input.fechaFinActual, diasRetrasoEstimados)
      : input.fechaFinActual;

  const mensajeAlerta =
    monitoristasRestantes === 0
      ? `Proyecto ${input.proyectoNombre} afectado: quedan ${puntosPendientes} puntos de monitoreo sin cubrir por falta de personal (sin capacidad restante en el mix).`
      : `Proyecto ${input.proyectoNombre} afectado: quedan ${puntosPendientes} puntos de monitoreo sin cubrir por falta de personal`;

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
