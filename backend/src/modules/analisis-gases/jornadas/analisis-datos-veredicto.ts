import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../../db/schema';
import type {
  EstadoJornada,
  GasCriticoJornada,
  JornadasVeredicto,
  NivelAlarma,
  SentidoAlarma,
  VeredictoJornada,
} from '../analisis-datos.contrato';
import { CORTE_ALARMA_MIN, sqlAlarmas } from './analisis-datos-alarmas';
import { CADENCIA_MIN, num } from '../analisis-datos-valores';
import { evaluarCalidad } from '../calidad-medicion';
import { rangoFlota } from '../flota-gases';
import { mapJornadaExposicion } from '../exposicion/analisis-datos-jornada-twa';
import { GASES_SIN_EXPOSICION } from '../exposicion/analisis-datos-serie';

export type {
  EstadoJornada,
  JornadasVeredicto,
  VeredictoJornada,
} from '../analisis-datos.contrato';

/** Días que cubre la lista cuando no se pide un rango: el mismo tope que la flota. */
export const DIAS_POR_DEFECTO = 31;

export interface ParamsJornadas {
  /** `YYYY-MM-DD`; sin él, `DIAS_POR_DEFECTO` días antes de `hasta`. */
  desde?: string;
  /** `YYYY-MM-DD`; sin él, el último día con lecturas. */
  hasta?: string;
  /** Un solo equipo, exacto. */
  equipo?: string;
  /** Un solo trabajador, sin distinguir mayúsculas ni espacios de los bordes. */
  trabajador?: string;
}

const normal = (t: string | null | undefined) =>
  (t ?? '').trim().toLocaleLowerCase('es');

/**
 * Filtra por equipo y trabajador y deja las opciones de los dos filtros
 * calculadas sobre todo el rango: elegir un equipo no puede vaciar la lista
 * de equipos de la que se eligió.
 */
export function filtrarJornadas(
  jornadas: VeredictoJornada[],
  filtros: Pick<ParamsJornadas, 'equipo' | 'trabajador'>,
): Pick<JornadasVeredicto, 'jornadas' | 'equipos' | 'trabajadores'> {
  const unicos = (v: (string | null)[]) =>
    [...new Set(v.filter((x): x is string => !!x))].sort((a, b) =>
      a.localeCompare(b, 'es'),
    );
  const equipo = filtros.equipo?.trim();
  const trabajador = normal(filtros.trabajador);
  return {
    jornadas: jornadas.filter(
      (j) =>
        (!equipo || j.equipo === equipo) &&
        (!trabajador || normal(j.trabajador) === trabajador),
    ),
    equipos: unicos(jornadas.map((j) => j.equipo)),
    trabajadores: unicos(jornadas.map((j) => j.trabajador)),
  };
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
  unidad: string;
  maximo: number;
  maximo_en: string;
  minimo: number;
  minimo_en: string;
  limite_inferior: number | null;
  limite_superior: number | null;
  evacuacion: number | null;
  /** Primera y última lectura del gas en el día, `YYYY-MM-DDTHH:mm:ss`. */
  inicio: string;
  fin: string;
  /** Lectura × segundos vigente (negativos en 0), igual que `sqlExposicion`. */
  dosis: number;
  limite_twa: number | null;
};

/**
 * El TWA del gas en su jornada, si es confiable y pasa de su límite ajustado
 * al largo del turno. Usa `mapJornadaExposicion`, la misma función de la
 * tabla de jornadas del detalle: el veredicto y el KPI no pueden dar dos
 * números distintos. Mismo criterio que el KPI: `>` estricto.
 */
export function excesoTwa(g: FilaGasJornada): GasCriticoJornada | null {
  if (GASES_SIN_EXPOSICION.has(g.gas)) return null;
  const j = mapJornadaExposicion(
    {
      fecha: g.fecha,
      inicio: g.inicio,
      fin: g.fin,
      lecturas: Number(g.lecturas),
      dosis: Number(g.dosis),
      jornada_min: Number(g.periodo_min),
      cobertura_min: Number(g.cobertura_min),
      cadencia_min: num(g.cadencia_min),
    },
    num(g.limite_twa),
  );
  if (!j.confiable || j.twa === null || j.limiteTwa === null) return null;
  if (!(j.twa > j.limiteTwa)) return null;
  return {
    gas: g.gas,
    unidad: g.unidad,
    valor: Math.round(j.twa * 1000) / 1000,
    hora: g.fin,
    limite: j.limiteTwa,
    tipoLimite: 'twa',
    sentido: 'sobre',
    porcentaje:
      j.porcentajeDelLimite === null
        ? null
        : Math.round(j.porcentajeDelLimite * 10) / 10,
  };
}

