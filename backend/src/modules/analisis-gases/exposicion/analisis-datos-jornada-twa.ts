import { sql, type SQL } from 'drizzle-orm';
import { evaluarCalidad, twaConfiable } from '../calidad-medicion';
import type { JornadaExposicion } from '../analisis-datos.contrato';

/**
 * La jornada del TWA (HT-87) y el ajuste del límite al turno. Las constantes
 * viven solo aquí: las usan a la vez el cálculo en TypeScript (la tabla de
 * jornadas, el rótulo del gráfico) y en SQL (la curva acumulada y el límite
 * dibujado), y si una copia se movía sin la otra el número del rótulo dejaba
 * de coincidir con el final de la curva.
 */

/** Jornada sobre la que la norma escribe el límite de TWA. */
export const JORNADA_NORMA_H = 8;
const HORAS_DIA = 24;
const FACTOR_JORNADA_MINIMO = 0.1;

/**
 * La jornada no se elige: sale de lo que midió el detector, que va puesto en
 * el trabajador de la entrada a la salida. Son las horas del día tal cual
 * están en el Excel importado, de la primera lectura a la última (HT-87), y
 * son las que muestra la pantalla: 5 h importadas se rotulan "5 h". Un hueco
 * con el equipo apagado no la acorta; eso lo marca la cobertura.
 */
export function horasJornada(jornadaMin: number): number {
  const h = jornadaMin / 60;
  return Number.isFinite(h) && h > 0 ? h : 0;
}

/**
 * Horas entre las que se divide la dosis: las del Excel, pero nunca menos de
 * 8 (criterio de HT-87, pendiente de validar con la Ing. Jenny).
 *
 * El límite de TWA es un promedio de 8 h. Si el trabajador pasó 5 h a 8 ppm y
 * el resto del turno sin gas, su TWA de 8 h es 5 ppm; dividir entre 5 daría
 * 8 ppm, una sobreexposición que la norma no mide. Que esas 5 h no basten
 * para afirmar nada lo dice `twaConfiable`. Por encima de 8 h se usan las
 * horas reales: dividir 12 h entre 8 inventaría una concentración que nunca
 * hubo, y el turno largo ya se castiga bajando el límite (`factorJornada`).
 */
export function horasReparto(jornadaMin: number): number {
  return Math.max(horasJornada(jornadaMin), JORNADA_NORMA_H);
}

/**
 * TWA de un día: su dosis repartida sobre su propia jornada (`twa_jornada` de
 * `sqlExposicion`) con el mínimo de `horasReparto`. Antes se repartía sobre el
 * lapso de toda la consulta, y en cuanto el rango abarcaba dos días el divisor
 * saltaba al tope: el mismo día pasaba de 4.375 a 2.1875 ppm y una jornada
 * sobreexpuesta podía salir conforme (DEF-02).
 */
export function twaDia(dosis: number, jornadaMin: number): number {
  return dosis / (horasReparto(jornadaMin) * 3600);
}

/**
 * Cuánto baja el límite de exposición cuando el turno pasa de 8 h, por el
 * modelo de Brief & Scala: FR = (8/h) × (24−h)/16. Con 8 h vale 1 y el
 * límite queda tal cual; con 12 h lo parte por la mitad.
 *
 * Sin este ajuste, alargar el turno haría salir la jornada *más* segura: la
 * misma dosis repartida sobre más horas, comparada contra el mismo número.
 * Es al revés: más horas expuesto es más daño y menos tiempo para
 * eliminarlo, que es justo lo que el factor recoge.
 */
export function factorJornada(horas: number): number {
  if (horas <= JORNADA_NORMA_H) return 1;
  return Math.max(
    FACTOR_JORNADA_MINIMO,
    (JORNADA_NORMA_H / horas) *
      ((HORAS_DIA - horas) / (HORAS_DIA - JORNADA_NORMA_H)),
  );
}

/** Una fila de `jornadas` de `sqlExposicion`, tal como la devuelve PostgreSQL. */
export interface FilaJornadaExposicion {
  fecha: string;
  inicio: string;
  fin: string;
  lecturas: number;
  dosis: number;
  jornada_min: number;
  cobertura_min: number;
  cadencia_min: number | null;
}

