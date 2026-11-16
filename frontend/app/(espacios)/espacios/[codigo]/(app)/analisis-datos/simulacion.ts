import type {
  CambioSimulado,
  EscenarioSimulado,
  Serie,
  VariableSimulable,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtValor } from "./formato";

/** El rótulo que acompaña a todo lo simulado, en pantalla y en el Excel. */
export const ROTULO_SIMULACION = "ESCENARIO SIMULADO";

/**
 * HU-18 (SIG-813): lo que necesita la pantalla del modo simulación, sin
 * React. Las reglas viven en el backend (`analisis-datos-simulacion.ts`,
 * SIG-811) y el cálculo también (SIG-812): aquí solo se arma el escenario a
 * partir del formulario y se ponen lado a lado la serie vigente y la simulada.
 */

/** Un campo del formulario: su variable, cómo se rotula y en qué unidad. */
export interface CampoSimulacion {
  variable: VariableSimulable;
  etiqueta: string;
  unidad: string;
  ayuda: string;
}

/** El formulario: un texto por variable, como lo escribe la persona. */
export type ValoresSimulacion = Partial<Record<VariableSimulable, string>>;

/**
 * Las variables que tiene sentido mover en este gas. El mínimo solo si el gas
 * lo tiene (O₂); STEL, TWA y jornada solo si se evalúa por exposición.
 */
export function camposSimulacion(serie: Serie): CampoSimulacion[] {
  const u = serie.umbral;
  const unidad = serie.unidad;
  const expo = serie.exposicion.aplicaExposicion;
  const campos: CampoSimulacion[] = [];
  if (u.limiteInferior !== null)
    campos.push({
      variable: "limiteInferior",
      etiqueta: "Mínimo",
      unidad,
      ayuda: "Por debajo de este valor la lectura queda fuera de límite.",
    });
  campos.push(
    {
      variable: "limiteSuperior",
      etiqueta: u.limiteInferior !== null ? "Máximo" : "Alarma baja (acción)",
      unidad,
      ayuda: "Punto de ajuste: la hora que lo toca queda fuera de límite.",
    },
    {
      variable: "evacuacion",
      etiqueta: "Alarma alta (evacuación)",
      unidad,
      ayuda: "Vacío = sin alarma de evacuación en el escenario.",
    },
  );
  if (expo)
    campos.push(
      {
        variable: "stel",
        etiqueta: "STEL",
        unidad,
        ayuda: "Límite de la media de 15 min.",
      },
      {
        variable: "twa",
        etiqueta: "TWA (8 h)",
        unidad,
        ayuda: "Límite de 8 h; se ajusta solo a la jornada, como el vigente.",
      },
      {
        variable: "jornadaHoras",
        etiqueta: "Jornada",
        unidad: "h",
        ayuda: "Horas sobre las que se reparte la dosis (de 1 a 24).",
      },
    );
  return campos;
}

/** Número → texto del campo, sin ceros de más. */
const texto = (v: number | null) =>
  v === null ? "" : String(Math.round(v * 1000) / 1000);

/**
 * Lo vigente, como valores iniciales del formulario. El TWA es el de 8 h
 * (`twaNorma`): `umbral.twa` ya viene ajustado a la jornada.
 */
export function valoresVigentes(serie: Serie): ValoresSimulacion {
  const u = serie.umbral;
  return {
    limiteInferior: texto(u.limiteInferior),
    limiteSuperior: texto(u.limiteSuperior),
    evacuacion: texto(u.evacuacion),
    stel: texto(u.stel),
    twa: texto(serie.twaNorma),
    jornadaHoras: texto(serie.jornadaHoras > 0 ? serie.jornadaHoras : null),
  };
}

/**
 * El escenario que sale del formulario: solo lo que difiere de lo vigente.
 * Vacío = quitar el límite (en la jornada, volver a las horas del Excel).
 * Devuelve el error a mostrar si algún campo no es un número.
 */
export function escenarioDelFormulario(
  valores: ValoresSimulacion,
  vigentes: ValoresSimulacion,
  campos: CampoSimulacion[],
): { escenario: EscenarioSimulado } | { error: string } {
  const escenario: EscenarioSimulado = {};
  for (const c of campos) {
    const crudo = (valores[c.variable] ?? "").trim().replace(",", ".");
    if (crudo === (vigentes[c.variable] ?? "")) continue;
    if (crudo === "") {
      escenario[c.variable] = null;
      continue;
    }
    const n = Number(crudo);
    if (!Number.isFinite(n))
      return { error: `${c.etiqueta}: escribe un número.` };
    escenario[c.variable] = n;
  }
  return { escenario };
}

/** Una fila de la comparación: un indicador, vigente frente a simulado. */
export interface FilaComparacion {
  indicador: string;
  vigente: string;
  simulado: string;
  cambia: boolean;
  /** El simulado empeora (rojo) o mejora (verde) frente al vigente. */
  sentido: "peor" | "mejor" | null;
}

