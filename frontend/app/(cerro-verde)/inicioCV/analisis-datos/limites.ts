import type {
  Serie,
  Umbral,
  UmbralEquipo,
} from "@/modules/monitoreo/analisis-datos.api";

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
 * trae alarma alta ni margen de aviso, así que el margen desaparece.
 *
 * Los «Low/High Limit» del export no son un rango mín–máx: en todos los
 * archivos vistos Low > High (H₂S 20/10, SO₂ 5/2, O₂ 25/22.5) y el High es el
 * TWA Limit. Son dos techos de exposición. Tomado como mínimo, el «Low» de
 * H₂S ponía fuera de límite cada lectura en 0 ppm: el gráfico salía entero en
 * rojo, el eje se estiraba hasta 25 y la curva quedaba aplastada. Así que el
 * techo más bajo hace de primer nivel y el más alto del segundo (el sitio de
 * la evacuación). Solo si el export trae un mínimo coherente (Low < High) de
 * un gas que se sale por abajo —el que tiene mínimo en el estándar, O₂— se
 * respeta como mínimo.
 *
 * Si no lo trae, el mínimo sigue siendo el del estándar: sin él, la alarma de
 * O₂ a 19.5 %vol del 24-08 desaparecía de esta pestaña y la curva parecía
 * limpia. Se rotula «Estándar mín.» para que no pase por un dato del equipo.
 */
function umbralDelEquipo(u: Umbral): Umbral | null {
  const eq = u.equipo;
  if (!eq) return null;
  const { limiteInferior: lo, limiteSuperior: hi } = eq;
  const base = {
    ...u,
    holgura: null,
    stel: eq.stel,
    twa: eq.twa,
    fuenteNorma: FUENTE_EQUIPO,
  };
  const porAbajo = u.limiteInferior !== null;
  if (porAbajo && lo !== null && hi !== null && lo < hi)
    return {
      ...base,
      limiteInferior: lo,
      limiteSuperior: hi,
      evacuacion: null,
    };
  const techos = [
    ...new Set([lo, hi].filter((v): v is number => v !== null)),
  ].sort((a, b) => a - b);
  return {
    ...base,
    limiteInferior: u.limiteInferior,
    limiteSuperior: techos[0] ?? null,
    evacuacion: techos[1] ?? null,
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

/**
 * Con qué nombre trae el export ese valor —«Low Limit», «High Limit» o los
 * dos— y lo que ese nombre promete ser.
 */
function nombreEnExport(eq: UmbralEquipo, valor: number | null): string {
  const low = valor !== null && valor === eq.limiteInferior;
  const high = valor !== null && valor === eq.limiteSuperior;
  return low && high
    ? "Low/High Limit"
    : low
      ? "Low Limit (mín.)"
      : "High Limit (máx.)";
}

/**
 * Con los límites del equipo, ¿el mínimo dibujado es el del estándar porque
 * el export no trae uno que sirva?
 */
export function minimoDelEstandar(u: Umbral): boolean {
  return (
    esDelEquipo(u) &&
    !!u.equipo &&
    u.limiteInferior !== null &&
    u.limiteInferior !== u.equipo.limiteInferior
  );
}

/**
 * Low y High del export cuando vienen al revés: el que se llama mínimo por
 * encima del que se llama máximo (H₂S 20 y 10). Se dibujan como dos techos
 * para no teñir de rojo cada lectura en 0, pero la contradicción tiene que
 * verse en el gráfico: es lo que se le enseña al ingeniero para decir que ese
 * juego de límites no sirve como rango.
 */
export function limitesInvertidos(
  u: Umbral,
): { low: number; high: number } | null {
  if (!esDelEquipo(u) || !u.equipo) return null;
  const { limiteInferior: low, limiteSuperior: high } = u.equipo;
  return low !== null && high !== null && low > high ? { low, high } : null;
}

/**
 * Rótulos de las tres rayas de alarma. Con los límites del equipo cada raya
 * lleva el nombre de la columna del export de la que sale, y entre paréntesis
 * lo que esa columna dice ser: con el export invertido se lee «Low Limit
 * (mín.)» encima de «High Limit (máx.)». «Equipo máx.» y «Evacuación» decían
 * de ellas lo que el archivo no dice.
 */
export function rotulosLimites(u: Umbral): {
  minimo: string;
  maximo: string;
  evacuacion: string;
} {
  if (!esDelEquipo(u) || !u.equipo)
    return { minimo: "Acción", maximo: "Acción", evacuacion: "Evacuación" };
  return {
    minimo: minimoDelEstandar(u)
      ? "Estándar mín."
      : `Equipo · ${nombreEnExport(u.equipo, u.limiteInferior)}`,
    maximo: `Equipo · ${nombreEnExport(u.equipo, u.limiteSuperior)}`,
    evacuacion: `Equipo · ${nombreEnExport(u.equipo, u.evacuacion)}`,
  };
}
