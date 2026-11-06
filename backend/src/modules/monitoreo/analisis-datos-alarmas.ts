import { sql, type SQL } from 'drizzle-orm';

/**
 * Minutos sin ninguna lectura que separan dos alarmas del mismo gas y nivel.
 * Si en ese hueco no se grabó nada no se sabe si el gas volvió, así que hasta
 * este tope se da por la misma alarma y por encima por dos hechos distintos.
 * Una lectura ya dentro del límite corta siempre, esté a la distancia que esté
 * (HU-02; reemplaza la fusión de RQ-09). Lo usan igual la pantalla y el
 * reporte en PDF: si no
 * coincidieran, el informe contaría otras alarmas que la pantalla.
 */
export const CORTE_ALARMA_MIN = 10;

/**
 * Segundos que puede haber entre la última lectura fuera y la primera que ya
 * volvió para dar el fin de la alarma por medido. Mientras alarma el detector
 * graba cada 10 s y anota "High threshold ended" en el instante en que el gas
 * vuelve: el 2026-08-24, a las 06:39:28, 4 s después de la última lectura en
 * 19.5 %vol. Un salto mayor es que no estaba grabando seguido y el fin cae en
 * algún punto de ese hueco.
 */
export const MAX_SALTO_CIERRE_SEG = 60;

/**
 * Cómo se sabe cuándo terminó una alarma:
 * - `medido`: hay una lectura ya dentro del límite a `MAX_SALTO_CIERRE_SEG` o
 *   menos de la última fuera; el fin es esa lectura.
 * - `aproximado`: la siguiente lectura ya está dentro pero llegó más tarde
 *   (hasta `CORTE_ALARMA_MIN`); el fin es esa lectura y la duración es un
 *   máximo, no una medida.
 * - `sin-lectura`: después de la última lectura fuera no hay ninguna dentro en
 *   `CORTE_ALARMA_MIN` (se apagó el detector, se acabó el archivo o el gas
 *   siguió subiendo al nivel de evacuación); el fin es la última lectura fuera
 *   y la duración es un mínimo.
 */
export type CierreAlarma = 'medido' | 'aproximado' | 'sin-lectura';

/** Una fila de `sqlAlarmas`. Horas en `YYYY-MM-DDTHH:mm:ss`. */
export type FilaAlarma = {
  fecha: string;
  gas: string;
  unidad: string;
  nivel: 'alta' | 'baja';
  sentido: 'sobre' | 'bajo';
  umbral: number;
  inicio: string;
  fin: string;
  cierre: CierreAlarma;
  duracion_seg: number;
  lecturas: number;
  pico: number;
  pico_en: string;
  eventos: string[] | null;
};

/**
 * Las alarmas de las lecturas que cumplen `filtro` (alias `l`, un solo
 * equipo). La pantalla y el PDF salen de aquí: dos copias de esta consulta ya
 * contaron alarmas distintas una vez, y el informe no puede decir otra cosa
 * que la pantalla.
 *
 * - Empieza en la primera lectura que toca o cruza un nivel de SSOst0026
 *   §6.1.5.A. Tocar el límite ya es cruzarlo (>= / <=): el detector alarma en
 *   ese mismo valor, y con > / < estrictos el O₂ en 19.5 %vol contra un límite
 *   de 19.5 no salía.
 * - Termina cuando el gas vuelve, no en la última lectura fuera (ver
 *   `CierreAlarma`). Cortarla en la última lectura fuera dejaba la del
 *   2026-08-24 en 10 s (06:39:14 → 06:39:24), cuando el propio detector anotó
 *   el fin a las 06:39:28: son 14 s.
 * - Es un tramo continuo: si entre dos cruces del mismo gas y nivel hay una
 *   lectura ya dentro del límite, son dos alarmas (HU-02). Sin ninguna lectura
 *   entre ellos, también lo son si el hueco pasa de `CORTE_ALARMA_MIN`.
 * - Cuenta en el día en que empezó, aunque termine pasada la medianoche.
 */
