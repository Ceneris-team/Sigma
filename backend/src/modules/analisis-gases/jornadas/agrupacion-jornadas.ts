import { BadRequestException } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';

export interface ConsultaAgrupacionJornadas {
  desde: string;
  hasta: string;
  agrupacion?: 'dia' | 'turno';
  inicioTurno?: string;
  horasTurno?: number;
  equipo?: string;
  gas?: string;
}
export type GrupoJornada = {
  equipo: string;
  inicio: string;
  fin: string;
  primeraLectura: string;
  ultimaLectura: string;
  lecturas: number;
  gases: string[];
};

/** El rango selecciona fechas de INICIO de jornada; el extremo final es exclusivo. */
export function validarAgrupacion(p: ConsultaAgrupacionJornadas) {
  const fecha = (v: unknown) =>
    typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !v.startsWith('0000-') &&
    Number.isFinite(Date.parse(v + 'T00:00:00Z')) &&
    new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
  if (!fecha(p.desde) || !fecha(p.hasta))
    throw new BadRequestException('Selecciona fechas válidas de inicio y fin.');
  const dias =
    (Date.parse(p.hasta + 'T00:00:00Z') - Date.parse(p.desde + 'T00:00:00Z')) /
      86400000 +
    1;
  if (dias < 1 || dias > 93)
    throw new BadRequestException(
      'La agrupación admite de 1 a 93 días de inicio de jornada.',
    );
  if (p.agrupacion !== undefined && !['dia', 'turno'].includes(p.agrupacion))
    throw new BadRequestException('Agrupa por día o por turno.');
  if (
    p.agrupacion === 'turno' &&
    (typeof p.inicioTurno !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.inicioTurno) ||
      ![8, 12].includes(p.horasTurno ?? 0))
  ) {
    throw new BadRequestException(
      'Indica la hora de inicio (HH:mm) y turnos de 8 o 12 horas.',
    );
  }
  for (const v of [p.equipo, p.gas])
    if (v !== undefined && (typeof v !== 'string' || v.length > 60))
      throw new BadRequestException(
        'El equipo y gas deben ser textos de hasta 60 caracteres.',
      );
  return { ...p, agrupacion: p.agrupacion ?? 'dia' };
}

/** SQL compartido con las pruebas: sin convertir el reloj local del detector a otra zona. */
export function sqlAgrupacionJornadas(
  programaId: string,
  entrada: ConsultaAgrupacionJornadas,
  fuente?: SQL,
): SQL {
  const p = validarAgrupacion(entrada);
  const inicio =
    p.agrupacion === 'dia'
      ? sql`date_trunc('day', l.fecha_local)`
      : sql`date_bin(make_interval(hours => ${p.horasTurno}::int), l.fecha_local, date '2000-01-01' + ${p.inicioTurno}::time)`;
  const duracion =
    p.agrupacion === 'dia'
      ? sql`interval '1 day'`
      : sql`make_interval(hours => ${p.horasTurno}::int)`;
  return sql`
    WITH agrupadas AS (
      SELECT l.equipo, l.gas, l.fecha_local, ${inicio} AS inicio
      FROM ${fuente ? sql`(${fuente})` : sql`gas_lecturas`} l
      WHERE l.programa_id = ${programaId}::uuid AND NOT l.es_prueba
        AND l.fecha_local >= ${p.desde}::date
        AND l.fecha_local < ${p.hasta}::date + interval '2 days'
        ${p.equipo ? sql`AND l.equipo = ${p.equipo}` : sql``}
        ${p.gas ? sql`AND l.gas = ${p.gas}` : sql``}
    )
    SELECT equipo, to_char(inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
      to_char(inicio + ${duracion}, 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
      to_char(min(fecha_local), 'YYYY-MM-DD"T"HH24:MI:SS') AS "primeraLectura",
      to_char(max(fecha_local), 'YYYY-MM-DD"T"HH24:MI:SS') AS "ultimaLectura",
      count(*)::int AS lecturas, array_agg(DISTINCT gas ORDER BY gas) AS gases
    FROM agrupadas
    WHERE inicio >= ${p.desde}::date AND inicio < ${p.hasta}::date + interval '1 day'
    GROUP BY equipo, inicio ORDER BY inicio, equipo
  `;
}