/** Cada fila usa únicamente la dosis, duración y límite de su día. */
export function mapJornadaExposicion(
  fila: FilaJornadaExposicion,
  limiteBase: number | null,
  aplicaExposicion = true,
  /**
   * HU-18: jornada de un escenario simulado. Sustituye a las horas del Excel
   * en el reparto de la dosis y en el ajuste del límite; la calidad de la
   * medición sigue saliendo de lo que de verdad se midió.
   */
  horasSimuladas: number | null = null,
): JornadaExposicion {
  const jornadaMin = Number(fila.jornada_min);
  const coberturaMin = Number(fila.cobertura_min);
  const minCalculo = horasSimuladas !== null ? horasSimuladas * 60 : jornadaMin;
  const jornadaHoras = horasJornada(minCalculo);
  const factor = aplicaExposicion ? factorJornada(jornadaHoras) : 1;
  const calidad = evaluarCalidad(
    jornadaMin,
    coberturaMin,
    fila.cadencia_min === null ? null : Number(fila.cadencia_min),
    undefined,
    aplicaExposicion,
  );
  const twa =
    aplicaExposicion && calidad.indicadoresDisponibles
      ? twaDia(Number(fila.dosis), minCalculo)
      : null;
  const limiteTwa =
    aplicaExposicion && limiteBase !== null
      ? Math.round(limiteBase * factor * 1000) / 1000
      : null;
  const confiable =
    twa !== null && twaConfiable(coberturaMin) && calidad.cadenciaAdecuada;
  return {
    fecha: fila.fecha,
    inicio: fila.inicio,
    fin: fila.fin,
    lecturas: Number(fila.lecturas),
    jornadaMin,
    jornadaHoras,
    horasReparto: horasReparto(minCalculo),
    coberturaMin,
    factorJornada: factor,
    limiteTwaBase: limiteBase,
    limiteTwa,
    twa,
    porcentajeDelLimite:
      twa !== null && limiteTwa !== null && limiteTwa > 0
        ? (twa / limiteTwa) * 100
        : null,
    confiable,
    aplicaExposicion,
    calidad,
    motivo: !aplicaExposicion
      ? 'No aplica TWA: evaluación por valores instantáneos.'
      : !calidad.indicadoresDisponibles
        ? calidad.motivos[0]
        : !confiable
          ? calidad.motivos.join(' ') ||
            'No confiable: se requieren al menos 6 h medidas y cadencia adecuada.'
          : null,
  };
}

/**
 * Cómo va el TWA de cada jornada, lectura a lectura, para la curva del
 * gráfico: la dosis acumulada del día repartida sobre la jornada de ESE día
 * (de su primera a su última lectura, con el mínimo de 8 h de `horasReparto`). Va sobre `movil`.
 *
 * Antes se repartía sobre la jornada del día elegido para el TWA, una sola
 * para todo el rango: con un día de 7 h y otro de 12 h, la curva del de 7 h
 * acababa en 2.92 ppm en vez de 4.375, el valor que da consultándolo solo.
 * Así cada curva acaba en el TWA de su día, consulte el rango que se consulte.
 */
export function sqlTwaAcumulado(horasSimuladas: number | null = null): SQL {
  // HU-18: con una jornada simulada todos los días se reparten sobre ella,
  // igual que `mapJornadaExposicion`, y la curva acaba en el TWA simulado.
  if (horasSimuladas !== null)
    return sql`SUM(vc * dt) OVER (PARTITION BY date_trunc('day', t) ORDER BY t)
      / (${horasReparto(horasSimuladas * 60)}::float8 * 3600.0)`;
  return sql`SUM(vc * dt) OVER (PARTITION BY date_trunc('day', t) ORDER BY t)
      / GREATEST(EXTRACT(EPOCH FROM (MAX(t) OVER (PARTITION BY date_trunc('day', t)) - MIN(t) OVER (PARTITION BY date_trunc('day', t)))), ${JORNADA_NORMA_H} * 3600.0)`;
}

/** `factorJornada` en SQL: el límite dibujado y los puntos que se conservan también son propios de cada día. */
export function sqlLimiteTwaJornada(
  limiteBase: number | null,
  horasSimuladas: number | null = null,
): SQL {
  if (horasSimuladas !== null)
    return sql`ROUND((${limiteBase}::numeric * ${factorJornada(horasSimuladas)}::numeric)::numeric, 3)`;
  const horas = sql`(EXTRACT(EPOCH FROM (MAX(t) OVER (PARTITION BY t::date) - MIN(t) OVER (PARTITION BY t::date))) / 3600.0)`;
  return sql`ROUND((${limiteBase}::numeric * CASE WHEN ${horas} <= ${JORNADA_NORMA_H}::numeric THEN 1
    ELSE GREATEST(${FACTOR_JORNADA_MINIMO}::numeric,
      (${JORNADA_NORMA_H}::numeric / NULLIF(${horas}, 0)) *
      ((${HORAS_DIA}::numeric - ${horas}) / ${HORAS_DIA - JORNADA_NORMA_H}::numeric)) END)::numeric, 3)`;
}
