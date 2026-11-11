import { BadRequestException } from '@nestjs/common';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import { gasJustificaciones, gasUmbrales } from '../../db/schema/monitoreo';
import { consultarDetectores } from './detectores';
import {
  evaluarCalidad,
  STEL_COBERTURA_MIN,
  TWA_COBERTURA_MIN,
  stelConfiable,
  twaConfiable,
} from './calidad-medicion';
import { CADENCIA_MIN, iso, num, rangoFechas } from './analisis-datos-valores';
import type { OrigenLecturas } from './analisis-datos-parser';
import type {
  BloqueMalla,
  Exposicion,
  FilaJornadaExposicion,
  HoraAgregada,
  JornadaExposicion,
  ParamsSerie,
  Serie,
  Umbral,
} from './analisis-datos.service';
import { mapUmbral, SIN_REFERENCIA } from './analisis-datos-umbrales';

// ── Constantes ────────────────────────────────────────────────────────────────

const MAX_PUNTOS = 5000;

/** Tope por curva al comparar orígenes: son varias a la vez en el mismo eje. */
const MAX_PUNTOS_FUENTE = 2000;

const PUNTOS_POR_HORA = 60 / CADENCIA_MIN;

/** Tope de intervalos que devuelve `serie` (≈ 90 días a 5 min). */
const MAX_INTERVALOS = 26_000;

/**
 * Silencio a partir del cual un tramo sin lecturas se declara hueco. El doble
 * de la cadencia nominal: el Blackline se retrasa uno o dos minutos a menudo.
 * El caso típico es el equipo apagado a media jornada (06:08→06:34 el
 * 24-08-2026), que el gráfico unía con una recta. Con un export incompleto
 * salen más: el Device Log solo tiene tramos de hasta 30 min vacíos que el
 * STEL.xlsx cubre con su lectura de cada 5 min.
 */
const HUECO_MIN = 10;

/** Ventana del STEL: 15 min móviles, como la define la norma. */
export const STEL_MIN = 15;

/**
 * Cobertura mínima para dar una métrica por confiable y no solo por
 * indicativa. El STEL pide 10 de sus 15 min: con menos tiempo medido, un
 * pico corto domina la media móvil y el número deja de representar al cuarto
 * de hora. El TWA pide 6 h del día, porque la dosis de media jornada
 * repartida sobre la jornada completa siempre sale baja, y baja es la
 * dirección peligrosa en un dato de seguridad.
 *
 * Viven en calidad-medicion.ts, porque la misma regla se aplica en
 * dos sitios: el ORDER BY de `sqlExposicion`, que prefiere los tramos bien
 * cubiertos, y la marca `confiable` que llega a la pantalla. Si se separaran,
 * el sistema podría elegir un tramo y luego rotularlo con otro criterio.
 */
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

/** Jornada sobre la que la norma escribe el límite de TWA. */
export const JORNADA_NORMA_H = 8;
const HORAS_DIA = 24;
const FACTOR_JORNADA_MINIMO = 0.1;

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

/** Cada fila usa únicamente la dosis, duración y límite de su día. */
export function mapJornadaExposicion(
  fila: FilaJornadaExposicion,
  limiteBase: number | null,
  aplicaExposicion = true,
): JornadaExposicion {
  const jornadaMin = Number(fila.jornada_min);
  const coberturaMin = Number(fila.cobertura_min);
  const jornadaHoras = horasJornada(jornadaMin);
  const factor = aplicaExposicion ? factorJornada(jornadaHoras) : 1;
  const calidad = evaluarCalidad(
    jornadaMin,
    coberturaMin,
    fila.cadencia_min === null ? null : Number(fila.cadencia_min),
  );
  const twa =
    aplicaExposicion && calidad.indicadoresDisponibles
      ? twaDia(Number(fila.dosis), jornadaMin)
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
    horasReparto: horasReparto(jornadaMin),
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
          ? 'No confiable: se requieren al menos 6 h medidas y cadencia adecuada.'
          : null,
  };
}

/** Gases que se evalúan por mínimo/máximo instantáneo, no por media de exposición. */
const GASES_SIN_EXPOSICION = new Set(['O2', 'LEL']);

/**
 * La cadena de CTEs sobre la que se calcula toda la serie: el promedio por
 * hora, el STEL y el TWA salen de aquí, así que las tres métricas hablan
 * siempre de las mismas lecturas.
 *
 *   lect   la lectura cruda, con `v` tal cual y `vc` con los negativos en 0
 *   bins   la malla fija de CADENCIA_MIN, con promedio, mín y máx del bloque
 *   dur    cuánto estuvo vigente cada lectura, topado en la cadencia
 *   movil  la media de 15 min ponderada por tiempo, y su cobertura
 *
 * `filas` es de dónde salen las lecturas y tiene que devolver las columnas
 * `t` (timestamp) y `valor` (numérico). En producción es `gas_lecturas`
 * filtrada; en las pruebas de QA, una lista de valores literal. El resto del
 * cálculo es el mismo en los dos casos, que es justamente lo que permite
 * verificarlo sin montar una jornada en la base.
 */
