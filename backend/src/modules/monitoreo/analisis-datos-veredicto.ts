import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import type {
  EstadoJornada,
  JornadasVeredicto,
  NivelAlarma,
  VeredictoJornada,
} from './analisis-datos.contrato';
import { CORTE_ALARMA_MIN, sqlAlarmas } from './analisis-datos-alarmas';
import { CADENCIA_MIN, num } from './analisis-datos-valores';
import { evaluarCalidad } from './calidad-medicion';
import { rangoFlota } from './flota-gases';

export type {
  EstadoJornada,
  JornadasVeredicto,
  VeredictoJornada,
} from './analisis-datos.contrato';

/** Días que cubre la lista cuando no se pide un rango: el mismo tope que la flota. */
export const DIAS_POR_DEFECTO = 31;

export interface ParamsJornadas {
  /** `YYYY-MM-DD`; sin él, `DIAS_POR_DEFECTO` días antes de `hasta`. */
  desde?: string;
  /** `YYYY-MM-DD`; sin él, el último día con lecturas. */
  hasta?: string;
}

/** Un gas de una jornada, tal como sale de `sqlGasesJornada`. */
export type FilaGasJornada = {
  equipo: string;
  fecha: string;
  gas: string;
  lecturas: number;
  primera: string;
  ultima: string;
  usuario: string | null;
  periodo_min: number;
  cobertura_min: number;
  cadencia_min: number | null;
};

/** Lo que de una alarma pesa en el veredicto. */
export type AlarmaJornada = {
  equipo: string;
  fecha: string;
  nivel: NivelAlarma;
};

export type RegistroJornada = {
  equipo: string;
  fecha: string;
  monitorista: string | null;
};

/**
 * El estado de la jornada, de peor a mejor (ver `EstadoJornada`). Una alarma
 * pesa más que una medición corta: si el detector llegó a alarmar, eso ya es
 * un hecho aunque no haya medido la hora entera.
 */
export function estadoJornada(
  alarmas: Pick<AlarmaJornada, 'nivel'>[],
  gasesIncompletos: string[],
): EstadoJornada {
  if (alarmas.some((a) => a.nivel === 'alta')) return 'no_conforme';
  if (alarmas.length > 0) return 'con_alarmas';
  if (gasesIncompletos.length > 0) return 'incompleta';
  return 'conforme';
}

const clave = (equipo: string, fecha: string) => `${equipo}|${fecha}`;

/** Lo más frecuente de una lista, o `null` si está vacía. */
function masFrecuente(valores: string[]): string | null {
  const cuenta = new Map<string, number>();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  return (
    [...cuenta.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0]?.[0] ?? null
  );
}

/**
 * Junta por jornada (equipo + día) los gases, las alarmas y el registro. Es
 * puro para poder probar el veredicto sin base de datos.
 */
export function armarJornadas(
  gases: FilaGasJornada[],
  alarmas: AlarmaJornada[],
  registros: RegistroJornada[],
): VeredictoJornada[] {
  const porJornada = new Map<string, FilaGasJornada[]>();
  for (const g of gases) {
    const k = clave(g.equipo, g.fecha);
    porJornada.set(k, [...(porJornada.get(k) ?? []), g]);
  }
  const alarmasPor = new Map<string, AlarmaJornada[]>();
  for (const a of alarmas) {
    const k = clave(a.equipo, a.fecha);
    alarmasPor.set(k, [...(alarmasPor.get(k) ?? []), a]);
  }
  const monitorista = new Map(
    registros.map((r) => [clave(r.equipo, r.fecha), r.monitorista?.trim()]),
  );

  const jornadas = [...porJornada.values()].map((filas): VeredictoJornada => {
    const { equipo, fecha } = filas[0];
    const k = clave(equipo, fecha);
    const delDia = alarmasPor.get(k) ?? [];
    const gasesIncompletos = filas
      .filter(
        (f) =>
          !evaluarCalidad(
            Number(f.periodo_min),
            Number(f.cobertura_min),
            num(f.cadencia_min),
          ).indicadoresDisponibles,
      )
      .map((f) => f.gas)
      .sort();
    return {
      equipo,
      fecha,
      trabajador:
        monitorista.get(k) ||
        masFrecuente(
          filas.map((f) => f.usuario?.trim() ?? '').filter((u) => u !== ''),
        ),
      estado: estadoJornada(delDia, gasesIncompletos),
      gases: filas.map((f) => f.gas).sort(),
      lecturas: filas.reduce((s, f) => s + Number(f.lecturas), 0),
      primeraLectura: filas.map((f) => f.primera).sort()[0],
      ultimaLectura: filas
        .map((f) => f.ultima)
        .sort()
        .at(-1)!,
      alarmas: delDia.length,
      alarmasEvacuacion: delDia.filter((a) => a.nivel === 'alta').length,
      gasesIncompletos,
    };
  });
  return jornadas.sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) || a.equipo.localeCompare(b.equipo),
  );
}

