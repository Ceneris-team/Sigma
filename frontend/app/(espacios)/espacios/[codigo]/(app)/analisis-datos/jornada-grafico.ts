import type {
  JornadaExposicion,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import { esDelEquipo } from "./limites";

/** Una gráfica de exposición compara únicamente los datos y el límite de ese día. */
export function serieDeJornada(
  serie: Serie,
  jornada: JornadaExposicion,
): Serie {
  const dentro = (t: string) => t.slice(0, 10) === jornada.fecha;
  const puntos = serie.puntos.filter(([t]) => dentro(t));
  const pico = puntos.reduce<[string, number] | null>(
    (m, p) => (!m || p[1] > m[1] ? p : m),
    null,
  );
  const minimo = puntos.reduce<[string, number] | null>(
    (m, p) => (!m || p[1] < m[1] ? p : m),
    null,
  );
  const inicio = `${jornada.fecha}T00:00:00`;
  const fin = `${jornada.fecha}T23:59:59.999`;
  const recortar = <
    T extends { inicio: string; fin: string; minutos?: number },
  >(
    tramos: T[],
  ): T[] =>
    tramos
      .filter((t) => t.inicio <= fin && t.fin >= inicio)
      .map((t) => {
        const desde = t.inicio < inicio ? inicio : t.inicio;
        const hasta = t.fin > fin ? fin : t.fin;
        return {
          ...t,
          inicio: desde,
          fin: hasta,
          ...(t.minutos === undefined
            ? {}
            : {
                minutos:
                  (Date.parse(`${hasta}Z`) - Date.parse(`${desde}Z`)) / 60000,
              }),
        };
      });
  return {
    ...serie,
    jornadas: [jornada],
    calidad: jornada.calidad,
    jornadaMin: jornada.jornadaMin,
    jornadaHoras: jornada.jornadaHoras,
    horasReparto: jornada.horasReparto,
    factorJornada: jornada.factorJornada,
    twaNorma: jornada.limiteTwaBase,
    umbral: {
      ...serie.umbral,
      twa: esDelEquipo(serie.umbral) ? serie.umbral.twa : jornada.limiteTwa,
    },
    exposicion: {
      ...serie.exposicion,
      twa:
        jornada.twa === null
          ? null
          : {
              valor: jornada.twa,
              fecha: jornada.fecha,
              coberturaMin: jornada.coberturaMin,
              confiable: jornada.confiable,
            },
      lecturas: jornada.lecturas,
      coberturaMin: jornada.coberturaMin,
      periodoMin: jornada.jornadaMin,
      pico: pico ? { hora: pico[0], valor: pico[1] } : null,
      minimo: minimo ? { hora: minimo[0], valor: minimo[1] } : null,
    },
    horas: serie.horas.filter((h) => dentro(h.hora)),
    puntos,
    intervalos: serie.intervalos.filter((p) => dentro(p.t)),
    media15: jornada.calidad.indicadoresDisponibles
      ? serie.media15.filter(([t]) => dentro(t))
      : [],
    acumulado: jornada.calidad.indicadoresDisponibles
      ? serie.acumulado.filter(([t]) => dentro(t))
      : [],
    eventos: serie.eventos.filter((e) => dentro(e.t)),
    rafagas: recortar(serie.rafagas),
    huecos: recortar(serie.huecos),
    huecosCubiertos: recortar(serie.huecosCubiertos),
    comparacion:
      serie.comparacion?.map((c) => ({
        ...c,
        puntos: c.puntos.filter(([t]) => dentro(t)),
      })) ?? null,
  };
}
