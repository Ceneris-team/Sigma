import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { gasUmbrales } from '../../db/schema/monitoreo';
import { DB } from '../../db/tokens';
import { AnalisisDatosService, rangoFechas } from './analisis-datos.service';
import {
  Anomalias,
  CalidadSensor,
  Comparacion,
  DiaGrupo,
  HoraPerfil,
  LineaBaseZona,
  MapaCalor,
  MinutoGas,
  NoDisponible,
  ParCorrelacion,
  Resumen,
  Tendencia,
  anomalias,
  calidadSensor,
  compararGrupos,
  correlacion,
  lineaBasePorZona,
  mapaCalor,
  perfilHorario,
  resumir,
  tendenciaJornadas,
} from './analisis-datos-estadistica';

/**
 * Estadística de un equipo en un rango: lee de `gas_lecturas` ya agregado por
 * minuto y delega todo el cálculo en `analisis-datos-estadistica.ts`.
 *
 * Aislamiento (HT-02): cada consulta lleva el `programa_id` del espacio de la
 * petición, también la de comparación entre equipos. Las calibraciones
 * (`es_prueba`) nunca entran.
 */

/**
 * Turno de día: de 07:00 a 18:59 del reloj del detector. Es el corte habitual
 * de 12 h en mina, pero no está confirmado para Minsur: acordarlo con el PO
 * antes de presentar la comparación entre turnos.
 */
export const TURNO_DIA_DESDE_H = 7;
export const TURNO_DIA_HASTA_H = 19;

export interface ParamsEstadistica {
  equipo: string;
  desde?: string;
  hasta?: string;
}

export interface EstadisticaGas {
  gas: string;
  unidad: string;
  limites: {
    inferior: number | null;
    superior: number | null;
    evacuacion: number | null;
  } | null;
  resumen: Resumen | null;
  perfilHorario: HoraPerfil[];
  anomalias: { zRobusto: Anomalias; iqr: Anomalias };
  calidad: CalidadSensor;
  puntosCalientes: MapaCalor;
  tendencia: Tendencia | NoDisponible;
  entreEquipos: Comparacion | NoDisponible;
  entreTurnos: Comparacion | NoDisponible;
  entreZonas: Comparacion | NoDisponible;
  lineaBaseZona: LineaBaseZona[] | NoDisponible;
}

export interface EstadisticaEquipo {
  equipo: string;
  periodo: { desde: string | null; hasta: string | null };
  /** Minutos con al menos una lectura (de cualquier gas). */
  minutos: number;
  jornadas: number;
  /** Equipos con lecturas en el mismo rango, en este programa. */
  equiposEnPrograma: number;
  gases: EstadisticaGas[];
  correlacion: { gases: string[]; pares: ParCorrelacion[] };
  /** Lo que limita la lectura de las cifras. Siempre se muestra. */
  advertencias: string[];
}

const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

/** Media de varias medias diarias ponderada por minutos con lectura. */
function mediaPonderada(filas: readonly DiaGrupo[]): number {
  const peso = filas.reduce((s, f) => s + f.minutos, 0);
  return peso ? filas.reduce((s, f) => s + f.media * f.minutos, 0) / peso : 0;
}

/** Agrupa filas diarias por una clave de grupo y una de unidad (la jornada) y promedia cada unidad. */
function unidades(
  filas: readonly DiaGrupo[],
  grupo: (f: DiaGrupo) => string | null,
  unidad: (f: DiaGrupo) => string,
): Map<string, number[]> {
  const acc = new Map<string, Map<string, DiaGrupo[]>>();
  for (const f of filas) {
    const g = grupo(f);
    if (g === null) continue;
    const porUnidad = acc.get(g) ?? new Map<string, DiaGrupo[]>();
    const u = unidad(f);
    porUnidad.set(u, [...(porUnidad.get(u) ?? []), f]);
    acc.set(g, porUnidad);
  }
  return new Map(
    [...acc.entries()].map(([g, us]) => [
      g,
      [...us.values()].map(mediaPonderada),
    ]),
  );
}