const conUnidad = (v: number | null, unidad: string) =>
  v === null ? "—" : `${fmtValor(v)} ${unidad}`.trim();

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v)} %`);

/** La jornada de referencia del TWA: la de mayor proporción de su límite. */
function jornadaReferencia(s: Serie) {
  return (
    s.jornadas.find((j) => j.fecha === s.exposicion.twa?.fecha) ??
    s.jornadas[0] ??
    null
  );
}

/** ¿El STEL de la serie pasa su límite? `null` si no se puede decir. */
function stelExcede(s: Serie): boolean | null {
  const stel = s.exposicion.stel;
  if (!stel || s.umbral.stel === null) return null;
  return stel.valor > s.umbral.stel;
}

/** ¿El TWA de la jornada de referencia pasa su límite ajustado? */
function twaExcede(s: Serie): boolean | null {
  const j = jornadaReferencia(s);
  if (!j || j.twa === null || j.limiteTwa === null) return null;
  return j.twa > j.limiteTwa;
}

/** Horas con lecturas que quedan fuera de límite. */
export const horasFuera = (s: Serie) =>
  s.horas.filter((h) => h.lecturas > 0 && h.fueraLimite).length;

/**
 * El estado de la serie en una palabra: fuera de límite si alguna hora cruzó
 * el punto de ajuste o el STEL o el TWA pasan del suyo.
 */
export function estadoSerie(s: Serie): "Fuera de límite" | "Dentro de límites" {
  return horasFuera(s) > 0 || stelExcede(s) === true || twaExcede(s) === true
    ? "Fuera de límite"
    : "Dentro de límites";
}

const siNo = (v: boolean | null) => (v === null ? "—" : v ? "Excede" : "No excede");

/**
 * La serie vigente y la simulada, indicador por indicador. Solo los que el
 * gas tiene: O₂ y LEL no llevan STEL ni TWA.
 */
export function filasComparacion(
  vigente: Serie,
  simulada: Serie,
): FilaComparacion[] {
  const u = vigente.unidad;
  const filas: FilaComparacion[] = [];
  const fila = (
    indicador: string,
    v: string,
    s: string,
    sentido: FilaComparacion["sentido"] = null,
  ) =>
    filas.push({
      indicador,
      vigente: v,
      simulado: s,
      cambia: v !== s,
      sentido: v !== s ? sentido : null,
    });
  const hv = horasFuera(vigente);
  const hs = horasFuera(simulada);
  fila(
    "Estado",
    estadoSerie(vigente),
    estadoSerie(simulada),
    estadoSerie(simulada) === "Fuera de límite" ? "peor" : "mejor",
  );
  fila(
    "Horas fuera de límite",
    String(hv),
    String(hs),
    hs > hv ? "peor" : "mejor",
  );
  if (vigente.umbral.limiteInferior !== null)
    fila(
      "Mínimo",
      conUnidad(vigente.umbral.limiteInferior, u),
      conUnidad(simulada.umbral.limiteInferior, u),
    );
  fila(
    vigente.umbral.limiteInferior !== null ? "Máximo" : "Alarma baja (acción)",
    conUnidad(vigente.umbral.limiteSuperior, u),
    conUnidad(simulada.umbral.limiteSuperior, u),
  );
  fila(
    "Alarma alta (evacuación)",
    conUnidad(vigente.umbral.evacuacion, u),
    conUnidad(simulada.umbral.evacuacion, u),
  );
  if (!vigente.exposicion.aplicaExposicion) return filas;

  fila(
    "Límite STEL",
    conUnidad(vigente.umbral.stel, u),
    conUnidad(simulada.umbral.stel, u),
  );
  fila(
    "STEL frente a su límite",
    siNo(stelExcede(vigente)),
    siNo(stelExcede(simulada)),
    stelExcede(simulada) ? "peor" : "mejor",
  );
  const jv = jornadaReferencia(vigente);
  const js = jornadaReferencia(simulada);
  fila(
    "Jornada del TWA",
    jv ? `${fmtValor(jv.horasReparto)} h` : "—",
    js ? `${fmtValor(js.horasReparto)} h` : "—",
  );
  fila(
    "TWA de la jornada",
    conUnidad(jv?.twa ?? null, u),
    conUnidad(js?.twa ?? null, u),
  );
  fila(
    "Límite TWA ajustado",
    conUnidad(jv?.limiteTwa ?? null, u),
    conUnidad(js?.limiteTwa ?? null, u),
  );
  const pv = jv?.porcentajeDelLimite ?? null;
  const ps = js?.porcentajeDelLimite ?? null;
  fila(
    "TWA / límite",
    pct(pv),
    pct(ps),
    pv !== null && ps !== null ? (ps > pv ? "peor" : "mejor") : null,
  );
  fila(
    "TWA frente a su límite",
    siNo(twaExcede(vigente)),
    siNo(twaExcede(simulada)),
    twaExcede(simulada) ? "peor" : "mejor",
  );
  return filas;
}

const NOMBRES: Record<VariableSimulable, string> = {
  limiteInferior: "Mínimo",
  limiteSuperior: "Alarma baja / máximo",
  evacuacion: "Alarma alta (evacuación)",
  stel: "STEL",
  twa: "TWA (8 h)",
  jornadaHoras: "Jornada",
};

/** «STEL: 5 → 4 ppm», para el aviso de la pantalla y la cabecera del Excel. */
export function textoCambio(c: CambioSimulado, unidad: string): string {
  const u = c.variable === "jornadaHoras" ? "h" : unidad;
  const v = (n: number | null) =>
    n === null ? "sin límite" : `${fmtValor(n)} ${u}`.trim();
  return `${NOMBRES[c.variable]}: ${v(c.vigente)} → ${v(c.simulado)}`;
}
