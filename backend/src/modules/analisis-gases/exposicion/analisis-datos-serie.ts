import { BadRequestException } from '@nestjs/common';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../../db/schema';
import { gasJustificaciones, gasUmbrales } from '../../../db/schema/monitoreo';
import { consultarDetectores } from '../detectores';
import { STEL_COBERTURA_MIN, TWA_COBERTURA_MIN } from '../calidad-medicion';
import { horasJornada } from './analisis-datos-jornada-twa';
import { fueraDeLimites } from '../umbrales/analisis-datos-cruce';
import { CADENCIA_MIN, iso, num, rangoFechas } from '../analisis-datos-valores';
import type {
  BloqueMalla,
  HoraAgregada,
  OrigenLecturas,
  ParamsSerie,
  Serie,
  Umbral,
} from '../analisis-datos.contrato';
import { mapUmbral, SIN_REFERENCIA } from '../umbrales/analisis-datos-umbrales';
import {
  aplicarEscenario,
  cambiosEscenario,
  normalizarEscenario,
  validarEscenario,
} from './analisis-datos-simulacion';
import { origenGuardado } from '../importacion/parsers/analisis-datos-parsers';
import {
  ExposicionGasesService,
  GASES_SIN_EXPOSICION,
  MAX_PUNTOS,
  STEL_MIN,
} from './exposicion.service';

export { GASES_SIN_EXPOSICION, MAX_PUNTOS, STEL_MIN };

// ── Constantes ────────────────────────────────────────────────────────────────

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

// ── Serie (agregación horaria + exposición) ────────────────────────────────

/**
 * La serie de un equipo y gas: lee de la base lo que hace falta y deja el
 * cálculo de exposición a `ExposicionGasesService` (HT-09), que no la toca.
 * Lo que queda en SQL es presentación sobre la malla y la procedencia: horas,
 * bloques de 5 min, eventos, ráfagas, huecos y fuentes.
 */
export async function consultarSerie(
  db: PostgresJsDatabase<typeof schema>,
  programaId: string,
  params: ParamsSerie,
  calculo: ExposicionGasesService = new ExposicionGasesService(),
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
  const vigente: Umbral = umbralFila
    ? mapUmbral(umbralFila)
    : {
        gas,
        unidad: '',
        ...SIN_REFERENCIA,
        toleranciaDeriva: 0,
        equipo: null,
        norma: null,
      };
  const aplicaExposicion = !GASES_SIN_EXPOSICION.has(gas);

  // HU-18 (SIG-812): el escenario se aplica a una copia del umbral, en
  // memoria. Todo lo que sigue —horas fuera de límite, STEL, TWA, curvas y
  // puntos que cruzan— se calcula con esa copia por el mismo camino que lo
  // vigente. Esta función solo lee: `gas_umbrales` y las lecturas no cambian.
  const escenario = params.escenario
    ? normalizarEscenario(params.escenario)
    : null;
  if (escenario) {
    const error = validarEscenario(escenario, vigente, aplicaExposicion);
    if (error) throw new BadRequestException(error);
  }
  const umbral: Umbral = escenario
    ? aplicarEscenario(vigente, escenario)
    : vigente;
  const horasSimuladas = escenario?.jornadaHoras ?? null;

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
    const fueraLimite = fueraDeLimites(minimo, maximo, umbral);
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

  // Exposición: la calcula `ExposicionGasesService` sobre las lecturas crudas
  // —las mismas de `cteIntervalos`: sin el Gas bump, que es gas patrón
  // soplado al sensor—. Pico, mínimo, STEL, TWA de cada jornada, coberturas,
  // el ajuste del límite al turno y las curvas del gráfico salen de ahí.
  const lecturas = await db.execute<{ t: string; s: number; v: number }>(sql`
    SELECT to_char(fecha_local, 'YYYY-MM-DD"T"HH24:MI:SS') AS t,
           EXTRACT(EPOCH FROM fecha_local)::float8 AS s,
           valor::float8 AS v
    FROM gas_lecturas
    WHERE ${filtro} AND NOT es_prueba
    ORDER BY fecha_local
  `);
  const calculado = calculo.calcular(
    lecturas.map((l) => ({ t: l.t, s: Number(l.s), v: Number(l.v) })),
    { gas, umbral, horasSimuladas },
  );
  const { exposicion, jornadas, calidad } = calculado;
  const twaNorma = calculado.twaNorma;
  const puntosTotales = exposicion.lecturas;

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
    origen: origenGuardado(origenFila?.origen),
    jornadas,
    calidad,
    detector: (await consultarDetectores(db, programaId, equipo))[0] ?? null,
    gas,
    unidad: umbral.unidad,
    umbral: calculado.umbral,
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
    puntos: calculado.puntos,
    puntosTotales,
    media15: calculado.media15,
    acumulado: calculado.acumulado,
    tipoAcumulado: calculado.tipoAcumulado,
    jornadaMin: calculado.jornadaMin,
    jornadaHoras: calculado.jornadaHoras,
    horasReparto: calculado.horasReparto,
    factorJornada: calculado.factorJornada,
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
    simulacion: escenario
      ? {
          escenario,
          // `jornadaMin` es siempre lo medido: de ahí sale la jornada vigente.
          cambios: cambiosEscenario(
            vigente,
            escenario,
            jornadas.length ? horasJornada(calculado.jornadaMin) : null,
          ),
        }
      : null,
  };
}