/** El cálculo sin BD: lo usa el servicio y lo prueban las specs con datos armados a mano. */
export function calcularEstadistica(
  equipo: string,
  minutos: readonly MinutoGas[],
  diarios: readonly DiaGrupo[],
  umbrales: ReadonlyMap<
    string,
    {
      inferior: number | null;
      superior: number | null;
      evacuacion: number | null;
    }
  >,
): EstadisticaEquipo {
  const gases = [...new Set(minutos.map((m) => m.gas))].sort();
  const instantes = [...new Set(minutos.map((m) => m.t))].sort();
  const fechas = new Set(instantes.map((t) => t.slice(0, 10)));
  const equipos = new Set(diarios.map((d) => d.equipo));

  const porGas: EstadisticaGas[] = gases.map((gas) => {
    const ms = minutos.filter((m) => m.gas === gas);
    const diariosGas = diarios.filter((d) => d.gas === gas);
    const propios = diariosGas.filter((d) => d.equipo === equipo);
    const fechasPropias = [...new Set(propios.map((d) => d.fecha))].sort();
    return {
      gas,
      unidad: ms[0]?.unidad ?? '',
      limites: umbrales.get(gas) ?? null,
      resumen: resumir(ms.map((m) => m.media)),
      perfilHorario: perfilHorario(ms),
      anomalias: {
        zRobusto: anomalias(ms, 'z_robusto'),
        iqr: anomalias(ms, 'iqr'),
      },
      calidad: calidadSensor(ms, gas),
      puntosCalientes: mapaCalor(ms, gas),
      tendencia: tendenciaJornadas(
        fechasPropias.map((fecha) => ({
          fecha,
          media: mediaPonderada(propios.filter((d) => d.fecha === fecha)),
        })),
      ),
      entreEquipos: compararGrupos(
        unidades(
          diariosGas,
          (d) => d.equipo,
          (d) => d.fecha,
        ),
        'equipos',
      ),
      entreTurnos: compararGrupos(
        unidades(
          propios,
          (d) => d.turno,
          (d) => d.fecha,
        ),
        'turnos',
      ),
      entreZonas: compararGrupos(
        unidades(
          diariosGas,
          (d) => d.zona,
          (d) => `${d.equipo}|${d.fecha}`,
        ),
        'zonas',
      ),
      lineaBaseZona: lineaBasePorZona(ms),
    };
  });

  const advertencias: string[] = [
    'Estadística descriptiva sobre lo medido: no es un modelo predictivo ni machine learning.',
  ];
  if (fechas.size === 1)
    advertencias.push(
      'Un solo día de datos: el perfil horario describe esa jornada, no un patrón que se repita.',
    );
  if (equipos.size <= 1)
    advertencias.push(
      'Un solo equipo con lecturas en el rango: no hay con qué compararlo.',
    );
  if (minutos.length > 0 && minutos.every((m) => !m.zona))
    advertencias.push(
      'Las lecturas no traen zona: no se puede hablar de áreas, solo de puntos GPS.',
    );

  return {
    equipo,
    periodo: {
      desde: instantes[0] ?? null,
      hasta: instantes[instantes.length - 1] ?? null,
    },
    minutos: instantes.length,
    jornadas: fechas.size,
    equiposEnPrograma: equipos.size,
    gases: porGas,
    correlacion: correlacion(minutos),
    advertencias,
  };
}

@Injectable()
export class AnalisisDatosEstadisticaService {
  constructor(
    private readonly analisisDatos: AnalisisDatosService,
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async estadistica(params: ParamsEstadistica): Promise<EstadisticaEquipo> {
    const equipo = params.equipo.trim();
    if (!equipo) throw new BadRequestException('Indica el equipo.');
    const programaId = await this.analisisDatos.programaId();
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);
    const rango = sql`
      AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
      AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
    `;

    const [filasMin, filasDia, filasUmbral] = await Promise.all([
      this.db.execute<{
        t: string;
        gas: string;
        unidad: string;
        media: number;
        minimo: number;
        maximo: number;
        n: number;
        lat: number | null;
        lon: number | null;
        zona: string | null;
      }>(sql`
        SELECT to_char(date_trunc('minute', fecha_local), 'YYYY-MM-DD"T"HH24:MI') AS t, gas,
               max(unidad) AS unidad, avg(valor)::float8 AS media, min(valor)::float8 AS minimo,
               max(valor)::float8 AS maximo, count(*)::int AS n,
               avg(latitud)::float8 AS lat, avg(longitud)::float8 AS lon, max(zona) AS zona
        FROM gas_lecturas
        WHERE programa_id = ${programaId} AND equipo = ${equipo} AND NOT es_prueba ${rango}
        GROUP BY 1, 2
        ORDER BY 1, 2
      `),
      // Comparaciones: media diaria por equipo, zona y turno, de todo el
      // programa (solo el programa) y sobre medias por minuto.
      this.db.execute<{
        equipo: string;
        zona: string | null;
        fecha: string;
        turno: 'dia' | 'noche';
        gas: string;
        media: number;
        minutos: number;
      }>(sql`
        WITH m AS (
          SELECT equipo, zona, gas, date_trunc('minute', fecha_local) AS t, avg(valor)::float8 AS v
          FROM gas_lecturas
          WHERE programa_id = ${programaId} AND NOT es_prueba ${rango}
          GROUP BY equipo, zona, gas, date_trunc('minute', fecha_local)
        )
        SELECT equipo, zona, to_char(t::date, 'YYYY-MM-DD') AS fecha,
               CASE WHEN extract(hour FROM t) >= ${TURNO_DIA_DESDE_H} AND extract(hour FROM t) < ${TURNO_DIA_HASTA_H}
                    THEN 'dia' ELSE 'noche' END AS turno,
               gas, avg(v)::float8 AS media, count(*)::int AS minutos
        FROM m
        GROUP BY 1, 2, 3, 4, 5
      `),
      this.db
        .select()
        .from(gasUmbrales)
        .where(eq(gasUmbrales.programaId, programaId)),
    ]);

    const minutos: MinutoGas[] = filasMin.map((f) => ({
      t: f.t,
      gas: f.gas,
      unidad: f.unidad,
      media: Number(f.media),
      minimo: Number(f.minimo),
      maximo: Number(f.maximo),
      n: Number(f.n),
      lat: num(f.lat),
      lon: num(f.lon),
      zona: f.zona?.trim() || null,
    }));
    const diarios: DiaGrupo[] = filasDia.map((f) => ({
      equipo: f.equipo,
      zona: f.zona?.trim() || null,
      fecha: f.fecha,
      turno: f.turno,
      gas: f.gas,
      media: Number(f.media),
      minutos: Number(f.minutos),
    }));
    const umbrales = new Map(
      filasUmbral.map((u) => [
        u.gas,
        {
          inferior: num(u.limiteInferior),
          superior: num(u.limiteSuperior),
          evacuacion: num(u.evacuacion),
        },
      ]),
    );
    return calcularEstadistica(equipo, minutos, diarios, umbrales);
  }
}