/**
 * Días del rango a consultar. Sin fechas se toma el último mes con lecturas,
 * no el mes de hoy: los exports se suben días después de la jornada y una
 * lista vacía al entrar no le dice nada a nadie.
 */
async function resolverRango(
  db: PostgresJsDatabase<typeof schema>,
  programaId: string,
  params: ParamsJornadas,
): Promise<{ desde: string; hasta: string } | null> {
  let hasta = params.hasta?.trim() || '';
  if (!hasta) {
    const [fila] = await db.execute<{ ultimo: string | null }>(sql`
      SELECT to_char(MAX(fecha_local)::date, 'YYYY-MM-DD') AS ultimo
      FROM gas_lecturas WHERE programa_id = ${programaId} AND NOT es_prueba
    `);
    if (!fila?.ultimo) return null;
    hasta = fila.ultimo;
  }
  let desde = params.desde?.trim() || '';
  if (!desde) {
    const ms = Date.parse(`${hasta}T00:00:00Z`);
    desde = Number.isNaN(ms)
      ? hasta
      : new Date(ms - (DIAS_POR_DEFECTO - 1) * 86_400_000)
          .toISOString()
          .slice(0, 10);
  }
  return { desde, hasta };
}

/**
 * HU-08: una fila por jornada del espacio con su estado de conformidad. No
 * trae lecturas: cada gas del día llega ya resumido y las alarmas salen de
 * `sqlAlarmas`, la misma consulta de la pantalla y del PDF.
 */
export async function consultarJornadas(
  db: PostgresJsDatabase<typeof schema>,
  programaId: string,
  params: ParamsJornadas,
): Promise<JornadasVeredicto> {
  const rango = await resolverRango(db, programaId, params);
  if (!rango) return { desde: null, hasta: null, jornadas: [] };
  const { inicio, fin } = rangoFlota(
    rango.desde,
    rango.hasta,
    'La lista de jornadas',
  );

  const [gases, alarmas, registros] = await Promise.all([
    db.execute<FilaGasJornada>(sql`
      WITH l AS (
        SELECT l.equipo, l.fecha_local::date AS dia, l.gas, l.fecha_local AS t, l.usuario
        FROM gas_lecturas l
        WHERE l.programa_id = ${programaId} AND NOT l.es_prueba
          AND l.fecha_local >= ${inicio}::timestamp AND l.fecha_local < ${fin}::timestamp
      ), pasos AS (
        SELECT equipo, dia, gas,
          EXTRACT(EPOCH FROM (LEAD(t) OVER (PARTITION BY equipo, dia, gas ORDER BY t) - t)) / 60.0 AS minutos
        FROM (SELECT DISTINCT equipo, dia, gas, t FROM l) x
      ), calidad AS (
        SELECT equipo, dia, gas,
          COALESCE(SUM(LEAST(minutos, ${CADENCIA_MIN})) FILTER (WHERE minutos IS NOT NULL), 0)::float8 AS cobertura_min,
          COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos >= 1),
            percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos > 0))::float8 AS cadencia_min
        FROM pasos GROUP BY equipo, dia, gas
      )
      SELECT l.equipo, to_char(l.dia, 'YYYY-MM-DD') AS fecha, l.gas,
        COUNT(*)::int AS lecturas,
        to_char(MIN(l.t), 'HH24:MI') AS primera,
        to_char(MAX(l.t), 'HH24:MI') AS ultima,
        MODE() WITHIN GROUP (ORDER BY l.usuario) AS usuario,
        (EXTRACT(EPOCH FROM (MAX(l.t) - MIN(l.t))) / 60.0)::float8 AS periodo_min,
        MIN(c.cobertura_min) AS cobertura_min,
        MIN(c.cadencia_min) AS cadencia_min
      FROM l JOIN calidad c ON c.equipo = l.equipo AND c.dia = l.dia AND c.gas = l.gas
      GROUP BY l.equipo, l.dia, l.gas
    `),
    // Las lecturas se piden desde un poco antes para que una alarma que venía
    // del día anterior no aparezca empezando a medianoche; cuenta en el día en
    // que empezó, igual que en el registro de la jornada.
    db.execute<AlarmaJornada>(sql`
      SELECT a.equipo, a.fecha, a.nivel FROM (${sqlAlarmas(sql`
        l.programa_id = ${programaId} AND NOT l.es_prueba
        AND l.fecha_local >= ${inicio}::timestamp - make_interval(mins => ${CORTE_ALARMA_MIN})
        AND l.fecha_local < ${fin}::timestamp
      `)}) a
      WHERE a.inicio >= ${inicio}
    `),
    db.execute<RegistroJornada>(sql`
      SELECT equipo, to_char(fecha, 'YYYY-MM-DD') AS fecha, monitorista
      FROM gas_registro_seguridad
      WHERE programa_id = ${programaId}
        AND fecha >= ${rango.desde}::date AND fecha <= ${rango.hasta}::date
    `),
  ]);

  return {
    desde: rango.desde,
    hasta: rango.hasta,
    jornadas: armarJornadas([...gases], [...alarmas], [...registros]),
  };
}