export function sqlAlarmas(filtro: SQL): SQL {
  return sql`
    WITH cruces AS (
      SELECT l.programa_id, l.equipo, l.gas, l.unidad, l.fecha_local AS t, l.valor::float8 AS v, l.eventos,
             CASE WHEN u.evacuacion IS NOT NULL AND l.valor >= u.evacuacion THEN 'alta' ELSE 'baja' END AS nivel,
             CASE WHEN u.limite_inferior IS NOT NULL AND l.valor <= u.limite_inferior THEN 'bajo' ELSE 'sobre' END AS sentido,
             CASE
               WHEN u.evacuacion IS NOT NULL AND l.valor >= u.evacuacion THEN u.evacuacion
               WHEN u.limite_inferior IS NOT NULL AND l.valor <= u.limite_inferior THEN u.limite_inferior
               ELSE u.limite_superior
             END::float8 AS umbral
      FROM gas_lecturas l
      JOIN gas_umbrales u ON u.programa_id = l.programa_id AND u.gas = l.gas
      WHERE ${filtro}
        AND (
          (u.evacuacion IS NOT NULL AND l.valor >= u.evacuacion)
          OR (u.limite_superior IS NOT NULL AND l.valor >= u.limite_superior)
          OR (u.limite_inferior IS NOT NULL AND l.valor <= u.limite_inferior)
        )
    ),
    -- Islas y huecos: empieza una alarma nueva cuando entre este cruce y el
    -- anterior del mismo gas y nivel hay una lectura ya dentro del límite
    -- (sea del archivo que sea), o cuando el detector calló más de
    -- CORTE_ALARMA_MIN. Dos lecturas en el mismo instante no cortan: si una
    -- sigue fuera, ese instante ya es un cruce y queda en los extremos.
    previos AS (
      SELECT c.*, LAG(t) OVER (PARTITION BY equipo, gas, nivel, sentido ORDER BY t) AS t_previo
      FROM cruces c
    ),
    marcada AS (
      SELECT p.*,
             CASE
               WHEN p.t - p.t_previo <= make_interval(mins => ${CORTE_ALARMA_MIN})
                    AND NOT EXISTS (
                      SELECT 1 FROM gas_lecturas l3
                      WHERE l3.programa_id = p.programa_id AND l3.equipo = p.equipo AND l3.gas = p.gas
                        AND NOT l3.es_prueba AND l3.fecha_local > p.t_previo AND l3.fecha_local < p.t
                        AND CASE WHEN p.sentido = 'bajo' THEN l3.valor::float8 > p.umbral ELSE l3.valor::float8 < p.umbral END
                    ) THEN 0
               ELSE 1
             END AS corte
      FROM previos p
    ),
    islas AS (
      SELECT m.*, SUM(corte) OVER (PARTITION BY equipo, gas, nivel, sentido ORDER BY t) AS ep FROM marcada m
    ),
    tramos AS (
      SELECT programa_id, equipo, gas, nivel, sentido, ep,
             MIN(unidad) AS unidad, MIN(umbral) AS umbral,
             MIN(t) AS inicio, MAX(t) AS ultima, COUNT(*)::int AS lecturas,
             -- El O₂ se sale por deficiencia: ahí el peor valor es el mínimo.
             (CASE WHEN sentido = 'bajo' THEN MIN(v) ELSE MAX(v) END) AS pico,
             (ARRAY_AGG(t ORDER BY (CASE WHEN sentido = 'bajo' THEN v ELSE -v END), t))[1] AS pico_en
      FROM islas
      GROUP BY programa_id, equipo, gas, nivel, sentido, ep
    ),
    -- La lectura que sigue a la última fuera, sea del archivo que sea y aunque
    -- caiga fuera del rango pedido. Si en ese instante hay dos lecturas y una
    -- sigue fuera, manda esa: el gas todavía no volvió.
    cerrados AS (
      SELECT tr.*, sig.t AS vuelta, sig.eventos AS eventos_vuelta,
             CASE
               WHEN sig.dentro AND sig.t - tr.ultima <= make_interval(secs => ${MAX_SALTO_CIERRE_SEG}) THEN 'medido'
               WHEN sig.dentro AND sig.t - tr.ultima <= make_interval(mins => ${CORTE_ALARMA_MIN}) THEN 'aproximado'
               ELSE 'sin-lectura'
             END AS cierre
      FROM tramos tr
      LEFT JOIN LATERAL (
        SELECT l2.fecha_local AS t, l2.eventos,
               CASE WHEN tr.sentido = 'bajo' THEN l2.valor::float8 > tr.umbral ELSE l2.valor::float8 < tr.umbral END AS dentro
        FROM gas_lecturas l2
        WHERE l2.programa_id = tr.programa_id AND l2.equipo = tr.equipo AND l2.gas = tr.gas
          AND NOT l2.es_prueba AND l2.fecha_local > tr.ultima
        ORDER BY l2.fecha_local, 3
        LIMIT 1
      ) sig ON true
    )
    SELECT c.equipo, to_char(c.inicio::date, 'YYYY-MM-DD') AS fecha, c.gas, c.unidad, c.nivel, c.sentido, c.umbral,
           to_char(c.inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
           to_char(f.fin, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
           c.cierre,
           EXTRACT(EPOCH FROM (f.fin - c.inicio))::int AS duracion_seg,
           c.lecturas, c.pico,
           to_char(c.pico_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS pico_en,
           -- Lo que anotó el propio detector de principio a fin, en el orden en
           -- que lo anotó: el "…threshold ended" viene en la lectura de vuelta.
           -- "Location" es el latido del GPS y "All sensor threshold events
           -- ended" repite el fin: se guardan, pero aquí solo harían ruido.
           ARRAY(
             SELECT x.e FROM (
               SELECT e, i.t FROM islas i CROSS JOIN LATERAL unnest(i.eventos) AS e
               WHERE i.equipo = c.equipo AND i.gas = c.gas AND i.nivel = c.nivel AND i.sentido = c.sentido AND i.ep = c.ep
               UNION ALL
               SELECT e, c.vuelta FROM unnest(CASE WHEN c.cierre = 'sin-lectura' THEN '{}'::text[] ELSE c.eventos_vuelta END) AS e
             ) x
             WHERE lower(x.e) NOT IN ('location', 'all sensor threshold events ended')
             GROUP BY x.e
             ORDER BY MIN(x.t), x.e
           ) AS eventos
    FROM cerrados c
    CROSS JOIN LATERAL (SELECT CASE WHEN c.cierre = 'sin-lectura' THEN c.ultima ELSE c.vuelta END AS fin) f
    ORDER BY c.inicio
  `;
}

/** Busca el comienzo real con el mismo cálculo que usa la consulta de alarmas. */
export function sqlExisteAlarma(clave: {
  programaId: SQL;
  equipo: SQL;
  gas: SQL;
  nivel: SQL;
  sentido: SQL;
  inicio: SQL;
}): SQL {
  // Basta el intervalo en que un cruce previo podría continuar el episodio.
  // El segundo completo coincide con la precisión de la clave publicada.
  const filtro = sql`
    l.programa_id = ${clave.programaId} AND l.equipo = ${clave.equipo}
    AND l.gas = ${clave.gas} AND NOT l.es_prueba
    AND l.fecha_local >= ${clave.inicio} - make_interval(mins => ${CORTE_ALARMA_MIN})
    AND l.fecha_local < ${clave.inicio} + interval '1 second'
  `;
  return sql`EXISTS (
    SELECT 1 FROM (${sqlAlarmas(filtro)}) a
    WHERE a.gas = ${clave.gas} AND a.nivel = ${clave.nivel}
      AND a.sentido = ${clave.sentido} AND a.inicio::timestamp = ${clave.inicio}
  )`;
}