export function cteIntervalos(filas: SQL): SQL {
  const cadencia = sql`make_interval(mins => ${CADENCIA_MIN})`;
  return sql`
      lect AS (
        -- \`v\` es la lectura tal cual: la que se dibuja y la que da el mínimo.
        -- \`vc\` es la que entra en promedios, STEL y TWA, con los negativos en
        -- 0: un ppm negativo es deriva del cero del sensor, no gas, y restaba
        -- exposición (el SO₂ del 2026-08-24 marcó -2.1 a las 16:11:26 y dejaba
        -- el promedio del día en -0.01).
        SELECT t, valor::float8 AS v, GREATEST(valor::float8, 0) AS vc
        FROM (${filas}) AS fuente
      ),
      bins AS (
        SELECT date_bin(${cadencia}, t, TIMESTAMP '2000-01-01') AS b,
               AVG(vc) AS v, MIN(v) AS vmin, MAX(v) AS vmax, COUNT(*)::int AS n,
               MIN(t) AS tmin, MAX(t) AS tmax,
               -- Instante de la lectura más baja y de la más alta del bloque,
               -- no de la primera y la última: es lo que permite decir "el
               -- mínimo real fue 19.5 a las 06:39:14" dentro de un bloque cuyo
               -- promedio no cruza nada.
               (ARRAY_AGG(t ORDER BY v ASC, t))[1] AS t_vmin,
               (ARRAY_AGG(t ORDER BY v DESC, t))[1] AS t_vmax
        FROM lect
        GROUP BY 1
      ),
      dur AS (
        -- Cuánto estuvo vigente cada lectura: hasta la siguiente, topado en la
        -- cadencia nominal (los 26 min apagado no son exposición sostenida).
        -- LEAST ignora los NULL, así que sin el CASE la última lectura se
        -- llevaría una cadencia entera de exposición que nunca ocurrió.
        -- La siguiente se busca dentro del mismo día: la última lectura de
        -- una jornada no puede valer más porque la consulta incluya el día
        -- siguiente, o el TWA de ese día cambiaría con el rango (DEF-02).
        SELECT t, v, vc,
               CASE WHEN LEAD(t) OVER dia IS NULL THEN 0
                    ELSE LEAST(EXTRACT(EPOCH FROM (LEAD(t) OVER dia - t)), ${CADENCIA_MIN} * 60.0) END AS dt
        FROM lect
        WINDOW dia AS (PARTITION BY date_trunc('day', t) ORDER BY t)
      ),
      movil AS (
        -- Media de los últimos 15 min ponderada por tiempo, no por número de
        -- lecturas: en una ráfaga el detector graba cada 10 s y, contadas una
        -- a una, esas lecturas pesaban 30 veces más que una de 5 min. Así el
        -- gráfico STEL marcaba 0.47 ppm donde el cuarto de hora daba 0.23. De
        -- aquí salen la curva STEL y el STEL del resumen, así que coinciden.
        SELECT t, v, vc, dt,
               (SUM(vc * dt) OVER w / NULLIF(SUM(dt) OVER w, 0))::float8 AS media15,
               LEAST(SUM(dt) OVER w / 60.0, ${STEL_MIN})::float8 AS cob15
        FROM dur
        WINDOW w AS (ORDER BY t RANGE BETWEEN make_interval(mins => ${STEL_MIN}) PRECEDING AND CURRENT ROW)
      )
    `;
}

/**
 * Agregación hora a hora sobre la malla de `bins`: promedio, mínimo, máximo y
 * cuántos intervalos tuvieron dato. La `grilla` rellena las horas sin ninguna
 * lectura para que un corte se vea como corte y no como una hora que no existe.
 */
export function sqlHoras(intervalos: SQL): SQL {
  return sql`
      WITH ${intervalos},
      horas AS (
        SELECT date_trunc('hour', b) AS hora,
               SUM(n)::int AS n,
               COUNT(*)::int AS intervalos,
               to_char(MIN(tmin), 'HH24:MI') AS primera,
               to_char(MAX(tmax), 'HH24:MI') AS ultima,
               MIN(vmin) AS minimo,
               MAX(vmax) AS maximo,
               AVG(v)::float8 AS promedio
        FROM bins
        GROUP BY 1
      ),
      con_cambio AS (
        SELECT hora, n, intervalos, primera, ultima, minimo, maximo, promedio,
               promedio - LAG(promedio) OVER (ORDER BY hora) AS cambio,
               EXTRACT(EPOCH FROM (hora - LAG(hora) OVER (ORDER BY hora))) / 3600.0 AS horas_desde_anterior
        FROM horas
      ),
      grilla AS (
        SELECT generate_series(MIN(hora), MAX(hora), interval '1 hour') AS hora FROM horas
      )
      SELECT to_char(g.hora, 'YYYY-MM-DD"T"HH24:MI:SS') AS hora, c.n, c.intervalos, c.primera, c.ultima, c.minimo, c.maximo, c.promedio, c.cambio, c.horas_desde_anterior
      FROM grilla g
      LEFT JOIN con_cambio c USING (hora)
      ORDER BY g.hora
    `;
}

/**
 * Métricas de exposición de la serie. El STEL es el cuarto de hora de mayor
 * media móvil, prefiriendo los que llegan a 10 min de cobertura; el TWA es la
 * dosis del día que más acumuló, prefiriendo los días con al menos 6 h. En los
 * dos casos se devuelve la cobertura para que quien lo lea sepa si el número
 * es confiable o solo indicativo.
 */