/** Lo que de una alarma pesa en el veredicto. */
export type AlarmaJornada = {
  equipo: string;
  fecha: string;
  nivel: NivelAlarma;
  gas: string;
  unidad: string;
  sentido: SentidoAlarma;
  umbral: number;
  pico: number;
  pico_en: string;
};

/** Cuánto del límite alcanzó el valor, en %; el O₂ se sale por abajo. */
function porcentaje(
  valor: number,
  limite: number | null,
  sentido: SentidoAlarma,
): number | null {
  if (limite === null) return null;
  const r = sentido === 'bajo' ? limite / valor : valor / limite;
  return Number.isFinite(r) && r >= 0 ? Math.round(r * 1000) / 10 : null;
}

/**
 * Ver `GasCriticoJornada`. El orden es el de la gravedad: una alarma de
 * evacuación, luego un TWA excedido (sobreexposición de todo el turno) y
 * después las alarmas del punto de ajuste.
 */
export function gasCritico(
  gases: FilaGasJornada[],
  alarmas: AlarmaJornada[],
  excesos: GasCriticoJornada[] = gases
    .map(excesoTwa)
    .filter((e): e is GasCriticoJornada => e !== null),
): GasCriticoJornada | null {
  const peor = [...alarmas].sort(
    (a, b) =>
      Number(b.nivel === 'alta') - Number(a.nivel === 'alta') ||
      (porcentaje(Number(b.pico), Number(b.umbral), b.sentido) ?? 0) -
        (porcentaje(Number(a.pico), Number(a.umbral), a.sentido) ?? 0),
  )[0];
  const peorTwa = [...excesos].sort(
    (a, b) => (b.porcentaje ?? 0) - (a.porcentaje ?? 0),
  )[0];
  if (peorTwa && peor?.nivel !== 'alta') return peorTwa;
  if (peor) {
    const umbral = Number(peor.umbral);
    return {
      gas: peor.gas,
      unidad: peor.unidad,
      valor: Number(peor.pico),
      hora: peor.pico_en,
      limite: umbral,
      tipoLimite:
        peor.nivel === 'alta'
          ? 'evacuacion'
          : peor.sentido === 'bajo'
            ? 'inferior'
            : 'superior',
      sentido: peor.sentido,
      porcentaje: porcentaje(Number(peor.pico), umbral, peor.sentido),
    };
  }

  // Cada gas por el lado de su límite al que más se acercó: el O₂ tiene piso
  // y techo, y lo que importa es el mínimo salvo que se haya enriquecido.
  const candidatos = gases.map((g): GasCriticoJornada => {
    const lado = (sentido: SentidoAlarma): GasCriticoJornada => {
      const bajo = sentido === 'bajo';
      const valor = Number(bajo ? g.minimo : g.maximo);
      const limite = num(bajo ? g.limite_inferior : g.limite_superior);
      return {
        gas: g.gas,
        unidad: g.unidad,
        valor,
        hora: bajo ? g.minimo_en : g.maximo_en,
        limite,
        tipoLimite: limite === null ? null : bajo ? 'inferior' : 'superior',
        sentido,
        porcentaje: porcentaje(valor, limite, sentido),
      };
    };
    const sobre = lado('sobre');
    const bajo = lado('bajo');
    return (bajo.porcentaje ?? -1) > (sobre.porcentaje ?? -1) ? bajo : sobre;
  });
  // Primero los gases que solo tienen techo (los tóxicos), después los que
  // también tienen piso (O₂), y al final los que no tienen límite.
  const rango = (c: GasCriticoJornada) => {
    const g = gases.find((x) => x.gas === c.gas)!;
    if (c.porcentaje === null) return 2;
    return num(g.limite_inferior) === null ? 0 : 1;
  };
  return (
    candidatos.sort(
      (a, b) =>
        rango(a) - rango(b) ||
        (b.porcentaje ?? 0) - (a.porcentaje ?? 0) ||
        a.gas.localeCompare(b.gas),
    )[0] ?? null
  );
}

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
  gasesTwaExcedido: string[] = [],
): EstadoJornada {
  if (alarmas.some((a) => a.nivel === 'alta') || gasesTwaExcedido.length > 0)
    return 'no_conforme';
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
          evaluarCalidad(
            Number(f.periodo_min),
            Number(f.cobertura_min),
            num(f.cadencia_min),
            undefined,
            !GASES_SIN_EXPOSICION.has(f.gas),
          ).motivos.length > 0,
      )
      .map((f) => f.gas)
      .sort();
    const excesos = filas
      .map(excesoTwa)
      .filter((e): e is GasCriticoJornada => e !== null);
    const gasesTwaExcedido = excesos.map((e) => e.gas).sort();
    const delRegistro = monitorista.get(k) || null;
    const delExport = masFrecuente(
      filas.map((f) => f.usuario?.trim() ?? '').filter((u) => u !== ''),
    );
    return {
      equipo,
      fecha,
      trabajador: delRegistro ?? delExport,
      trabajadorOrigen: delRegistro ? 'registro' : delExport ? 'export' : null,
      estado: estadoJornada(delDia, gasesIncompletos, gasesTwaExcedido),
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
      gasesTwaExcedido,
      gasCritico: gasCritico(filas, delDia, excesos),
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
  if (!rango)
    return {
      desde: null,
      hasta: null,
      jornadas: [],
      equipos: [],
      trabajadores: [],
    };
  const { inicio, fin } = rangoFlota(
    rango.desde,
    rango.hasta,
    'La lista de jornadas',
  );

  const [gases, alarmas, registros] = await Promise.all([
    db.execute<FilaGasJornada>(sql`
      WITH l AS (
        SELECT l.equipo, l.fecha_local::date AS dia, l.gas, l.fecha_local AS t, l.usuario,
          l.unidad, l.valor::float8 AS v
        FROM gas_lecturas l
        WHERE l.programa_id = ${programaId} AND NOT l.es_prueba
          AND l.fecha_local >= ${inicio}::timestamp AND l.fecha_local < ${fin}::timestamp
      ), pasos AS (
        -- Lo mismo que \`dur\` de \`cteIntervalos\`: cada lectura vale hasta la
        -- siguiente del mismo día, con tope en la cadencia; la última, 0. Los
        -- negativos no restan dosis (deriva del cero, no gas).
        SELECT equipo, dia, gas, GREATEST(v, 0) AS vc,
          EXTRACT(EPOCH FROM (LEAD(t) OVER w - t)) / 60.0 AS minutos,
          CASE WHEN LEAD(t) OVER w IS NULL THEN 0
               ELSE LEAST(EXTRACT(EPOCH FROM (LEAD(t) OVER w - t)), ${CADENCIA_MIN} * 60.0) END AS dt
        FROM l
        WINDOW w AS (PARTITION BY equipo, dia, gas ORDER BY t)
      ), calidad AS (
        SELECT equipo, dia, gas,
          (COALESCE(SUM(dt), 0) / 60.0)::float8 AS cobertura_min,
          COALESCE(SUM(vc * dt), 0)::float8 AS dosis,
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
        MIN(c.cadencia_min) AS cadencia_min,
        MODE() WITHIN GROUP (ORDER BY l.unidad) AS unidad,
        MAX(l.v) AS maximo,
        to_char((ARRAY_AGG(l.t ORDER BY l.v DESC, l.t))[1], 'YYYY-MM-DD"T"HH24:MI:SS') AS maximo_en,
        MIN(l.v) AS minimo,
        to_char((ARRAY_AGG(l.t ORDER BY l.v, l.t))[1], 'YYYY-MM-DD"T"HH24:MI:SS') AS minimo_en,
        MIN(u.limite_inferior)::float8 AS limite_inferior,
        MIN(u.limite_superior)::float8 AS limite_superior,
        MIN(u.evacuacion)::float8 AS evacuacion,
        to_char(MIN(l.t), 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
        to_char(MAX(l.t), 'YYYY-MM-DD"T"HH24:MI:SS') AS fin,
        MIN(c.dosis) AS dosis,
        MIN(u.twa)::float8 AS limite_twa
      FROM l JOIN calidad c ON c.equipo = l.equipo AND c.dia = l.dia AND c.gas = l.gas
      LEFT JOIN gas_umbrales u ON u.programa_id = ${programaId} AND u.gas = l.gas
      GROUP BY l.equipo, l.dia, l.gas
    `),
    // Las lecturas se piden desde un poco antes para que una alarma que venía
    // del día anterior no aparezca empezando a medianoche; cuenta en el día en
    // que empezó, igual que en el registro de la jornada.
    db.execute<AlarmaJornada>(sql`
      SELECT a.equipo, a.fecha, a.nivel, a.gas, a.unidad, a.sentido,
        a.umbral::float8 AS umbral, a.pico::float8 AS pico, a.pico_en
      FROM (${sqlAlarmas(sql`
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
    ...filtrarJornadas(
      armarJornadas([...gases], [...alarmas], [...registros]),
      params,
    ),
  };
}
