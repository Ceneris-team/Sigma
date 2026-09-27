import type { Serie, Umbral } from "@/modules/monitoreo/analisis-datos.api";

/**
 * Qué juego de límites dibujan los gráficos: los del estándar de la mina
 * (los vigentes, los que se editan con «Configurar límites») o los que trae
 * grabados el equipo en el export. Los del equipo solo se miran: la tabla
 * hora a hora, los KPI y el informe siguen evaluando con los vigentes.
 */
export type OrigenLimites = "norma" | "equipo";

/** Marca en `fuenteNorma` de un umbral armado con los límites del equipo. */
const FUENTE_EQUIPO = "Export del equipo";

/**
 * El umbral con los límites del equipo en lugar de los vigentes. El export no
 * trae alarma alta ni margen de aviso, así que esas líneas desaparecen.
 */
function umbralDelEquipo(u: Umbral): Umbral | null {
  const eq = u.equipo;
  if (!eq) return null;
  return {
    ...u,
    limiteInferior: eq.limiteInferior,
    limiteSuperior: eq.limiteSuperior,
    evacuacion: null,
    holgura: null,
    stel: eq.stel,
    twa: eq.twa,
    fuenteNorma: FUENTE_EQUIPO,
  };
}

/** La serie tal como la dibujan los gráficos según el origen elegido. */
export function serieConLimites(serie: Serie, origen: OrigenLimites): Serie {
  if (origen === "norma") return serie;
  const umbral = umbralDelEquipo(serie.umbral);
  return umbral ? { ...serie, umbral } : serie;
}

/** ¿El umbral son los límites del equipo y no los vigentes? */
export function esDelEquipo(u: Umbral): boolean {
  return u.fuenteNorma === FUENTE_EQUIPO;
}

/**
 * Cómo se rotula el punto de ajuste en los gráficos: «Acción» es el nombre
 * del estándar; con los límites del equipo sería mentir, son «Equipo».
 */
export function rotuloAccion(u: Umbral): string {
  return esDelEquipo(u) ? "Equipo" : "Acción";
}