export function sqlExposicion(intervalos: SQL): SQL {
  return sql`
      WITH ${intervalos},
      stel AS (
        SELECT t - make_interval(mins => ${STEL_MIN}) AS cuarto, media15 AS prom, cob15 AS cob FROM movil
        WHERE media15 IS NOT NULL
        ORDER BY (cob15 >= ${STEL_COBERTURA_MIN}) DESC, media15 DESC, t LIMIT 1
      ),
      dias AS (
        SELECT date_trunc('day', t) AS dia, SUM(vc * dt) AS dosis, SUM(dt) / 60.0 AS cob,
               MIN(t) AS primera, MAX(t) AS ultima, COUNT(*)::int AS lecturas,
               EXTRACT(EPOCH FROM (MAX(t) - MIN(t))) / 60.0 AS jornada
        FROM dur GROUP BY 1
      ),
      twa AS (
        SELECT dia, dosis, cob, jornada FROM dias
        ORDER BY (cob >= ${TWA_COBERTURA_MIN}) DESC, dosis DESC LIMIT 1
      ),
      pico AS (SELECT v, t FROM lect ORDER BY v DESC, t LIMIT 1),
      minimo AS (SELECT v, t FROM lect ORDER BY v ASC, t LIMIT 1),
      pasos AS (
        SELECT t, EXTRACT(EPOCH FROM (LEAD(t) OVER (PARTITION BY t::date ORDER BY t) - t)) / 60.0 AS minutos FROM lect
      ),
      totales AS (
        SELECT COUNT(*)::int AS lecturas,
               COUNT(*) FILTER (WHERE v < 0)::int AS negativas,
               (SELECT COUNT(*)::int FROM bins) AS intervalos,
               (SELECT COALESCE(SUM(dt), 0) / 60.0 FROM dur)::float8 AS cobertura_medida_min,
               (SELECT COALESCE(
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos >= 1),
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos > 0)
               ) FROM pasos)::float8 AS cadencia_min,
               (EXTRACT(EPOCH FROM (MAX(t) - MIN(t))) / 60.0)::float8 AS periodo_min
        FROM lect
      )
      SELECT totales.lecturas, totales.negativas, totales.intervalos, totales.periodo_min, totales.cobertura_medida_min, totales.cadencia_min,
             pico.v AS pico_valor, to_char(pico.t, 'YYYY-MM-DD"T"HH24:MI:SS') AS pico_hora,
             minimo.v AS min_valor, to_char(minimo.t, 'YYYY-MM-DD"T"HH24:MI:SS') AS min_hora,
             stel.prom::float8 AS stel_valor, to_char(stel.cuarto, 'YYYY-MM-DD"T"HH24:MI:SS') AS stel_inicio, stel.cob::float8 AS stel_cobertura,
             twa.dosis::float8 AS twa_dosis, to_char(twa.dia, 'YYYY-MM-DD') AS twa_fecha, twa.cob::float8 AS twa_cobertura,
             twa.jornada::float8 AS twa_jornada,
             COALESCE((SELECT jsonb_agg(jsonb_build_object(
               'fecha', to_char(d.dia, 'YYYY-MM-DD'), 'inicio', to_char(d.primera, 'YYYY-MM-DD"T"HH24:MI:SS'),
               'fin', to_char(d.ultima, 'YYYY-MM-DD"T"HH24:MI:SS'), 'lecturas', d.lecturas,
               'dosis', d.dosis, 'jornada_min', d.jornada, 'cobertura_min', d.cob,
               'cadencia_min', (SELECT COALESCE(
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY p.minutos) FILTER (WHERE p.minutos >= 1),
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY p.minutos) FILTER (WHERE p.minutos > 0)
               ) FROM pasos p WHERE p.t::date = d.dia::date)
             ) ORDER BY d.dia) FROM dias d), '[]'::jsonb) AS jornadas
      FROM totales
      LEFT JOIN pico ON TRUE
      LEFT JOIN minimo ON TRUE
      LEFT JOIN stel ON TRUE
      LEFT JOIN twa ON TRUE
    `;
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
export function sqlTwaAcumulado(): SQL {
  return sql`SUM(vc * dt) OVER (PARTITION BY date_trunc('day', t) ORDER BY t)
      / GREATEST(EXTRACT(EPOCH FROM (MAX(t) OVER (PARTITION BY date_trunc('day', t)) - MIN(t) OVER (PARTITION BY date_trunc('day', t)))), ${JORNADA_NORMA_H} * 3600.0)`;
}

/** El límite dibujado y los puntos que se conservan también son propios de cada día. */
export function sqlLimiteTwaJornada(limiteBase: number | null): SQL {
  const horas = sql`(EXTRACT(EPOCH FROM (MAX(t) OVER (PARTITION BY t::date) - MIN(t) OVER (PARTITION BY t::date))) / 3600.0)`;
  return sql`ROUND((${limiteBase}::numeric * CASE WHEN ${horas} <= ${JORNADA_NORMA_H}::numeric THEN 1
    ELSE GREATEST(${FACTOR_JORNADA_MINIMO}::numeric,
      (${JORNADA_NORMA_H}::numeric / NULLIF(${horas}, 0)) *
      ((${HORAS_DIA}::numeric - ${horas}) / ${HORAS_DIA - JORNADA_NORMA_H}::numeric)) END)::numeric, 3)`;
}

// ── Serie (agregación horaria + exposición) ────────────────────────────────

export async function consultarSerie(
  db: PostgresJsDatabase<typeof schema>,
  programaId: string,
  params: ParamsSerie,
): Promise<Serie> {
  const equipo = params.equipo.trim();
  const gas = params.gas.trim().toUpperCase();
  if (!equipo || !gas) throw new BadRequestException('Indica equipo y gas.');
  // `hasta` sin hora incluye todo ese día; con hora, hasta ese segundo.
  const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);

  const [umbralFila] = await db
    .select()
    .from(gasUmbrales)
    .where(
      and(eq(gasUmbrales.programaId, programaId), eq(gasUmbrales.gas, gas)),
    )
    .limit(1);
  const umbral: Umbral = umbralFila
    ? mapUmbral(umbralFila)
    : {
          gas,
          unidad: '',
          ...SIN_REFERENCIA,
          toleranciaDeriva: 0,
          equipo: null,
          norma: null,
        };

  // Filtro común: lecturas de la serie en el rango.
  const filtro = sql`
    programa_id = ${programaId} AND equipo = ${equipo} AND gas = ${gas}
    AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
    AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
  `;
  // El mismo filtro calificado, para las consultas que unen `gas_lecturas`
  // con la tabla puente de procedencia.
  const filtroL = sql`
    l.programa_id = ${programaId} AND l.equipo = ${equipo} AND l.gas = ${gas}
    AND (${desde}::timestamp IS NULL OR l.fecha_local >= ${desde}::timestamp)
    AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
  `;

  // Malla Blackline: cada lectura cae en el intervalo de `CADENCIA_MIN` que
  // la contiene (alineado al reloj: :00, :05, :10…). Un intervalo con varias
  // lecturas se promedia; mín/máx se conservan para marcar límites.
  const cadencia = sql`make_interval(mins => ${CADENCIA_MIN})`;
  const intervalos = cteIntervalos(sql`
    SELECT fecha_local AS t, valor
    FROM gas_lecturas
    -- El Gas bump es gas patrón soplado al sensor: si entra aquí se
    -- convierte en el pico del día y arrastra el TWA.
    WHERE ${filtro} AND NOT es_prueba
  `);

  const horasFilas = await db.execute<{
    hora: unknown;
    n: number | null;
    intervalos: number | null;
    primera: string | null;
    ultima: string | null;
    minimo: number | null;
    promedio: number | null;
    maximo: number | null;
    cambio: number | null;
    horas_desde_anterior: number | null;
  }>(sqlHoras(intervalos));

  const aplicaExposicion = !GASES_SIN_EXPOSICION.has(gas);
  const inf = umbral.limiteInferior;
  const sup = umbral.limiteSuperior;
  const justificaciones = await db
    .select({ hora: gasJustificaciones.hora, texto: gasJustificaciones.texto })
    .from(gasJustificaciones)
    .where(
      and(
        eq(gasJustificaciones.programaId, programaId),
        eq(gasJustificaciones.equipo, equipo),
        eq(gasJustificaciones.gas, gas),
      ),
    );
  const justificacionPorHora = new Map(
    justificaciones.map((j) => [iso(j.hora), j.texto]),
  );

  const horas: HoraAgregada[] = horasFilas.map((h) => {
    const minimo = num(h.minimo);
    const maximo = num(h.maximo);
    const cambio = num(h.cambio);
    const fueraLimite =
      (inf !== null && minimo !== null && minimo <= inf) ||
      (sup !== null && maximo !== null && maximo >= sup);
    const nIntervalos = h.intervalos ?? 0;
    return {
      hora: iso(h.hora),
      lecturas: h.n ?? 0,
      intervalos: nIntervalos,
      coberturaMin: nIntervalos * CADENCIA_MIN,
      primeraLectura: h.primera ?? null,
      ultimaLectura: h.ultima ?? null,
      minimo,
      promedio: num(h.promedio),
      maximo,
      cambio,
      horasDesdeAnterior: num(h.horas_desde_anterior),
      fueraLimite,
      inflexion: cambio !== null && Math.abs(cambio) >= umbral.umbralCambio,
      justificacion: justificacionPorHora.get(iso(h.hora)) ?? null,
    };
  });

  // Exposición: pico y mínimo de las lecturas crudas; STEL = el máximo de
  // la media móvil de 15 min ponderada por tiempo (`movil`); TWA = día de mayor
  // dosis (lectura × tiempo vigente, de `dur`), repartida después sobre la
  // jornada igual que la curva acumulada: antes era el promedio de los
  // bloques de 5 min, que contaba la ráfaga por lecturas y dividía solo por
  // lo medido, y el rótulo daba 0.0047 donde la curva terminaba en 0.0036.
  // Cada métrica reporta cuántos minutos tuvo dato, y el umbral a partir del
  // cual se da por "confiable" lo deciden `stelConfiable` y `twaConfiable`.
  const [expo] = await db.execute<{
    jornadas: FilaJornadaExposicion[];
    cobertura_medida_min: number | null;
    cadencia_min: number | null;
    lecturas: number;
    negativas: number;
    intervalos: number | null;
    periodo_min: number | null;
    pico_valor: number | null;
    pico_hora: unknown;
    min_valor: number | null;
    min_hora: unknown;
    stel_valor: number | null;
    stel_inicio: unknown;
    stel_cobertura: number | null;
    twa_dosis: number | null;
    twa_fecha: unknown;
    twa_cobertura: number | null;
    twa_jornada: number | null;
  }>(sqlExposicion(intervalos));

  const redondear = (v: number | null, d = 1) =>
    v === null ? 0 : Math.round(v * 10 ** d) / 10 ** d;
  // Cada jornada va de la primera a la última lectura del día local del
  // detector. El rango entero nunca se usa como duración de una jornada.
  // Sin redondear: 05:35:58→18:23:26 son 767.47 min, y pasados por
  // `redondear` (767.5) la pantalla mostraba 12 h 48 min en vez de 12 h 47.
  const jornadas = (expo?.jornadas ?? []).map((d) =>
    mapJornadaExposicion(d, umbral.twa, aplicaExposicion),
  );
  // El escalar se conserva para clientes anteriores, como referencia explícita
  // a la jornada con mayor proporción de su propio límite, no a la suma del rango.
  const referencia =
    [...jornadas]
      .filter((d) => d.twa !== null)
      .sort(
        (a, b) =>
          (b.porcentajeDelLimite ?? b.twa ?? 0) -
          (a.porcentajeDelLimite ?? a.twa ?? 0),
      )[0] ?? [...jornadas].sort((a, b) => b.coberturaMin - a.coberturaMin)[0];
  const twaJornada = referencia?.jornadaMin ?? 0;
  const jornadaHoras = referencia?.jornadaHoras ?? 0;
  const calidad = referencia?.calidad ?? evaluarCalidad(0, 0, null);
  const exposicion: Exposicion = {
    pico:
      num(expo?.pico_valor) === null
        ? null
        : { valor: num(expo.pico_valor)!, hora: iso(expo.pico_hora) },
    minimo:
      num(expo?.min_valor) === null
        ? null
        : { valor: num(expo.min_valor)!, hora: iso(expo.min_hora) },
    stel:
      !calidad.indicadoresDisponibles || num(expo?.stel_valor) === null
        ? null
        : {
            valor: num(expo.stel_valor)!,
            inicio: iso(expo.stel_inicio),
            coberturaMin: redondear(num(expo.stel_cobertura)),
            confiable:
              stelConfiable(num(expo.stel_cobertura)) &&
              calidad.cadenciaAdecuada,
          },
    twa:
      !referencia || referencia.twa === null
        ? null
        : {
            valor: referencia.twa,
            fecha: referencia.fecha,
            coberturaMin: referencia.coberturaMin,
            confiable: referencia.confiable,
          },
    aplicaExposicion,
    lecturas: expo?.lecturas ?? 0,
    negativas: expo?.negativas ?? 0,
    coberturaMin: redondear(num(expo?.cobertura_medida_min)),
    periodoMin: redondear(num(expo?.periodo_min)),
  };

  // El límite de TWA viaja ya ajustado al turno, así que la pantalla compara dos cosas que hablan
  // de la misma jornada; `twaNorma` conserva el valor configurado sin ajustar
  // para mostrarlo y editarlo sin reescribir el límite de la base.
  const jornadaMin = twaJornada;
  const factor = aplicaExposicion ? factorJornada(jornadaHoras) : 1;
  const twaNorma = umbral.twa;
  if (factor !== 1 && umbral.twa !== null)
    umbral.twa = Math.round(umbral.twa * factor * 1000) / 1000;

  // Malla completa entre el primer y el último intervalo con dato (los
  // huecos van como null → corte en la línea). Si el rango es enorme se
  // devuelve vacía y el frontend pide acotar fechas.
  const [tam] = await db.execute<{ total: number | null }>(sql`
    WITH ${intervalos}
    SELECT (EXTRACT(EPOCH FROM (MAX(b) - MIN(b))) / (${CADENCIA_MIN} * 60))::int + 1 AS total FROM bins
  `);
  const totalIntervalos = num(tam?.total) ?? 0;
  type FilaMalla = {
    t: unknown;
    v: number | null;
    vmin: number | null;
    vmax: number | null;
    n: number | null;
    t_vmin: string | null;
    t_vmax: string | null;
  };
  const mallaFilas: FilaMalla[] =
    totalIntervalos > 0 && totalIntervalos <= MAX_INTERVALOS
      ? await db.execute<FilaMalla>(sql`
          WITH ${intervalos},
          malla AS (SELECT generate_series(MIN(b), MAX(b), ${cadencia}) AS b FROM bins)
          SELECT to_char(malla.b, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, bins.v::float8 AS v,
                 bins.vmin::float8 AS vmin, bins.vmax::float8 AS vmax, bins.n,
                 to_char(bins.t_vmin, 'YYYY-MM-DD"T"HH24:MI:SS') AS t_vmin,
                 to_char(bins.t_vmax, 'YYYY-MM-DD"T"HH24:MI:SS') AS t_vmax
          FROM malla LEFT JOIN bins USING (b)
          ORDER BY malla.b
        `)
      : [];

  // Lecturas crudas para el detalle. Si pasan de MAX_PUNTOS se recortan sin
  // perder picos: se parten en tramos de `paso` lecturas seguidas y de cada
  // uno quedan la lectura más alta y la más baja, y lo mismo de la media de
  // 15 min. Una de cada N a secas podía saltarse justo el 19.5 de una ráfaga
  // de 10 s. Las que cruzan un límite quedan todas, porque de ellas salen los
  // puntos rojos, cuántos son y entre qué horas.
  const puntosTotales = exposicion.lecturas;
  // Hasta cuatro lecturas por tramo, así el recorte cabe en MAX_PUNTOS.
  const paso =
    puntosTotales <= MAX_PUNTOS
      ? 1
      : Math.ceil((puntosTotales * 4) / MAX_PUNTOS);
  // Lo mismo que el gráfico pinta de rojo; tocar el límite ya cuenta.
  const { limiteInferior: li, limiteSuperior: ls } = umbral;
  const cruzaMedia =
    aplicaExposicion && umbral.stel !== null
      ? sql`media15 >= ${umbral.stel}`
      : sql`(media15 >= ${ls} OR media15 <= ${li})`;
  // Los tres trazos del gráfico salen de una sola pasada sobre las lecturas
  // crudas, así quedan alineados al mismo instante:
  //   v        lectura instantánea,
  //   media15  media móvil de 15 min (el STEL donde aplica),
  //   acum     cómo va la jornada — dosis acumulada normalizada a la
  //            jornada de cada día en los gases de exposición, o el peor
  //            valor visto hasta ese instante en O₂ y LEL.
  //
  // La dosis pondera cada lectura por el tiempo que estuvo vigente (hasta la
  // siguiente), topado en la cadencia nominal: los 26 min que el equipo pasó
  // apagado son tiempo no medido, no exposición sostenida. Vuelve a cero
  // cada día, igual que `dias` en `sqlExposicion`, y cada día se reparte
  // sobre su propia jornada (`sqlTwaAcumulado`): en un rango de varios días
  // cada curva acaba en su propio TWA, y la del día elegido en el mismo
  // número del rótulo.
  const acumSql = aplicaExposicion
    ? sqlTwaAcumulado()
    : gas === 'LEL'
      ? sql`MAX(v) OVER (ORDER BY t)`
      : sql`MIN(v) OVER (ORDER BY t)`;
  const puntosFilas = await db.execute<{
    t: unknown;
    v: number;
    media15: number | null;
    acum: number | null;
  }>(sql`
    WITH ${intervalos},
    trazos AS (
      SELECT t, v, media15, (${acumSql})::float8 AS acum,
             (${sqlLimiteTwaJornada(twaNorma)})::float8 AS limite_twa,
             ROW_NUMBER() OVER (ORDER BY t) AS rn, COUNT(*) OVER () AS total,
             ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY t) AS primera_dia,
             ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY t DESC) AS ultima_dia,
             ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY v, t) AS minimo_dia,
             ROW_NUMBER() OVER (PARTITION BY t::date ORDER BY v DESC, t) AS maximo_dia
      FROM movil
    ),
    marcadas AS (
      SELECT t, v, media15, acum, rn, total, primera_dia, ultima_dia, minimo_dia, maximo_dia,
             (rn - 1) / ${paso}::bigint AS tramo,
             COALESCE(v >= ${ls} OR v <= ${li} OR ${cruzaMedia}, false) AS cruza,
             -- El instante en que el TWA llega a su límite: de ahí en
             -- adelante todas cruzan y no se guardan una a una.
             COALESCE(acum >= limite_twa AND COALESCE(LAG(acum) OVER (PARTITION BY t::date ORDER BY t) < limite_twa, true), false) AS llega_twa
      FROM trazos
    ),
    extremos AS (
      SELECT *,
             COUNT(*) FILTER (WHERE cruza) OVER () AS cruces,
             ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY v, t) AS r_vmin,
             ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY v DESC, t) AS r_vmax,
             ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY media15 NULLS LAST, t) AS r_mmin,
             ROW_NUMBER() OVER (PARTITION BY tramo ORDER BY media15 DESC NULLS LAST, t) AS r_mmax
      FROM marcadas
    )
    SELECT to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, v, media15, acum FROM extremos
    WHERE rn = 1 OR rn = total OR primera_dia = 1 OR ultima_dia = 1 OR minimo_dia = 1 OR maximo_dia = 1
       OR r_vmin = 1 OR r_vmax = 1 OR r_mmin = 1 OR r_mmax = 1 OR llega_twa
       -- Un sensor pegado fuera de rango semanas enteras no puede llenar el
       -- gráfico: ahí solo quedan los extremos de cada tramo.
       OR (cruza AND cruces <= ${MAX_PUNTOS})
    ORDER BY t
  `);

  // Eventos del export: lo que el detector registró por sí mismo. 'Location'
  // es el latido de rutina (202 de 216 filas del Device Log) y no se marca.
  const eventosFilas = await db.execute<{
    t: unknown;
    evento: string;
    v: number;
    es_prueba: boolean;
  }>(sql`
    SELECT to_char(fecha_local, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, evento, valor::float8 AS v, es_prueba
    FROM gas_lecturas
    WHERE ${filtro} AND evento IS NOT NULL AND evento <> 'Location'
    ORDER BY fecha_local
    LIMIT 500
  `);

  // Tramos de cadencia alta: donde hay detalle real de segundos. Un tramo se
  // cierra en cuanto pasan más de 15 s entre lecturas.
  const rafagasFilas = await db.execute<{
    inicio: unknown;
    fin: unknown;
    n: number;
  }>(sql`
    WITH ${intervalos},
    saltos AS (
      SELECT t, CASE WHEN EXTRACT(EPOCH FROM (t - LAG(t) OVER (ORDER BY t))) <= 15 THEN 0 ELSE 1 END AS corte
      FROM (SELECT DISTINCT t FROM lect) d
    ),
    tramos AS (SELECT t, SUM(corte) OVER (ORDER BY t) AS tramo FROM saltos)
    SELECT to_char(MIN(t), 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
           to_char(MAX(t), 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
           COUNT(*)::int AS n
    FROM tramos GROUP BY tramo HAVING COUNT(*) >= 3
    ORDER BY MIN(t)
    LIMIT 200
  `);

  // Huecos: tramos sin ninguna lectura del gas. Se calculan aquí y no en el
  // cliente porque `puntos` llega muestreado cuando pasa de MAX_PUNTOS y
  // ahí cualquier salto parecería un hueco.
  const huecosFilas = await db.execute<{
    inicio: unknown;
    fin: unknown;
    minutos: number;
    apagado: boolean;
  }>(sql`
    WITH l AS (
      SELECT fecha_local AS t, BOOL_OR(evento ILIKE 'logged off') AS off
      FROM gas_lecturas WHERE ${filtro} AND NOT es_prueba
      GROUP BY 1
    ),
    s AS (
      SELECT LAG(t) OVER w AS inicio, LAG(off) OVER w AS apagado, t AS fin
      FROM l WINDOW w AS (ORDER BY t)
    )
    SELECT to_char(inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
           to_char(fin, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
           (EXTRACT(EPOCH FROM (fin - inicio)) / 60)::float8 AS minutos,
           COALESCE(apagado, false) AS apagado
    FROM s
    WHERE fin - inicio > make_interval(mins => ${HUECO_MIN})
    ORDER BY inicio
    LIMIT 200
  `);

  // Huecos por archivo que otro archivo rellena. Los que se solapan con un
  // hueco real de la serie se descartan: ese ya sale como franja gris.
  const cubiertosFilas = await db.execute<{
    archivo: string;
    inicio: unknown;
    fin: unknown;
    minutos: number;
    cubren: string[];
  }>(sql`
    WITH lf AS (
      SELECT f.importacion_id, l.fecha_local AS t
      FROM gas_lecturas l JOIN gas_lectura_fuentes f ON f.lectura_id = l.id
      WHERE ${filtroL} AND NOT l.es_prueba
      GROUP BY 1, 2
    ),
    s AS (
      SELECT importacion_id, LAG(t) OVER (PARTITION BY importacion_id ORDER BY t) AS inicio, t AS fin
      FROM lf
    ),
    g AS (SELECT * FROM s WHERE fin - inicio > make_interval(mins => ${HUECO_MIN}))
    SELECT i.nombre_archivo AS archivo,
           to_char(g.inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
           to_char(g.fin, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
           (EXTRACT(EPOCH FROM (g.fin - g.inicio)) / 60)::float8 AS minutos,
           c.cubren
    FROM g
    JOIN gas_importaciones i ON i.id = g.importacion_id
    CROSS JOIN LATERAL (
      SELECT ARRAY_AGG(DISTINCT i2.nombre_archivo ORDER BY i2.nombre_archivo) AS cubren
      FROM lf JOIN gas_importaciones i2 ON i2.id = lf.importacion_id
      WHERE lf.importacion_id <> g.importacion_id AND lf.t > g.inicio AND lf.t < g.fin
    ) c
    WHERE c.cubren IS NOT NULL
    ORDER BY i.nombre_archivo, g.inicio
    LIMIT 200
  `);
  const huecos = huecosFilas.map((h) => ({
    inicio: iso(h.inicio),
    fin: iso(h.fin),
    minutos: Number(h.minutos),
    apagado: Boolean(h.apagado),
  }));
  const huecosCubiertos = cubiertosFilas
    .map((h) => ({
      archivo: h.archivo,
      inicio: iso(h.inicio),
      fin: iso(h.fin),
      minutos: Number(h.minutos),
      cubiertoPor: h.cubren,
    }))
    .filter((c) => !huecos.some((h) => h.inicio < c.fin && c.inicio < h.fin));

  // Procedencia: qué archivo trajo qué. Como los exports se solapan, lo que
  // distingue a uno no es su número de lecturas sino cuántas trae en
  // exclusiva y cada cuánto muestrea (la mediana del salto delata al pivot
  // por minuto frente al que conserva las ráfagas de 10 s).
  const fuentesFilas = await db.execute<{
    importacion_id: string;
    nombre_archivo: string;
    origen: OrigenLecturas;
    lecturas: number;
    exclusivas: number;
    desde: unknown;
    hasta: unknown;
    dt_mediana: number | null;
  }>(sql`
    WITH lect AS (
      SELECT l.id, l.fecha_local AS t FROM gas_lecturas l WHERE ${filtroL} AND NOT l.es_prueba
    ),
    presencia AS (
      SELECT f.importacion_id, f.lectura_id, lect.t,
             COUNT(*) OVER (PARTITION BY f.lectura_id) AS archivos
      FROM gas_lectura_fuentes f JOIN lect ON lect.id = f.lectura_id
    ),
    saltos AS (
      SELECT importacion_id,
             EXTRACT(EPOCH FROM (t - LAG(t) OVER (PARTITION BY importacion_id ORDER BY t))) AS dt
      FROM presencia
    ),
    medianas AS (
      SELECT importacion_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY dt)::float8 AS dt_mediana
      FROM saltos WHERE dt IS NOT NULL GROUP BY 1
    ),
    resumen AS (
      SELECT importacion_id,
             COUNT(*)::int AS lecturas,
             COUNT(*) FILTER (WHERE archivos = 1)::int AS exclusivas,
             MIN(t) AS desde, MAX(t) AS hasta
      FROM presencia GROUP BY 1
    )
    SELECT r.importacion_id, i.nombre_archivo, i.origen, r.lecturas, r.exclusivas,
           to_char(r.desde, 'YYYY-MM-DD"T"HH24:MI:SS') AS desde,
           to_char(r.hasta, 'YYYY-MM-DD"T"HH24:MI:SS') AS hasta,
           m.dt_mediana
    FROM resumen r
    JOIN gas_importaciones i ON i.id = r.importacion_id
    LEFT JOIN medianas m USING (importacion_id)
    ORDER BY r.lecturas DESC, i.nombre_archivo
  `);

  // Una curva por archivo, muestreada aparte: al dibujarlas juntas se ve
  // dónde un export aplana lo que otro registró.
  const comparacionFilas = params.comparar
    ? await db.execute<{ importacion_id: string; t: unknown; v: number }>(sql`
        WITH lect AS (
          SELECT l.id, l.fecha_local AS t, l.valor::float8 AS v
          FROM gas_lecturas l WHERE ${filtroL} AND NOT l.es_prueba
        ),
        p AS (
          SELECT f.importacion_id, lect.t, lect.v,
                 ROW_NUMBER() OVER (PARTITION BY f.importacion_id ORDER BY lect.t) AS rn,
                 COUNT(*) OVER (PARTITION BY f.importacion_id) AS total
          FROM gas_lectura_fuentes f JOIN lect ON lect.id = f.lectura_id
        ),
        -- Recorte sin perder picos, como en la serie: de cada tramo de
        -- lecturas seguidas quedan la más alta y la más baja. El cast deja
        -- la división entera; CEIL devuelve numeric.
        q AS (
          SELECT *, (rn - 1) / CEIL(total * 2.0 / ${MAX_PUNTOS_FUENTE})::bigint AS tramo FROM p
        ),
        r AS (
          SELECT *,
                 ROW_NUMBER() OVER (PARTITION BY importacion_id, tramo ORDER BY v, t) AS r_min,
                 ROW_NUMBER() OVER (PARTITION BY importacion_id, tramo ORDER BY v DESC, t) AS r_max
          FROM q
        )
        SELECT importacion_id, to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, v
        FROM r
        WHERE total <= ${MAX_PUNTOS_FUENTE} OR rn = 1 OR rn = total OR r_min = 1 OR r_max = 1
        ORDER BY importacion_id, t
      `)
    : [];
  const curvas = new Map<string, Array<[string, number]>>();
  for (const p of comparacionFilas) {
    const curva = curvas.get(p.importacion_id) ?? [];
    curva.push([iso(p.t), Number(p.v)]);
    curvas.set(p.importacion_id, curva);
  }

  const [origenFila] = await db.execute<{ origen: OrigenLecturas | null }>(sql`
    SELECT MODE() WITHIN GROUP (ORDER BY origen) AS origen FROM gas_lecturas WHERE ${filtro}
  `);

  return {
    equipo,
    origen: origenFila?.origen ?? 'blackline',
    jornadas,
    calidad,
    detector: (await consultarDetectores(db, programaId, equipo))[0] ?? null,
    gas,
    unidad: umbral.unidad,
    umbral,
    cadenciaMin: CADENCIA_MIN,
    puntosPorHora: PUNTOS_POR_HORA,
    horas,
    exposicion,
    intervalos: mallaFilas.map(
      (p): BloqueMalla => ({
        t: iso(p.t),
        v: num(p.v),
        min: num(p.vmin),
        max: num(p.vmax),
        tMin: p.t_vmin ? iso(p.t_vmin) : null,
        tMax: p.t_vmax ? iso(p.t_vmax) : null,
        lecturas: p.n ?? 0,
      }),
    ),
    puntos: puntosFilas.map((p) => [iso(p.t), Number(p.v)]),
    puntosTotales,
    media15:
      !calidad.indicadoresDisponibles && aplicaExposicion
        ? []
        : puntosFilas
            .filter((p) => num(p.media15) !== null)
            .map((p): [string, number] => [iso(p.t), num(p.media15)!]),
    acumulado:
      !calidad.indicadoresDisponibles && aplicaExposicion
        ? []
        : puntosFilas
            .filter((p) => num(p.acum) !== null)
            .map((p): [string, number] => [iso(p.t), num(p.acum)!]),
    tipoAcumulado: aplicaExposicion
      ? 'twa'
      : gas === 'LEL'
        ? 'maximo'
        : 'minimo',
    jornadaMin,
    jornadaHoras,
    horasReparto: Math.max(jornadaHoras, JORNADA_NORMA_H),
    factorJornada: factor,
    twaNorma,
    eventos: eventosFilas.map((e) => ({
      t: iso(e.t),
      evento: e.evento,
      valor: Number(e.v),
      esPrueba: Boolean(e.es_prueba),
    })),
    rafagas: rafagasFilas.map((r) => ({
      inicio: iso(r.inicio),
      fin: iso(r.fin),
      lecturas: Number(r.n),
    })),
    huecos,
    huecosCubiertos,
    fuentes: fuentesFilas.map((f) => ({
      importacionId: f.importacion_id,
      nombreArchivo: f.nombre_archivo,
      origen: f.origen,
      lecturas: Number(f.lecturas),
      exclusivas: Number(f.exclusivas),
      desde: f.desde ? iso(f.desde) : null,
      hasta: f.hasta ? iso(f.hasta) : null,
      intervaloMedianoSeg: num(f.dt_mediana),
    })),
    comparacion: params.comparar
      ? fuentesFilas.map((f) => ({
          importacionId: f.importacion_id,
          puntos: curvas.get(f.importacion_id) ?? [],
        }))
      : null,
  };
}
