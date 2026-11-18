import type { Umbral } from "@/modules/monitoreo/analisis-datos.api";

/**
 * Qué juego de límites enseña el panel de Configuración: los del estándar de
 * la mina (los vigentes, los que se editan) o los que trae grabados el equipo
 * en el export. Los del equipo solo se miran ahí: la tabla hora a hora, los
 * KPI, los gráficos y el informe evalúan siempre con los vigentes.
 *
 * HU-11 (SIG-616): los gráficos ya no los dibujan. El gráfico principal lleva
 * solo la línea de la norma, y los límites del equipo se consultan en
 * Configuración (sección «Límites del equipo» y la pestaña «Los que trae el
 * equipo» del panel de límites).
 */
export type OrigenLimites = "norma" | "equipo";

/**
 * Rótulos de las tres rayas de alarma de la norma.
 *
 * Un gas con mínimo y máximo (el O₂) los lleva así, «Mínimo» y «Máximo»: como
 * «Acción mín./máx.» el panel lo llamaba «Alarma baja (máx.)» y la clave del
 * gráfico «punto de ajuste de la alarma alta», dos nombres para el mismo
 * 23.5. En los tóxicos solo hay techo y «Acción» es su alarma baja.
 */
export function rotulosLimites(u: Umbral): {
  minimo: string;
  maximo: string;
  evacuacion: string;
} {
  return {
    minimo: "Mínimo",
    maximo: u.limiteInferior !== null ? "Máximo" : "Acción",
    evacuacion: "Evacuación",
  };
}
