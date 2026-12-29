import { BadRequestException } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';

export interface ParamsFlota {
  desde: string;
  hasta: string;
  soloExcepciones?: boolean;
}
import type { DetectorFlota, MotivoFlota } from './analisis-datos.contrato';
export type {
  DetectorFlota,
  FlotaGases,
  MotivoFlota,
} from './analisis-datos.contrato';

/** Días inclusivos del reloj del detector, igual que los filtros de su serie. */
export function rangoFlota(
  desde: string,
  hasta: string,
  vista = 'La vista de flota',
) {
  const fecha = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') &&
    !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
    new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
  if (!fecha(desde) || !fecha(hasta))
    throw new BadRequestException(
      'Selecciona fechas válidas de inicio y fin (YYYY-MM-DD).',
    );
  const inicio = Date.parse(desde + 'T00:00:00Z');
  const fin = Date.parse(hasta + 'T00:00:00Z') + 86_400_000;
  if (fin <= inicio)
    throw new BadRequestException(
      'La fecha de fin debe ser igual o posterior al inicio.',
    );
  if (fin - inicio > 31 * 86_400_000)
    throw new BadRequestException(`${vista} admite hasta 31 días.`);
  return {
    inicio: desde + 'T00:00:00',
    fin: new Date(fin).toISOString().slice(0, 19),
  };
}

export function motivosFlota(d: Omit<DetectorFlota, 'motivos'>): MotivoFlota[] {
  const motivos: MotivoFlota[] = [];
  if (d.alarmas > 0) motivos.push('alarmas');
  if (d.horasFueraLimite > 0) motivos.push('fuera_limite');
  if (d.jornadasSinRegistrar > 0) motivos.push('sin_registro');
  if (d.estadoCalibracion === 'vencida') motivos.push('calibracion_vencida');
  if (d.estadoCalibracion === 'sin_certificado')
    motivos.push('sin_certificado');
  return motivos;
}

/** Una consulta para toda la flota; no trae lecturas ni series al navegador. */
export function sqlFlota(
  programaId: string,
  inicio: string,
  fin: string,
  hasta: string,
  alarmas: SQL,
): SQL {
  return sql`
    WITH dias AS (
      SELECT l.equipo, l.fecha_local::date AS fecha, array_agg(DISTINCT l.gas ORDER BY l.gas) AS gases
      FROM gas_lecturas l
      WHERE l.programa_id = ${programaId} AND NOT l.es_prueba
        AND l.fecha_local >= ${inicio}::timestamp AND l.fecha_local < ${fin}::timestamp
      GROUP BY l.equipo, l.fecha_local::date
    ), activos AS (
      SELECT d.equipo, COUNT(*) FILTER (WHERE r.equipo IS NULL)::int AS sin_registro
      FROM dias d LEFT JOIN gas_registro_seguridad r
        ON r.programa_id = ${programaId} AND r.equipo = d.equipo AND r.fecha = d.fecha
      GROUP BY d.equipo
    ), catalogo AS (
      SELECT btrim(serie) AS serie, 1 AS prioridad FROM gas_detectores WHERE programa_id = ${programaId}
      UNION ALL
      SELECT btrim(numero_serie), 2 FROM equipos WHERE programa_id = ${programaId}
    ), dispositivos AS (
      SELECT equipo, sin_registro, true AS activo FROM activos
      UNION ALL
      (SELECT DISTINCT ON (lower(c.serie)) c.serie, 0, false
      FROM catalogo c
      WHERE c.serie <> '' AND NOT EXISTS (
        SELECT 1 FROM activos a WHERE lower(btrim(a.equipo)) = lower(c.serie)
      )
      ORDER BY lower(c.serie), c.prioridad, c.serie COLLATE "C")
    ), episodios AS (${alarmas}), recortados AS (
      SELECT equipo, gas, GREATEST(inicio::timestamp, ${inicio}::timestamp) AS inicio,
        LEAST(fin::timestamp, ${fin}::timestamp) AS fin
      FROM episodios
      WHERE inicio::timestamp < ${fin}::timestamp
        AND (fin::timestamp > ${inicio}::timestamp OR inicio::timestamp >= ${inicio}::timestamp)
    ), previos AS (
      SELECT *, MAX(fin) OVER (PARTITION BY equipo ORDER BY inicio, fin ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS previo
      FROM recortados
    ), grupos AS (
      SELECT *, SUM(CASE WHEN previo >= inicio THEN 0 ELSE 1 END)
        OVER (PARTITION BY equipo ORDER BY inicio, fin ROWS UNBOUNDED PRECEDING) AS grupo FROM previos
    ), unidos AS (
      SELECT equipo, grupo, MIN(inicio) AS inicio, MAX(fin) AS fin FROM grupos GROUP BY equipo, grupo
    ), tiempos AS (
      SELECT equipo, SUM(EXTRACT(EPOCH FROM (fin - inicio)))::float8 / 3600 AS horas FROM unidos GROUP BY equipo
    )
    SELECT * FROM (
    SELECT d.activo, d.equipo,
      ARRAY(SELECT DISTINCT unnest(x.gases) FROM dias x WHERE x.equipo = d.equipo ORDER BY 1) AS gases,
      (SELECT gas FROM recortados a WHERE a.equipo = d.equipo GROUP BY gas ORDER BY COUNT(*) DESC, gas LIMIT 1) AS gas_alarma,
      (SELECT COUNT(*)::int FROM recortados a WHERE a.equipo = d.equipo) AS alarmas,
      COALESCE(t.horas, 0)::float8 AS horas, d.sin_registro,
      CASE WHEN gd.id IS NOT NULL THEN CASE
        WHEN gd.fecha_vencimiento IS NULL THEN 'sin_certificado'
        WHEN gd.fecha_vencimiento < ${hasta}::date THEN 'vencida'
        WHEN gd.fecha_vencimiento <= ${hasta}::date + 30 THEN 'por_vencer'
        ELSE 'vigente' END
        WHEN e.id IS NULL THEN 'sin_certificado'
        WHEN e.fecha_proxima_calibracion IS NULL THEN e.estado_calibracion::text
        WHEN e.fecha_proxima_calibracion < ${hasta}::date THEN 'vencida'
        WHEN e.fecha_proxima_calibracion <= ${hasta}::date + 30 THEN 'por_vencer'
        ELSE 'vigente' END AS calibracion,
      to_char(CASE WHEN gd.id IS NOT NULL THEN gd.fecha_vencimiento ELSE e.fecha_proxima_calibracion END, 'YYYY-MM-DD') AS proxima
    FROM dispositivos d LEFT JOIN tiempos t ON t.equipo = d.equipo
    LEFT JOIN LATERAL (
      SELECT e.id, e.estado_calibracion, e.fecha_proxima_calibracion
      FROM equipos e
      WHERE e.programa_id = ${programaId}
        AND lower(btrim(e.numero_serie)) = lower(btrim(d.equipo))
      ORDER BY (e.numero_serie = d.equipo) DESC, e.numero_serie COLLATE "C", e.id
      LIMIT 1
    ) e ON TRUE
    LEFT JOIN gas_detectores gd ON gd.programa_id = ${programaId} AND lower(btrim(gd.serie)) = lower(btrim(d.equipo))
    ) flota WHERE activo OR calibracion IN ('vencida', 'sin_certificado')
    ORDER BY equipo
  `;
}
