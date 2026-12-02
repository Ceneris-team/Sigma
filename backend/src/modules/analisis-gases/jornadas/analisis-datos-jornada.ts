import { BadRequestException, ConflictException } from '@nestjs/common';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../../db/schema';
import {
  gasAlarmaJustificaciones,
  gasJustificaciones,
  gasLecturas,
  gasRegistroSeguridad,
} from '../../../db/schema/monitoreo';
import type {
  AlarmasRango,
  EpisodioAlarma,
  GuardarJustificacionAlarmaInput,
  GuardarJustificacionInput,
  GuardarRegistroSeguridadInput,
  JornadaSeguridad,
  Justificacion,
  JustificacionAlarma,
  ParamsAlarmasRango,
  ParamsSeguridad,
  RegistroSeguridad,
} from '../analisis-datos.contrato';
import {
  CORTE_ALARMA_MIN,
  sqlAlarmas,
  sqlExisteAlarma,
  type FilaAlarma,
} from './analisis-datos-alarmas';
import { CADENCIA_MIN, iso, num, rangoFechas } from '../analisis-datos-valores';
import { evaluarCalidad } from '../calidad-medicion';
import { GASES_SIN_EXPOSICION } from '../exposicion/exposicion.service';
import { parseFechaLocal } from '../importacion/parsers/analisis-datos-parseo-comun';

/**
 * Tope de alarmas que devuelve una consulta de jornadas. Con diez minutos de
 * corte una jornada real trae una o dos; el tope es para que una señal que
 * rebote no deje la pantalla sin responder.
 */
const MAX_ALARMAS_RANGO = 500;

/**
 * Lecturas que se piden a cada lado del rango de HU-02 para que una alarma que
 * cruza el borde conserve sus horas reales. Una alarma más larga que esto
 * saldría con el inicio o el fin cortados en el margen.
 */
const MARGEN_RANGO_ALARMAS_MS = 86_400_000;

/** Lo más largo que puede ser el rango de la consulta de alarmas. */
const MAX_RANGO_ALARMAS_MS = 31 * 86_400_000;

/** `HH:MM` o `HH:MM:SS` → `HH:MM`; cualquier otra cosa, null. El DTO ya validó el formato. */
function hora(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  return /^\d{2}:\d{2}(:\d{2})?$/.test(t) ? t.slice(0, 5) : null;
}

function textoLimpio(v: string | null | undefined, max: number): string | null {
  const t = (v ?? '').trim();
  return t ? t.slice(0, max) : null;
}

/** `YYYY-MM-DD` que además existe en el calendario: 2026-02-30 no. */
function fechaExiste(fecha: string): boolean {
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

/**
 * Las horas de una evacuación tienen que poder sostener el aviso: dentro de la
 * jornada declarada, no antes de la primera alarma alta del día, y la
 * comunicación no antes de la evacuación (SIG:OBS-05). Devuelve el motivo, o
 * null si están en orden. La misma regla está en `faltaParaGuardar` y
 * `pendientes` de SeguridadJornadas.tsx. Todas las horas van en `HH:MM`, así
 * que se comparan como texto.
 */
export function desordenEvacuacion(
  v: {
    horaInicio: string | null;
    horaFin: string | null;
    evacuacion: boolean;
    evacuacionHora: string | null;
    comunicacionHora: string | null;
  },
  alarmas: Pick<EpisodioAlarma, 'nivel' | 'inicio'>[],
): string | null {
  if (!v.evacuacion || !v.evacuacionHora || !v.comunicacionHora) return null;
  const dentro = (h: string) =>
    (!v.horaInicio || h >= v.horaInicio) && (!v.horaFin || h <= v.horaFin);
  if (!dentro(v.evacuacionHora) || !dentro(v.comunicacionHora)) {
    return 'La hora de evacuación y la de la comunicación deben estar dentro de la jornada.';
  }
  const primeraAlta = alarmas
    .filter((a) => a.nivel === 'alta')
    .map((a) => a.inicio.slice(11, 16))
    .sort()[0];
  if (primeraAlta && v.evacuacionHora < primeraAlta) {
    return `La evacuación no puede ser anterior a la alarma alta de las ${primeraAlta}.`;
  }
  if (v.comunicacionHora < v.evacuacionHora)
    return 'La comunicación no puede ser anterior a la evacuación.';
  return null;
}

function mapRegistroSeguridad(
  r: typeof gasRegistroSeguridad.$inferSelect,
): RegistroSeguridad {
  return {
    version: r.version,
    estado: r.estado,
    cerradoEn: r.cerradoEn ? iso(r.cerradoEn) : null,
    horaInicio: hora(r.horaInicio),
    horaFin: hora(r.horaFin),
    monitorista: r.monitorista,
    acompanante: r.acompanante,
    evacuacion: r.evacuacion,
    evacuacionHora: hora(r.evacuacionHora),
    comunicadoA: r.comunicadoA,
    comunicacionHora: hora(r.comunicacionHora),
    observaciones: r.observaciones,
    actualizadoEn: iso(r.updatedAt),
  };
}

/**
 * Identidad de una alarma, para casar el tramo recalculado con su
 * justificación guardada. El instante llega de dos sitios y con dos formatos:
 * la consulta lo arma con `to_char(... "T" ...)` y la tabla lo devuelve como
 * timestamp, con espacio y a veces con fracción de segundo. Se normalizan los
 * dos a `YYYY-MM-DDTHH:mm:ss`.
 */
function claveAlarma(
  gas: string,
  nivel: string,
  sentido: string,
  inicio: string,
): string {
  return [gas, nivel, sentido, inicio.replace(' ', 'T').slice(0, 19)].join('|');
}

export class AnalisisDatosJornada {
  constructor(private readonly db: PostgresJsDatabase<typeof schema>) {}

  // ── Justificaciones por hora ───────────────────────────────────────────────

  /** Crea o reemplaza la justificación de una hora; texto vacío la borra. */
  async guardarJustificacion(
    programaId: string,
    input: GuardarJustificacionInput,
    usuarioId: string | null,
  ): Promise<Justificacion> {
    const equipo = input.equipo.trim();
    const gas = input.gas.trim().toUpperCase();
    const hora = parseFechaLocal(input.hora);
    if (!equipo || !gas || !hora)
      throw new BadRequestException('Indica equipo, gas y hora.');
    const texto = input.texto.trim();
    const filtro = and(
      eq(gasJustificaciones.programaId, programaId),
      eq(gasJustificaciones.equipo, equipo),
      eq(gasJustificaciones.gas, gas),
      eq(gasJustificaciones.hora, hora),
    );
    if (!texto) {
      await this.db.delete(gasJustificaciones).where(filtro);
      return { equipo, gas, hora, texto: null };
    }
    await this.db
      .insert(gasJustificaciones)
      .values({ programaId, equipo, gas, hora, texto, creadoPor: usuarioId })
      .onConflictDoUpdate({
        target: [
          gasJustificaciones.programaId,
          gasJustificaciones.equipo,
          gasJustificaciones.gas,
          gasJustificaciones.hora,
        ],
        set: { texto, creadoPor: usuarioId, updatedAt: sql`now()` },
      });
    return { equipo, gas, hora, texto };
  }

  // ── Seguridad de la jornada (SSOst0026) ────────────────────────────────────

  /**
   * Jornadas de un equipo: una por cada día con lecturas, con lo que registró
   * la persona (hora de inicio y fin, acompañante, evacuación) y los cruces de
   * alarma del día, que son los que obligan a registrarla. Días sin lectura no
   * aparecen: si no hubo monitoreo no hay nada que declarar.
   */
  async seguridad(
    programaId: string,
    params: ParamsSeguridad,
  ): Promise<JornadaSeguridad[]> {
    const equipo = params.equipo.trim();
    if (!equipo) throw new BadRequestException('Indica el equipo.');
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);

    // El Gas bump queda fuera igual que en la serie: es gas patrón soplado al
    // sensor, no atmósfera del área, y dispararía cruces de alarma falsos.
    const filtro = sql`
      l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
      AND (${desde}::timestamp IS NULL OR l.fecha_local >= ${desde}::timestamp)
      AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
    `;

    const [dias, { alarmas }, registros, calidades] = await Promise.all([
      this.db.execute<{
        fecha: string;
        lecturas: number;
        primera: string;
        ultima: string;
        gases: string[];
      }>(sql`
        SELECT to_char(l.fecha_local::date, 'YYYY-MM-DD') AS fecha,
               COUNT(*)::int AS lecturas,
               to_char(MIN(l.fecha_local), 'HH24:MI') AS primera,
               to_char(MAX(l.fecha_local), 'HH24:MI') AS ultima,
               ARRAY_AGG(DISTINCT l.gas ORDER BY l.gas) AS gases
        FROM gas_lecturas l
        WHERE ${filtro}
        GROUP BY 1
        ORDER BY 1 DESC
      `),
      this.episodiosAlarma(
        programaId,
        equipo,
        sql`
          l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
          AND (${desde}::timestamp IS NULL OR l.fecha_local >=
            ${desde}::timestamp - make_interval(mins => ${CORTE_ALARMA_MIN}))
          AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
        `,
        sql`WHERE ${desde}::timestamp IS NULL OR a.inicio::timestamp >= ${desde}::timestamp`,
      ),
      this.db
        .select()
        .from(gasRegistroSeguridad)
        .where(
          and(
            eq(gasRegistroSeguridad.programaId, programaId),
            eq(gasRegistroSeguridad.equipo, equipo),
          ),
        ),
      this.db.execute<{
        fecha: string;
        gas: string;
        periodo_min: number;
        cobertura_min: number;
        cadencia_min: number | null;
      }>(sql`
        WITH instantes AS (
          SELECT DISTINCT l.fecha_local AS t, l.gas FROM gas_lecturas l WHERE ${filtro}
        ), pasos AS (
          SELECT t, gas, EXTRACT(EPOCH FROM (LEAD(t) OVER (PARTITION BY t::date, gas ORDER BY t) - t)) / 60.0 AS minutos
          FROM instantes
        )
        SELECT to_char(t::date, 'YYYY-MM-DD') AS fecha, gas,
          (EXTRACT(EPOCH FROM (MAX(t) - MIN(t))) / 60.0)::float8 AS periodo_min,
          COALESCE(SUM(LEAST(minutos, ${CADENCIA_MIN})) FILTER (WHERE minutos IS NOT NULL), 0)::float8 AS cobertura_min,
          COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos >= 1),
            percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE minutos > 0))::float8 AS cadencia_min
        FROM pasos GROUP BY t::date, gas ORDER BY t::date, gas
      `),
    ]);

    const registroPorFecha = new Map(
      registros.map((r) => [r.fecha, mapRegistroSeguridad(r)]),
    );
    const alarmasPorFecha = new Map<string, EpisodioAlarma[]>();
    for (const a of alarmas) {
      const fecha = a.inicio.slice(0, 10);
      alarmasPorFecha.set(fecha, [...(alarmasPorFecha.get(fecha) ?? []), a]);
    }

    return dias.map((d) => ({
      fecha: d.fecha,
      calidadPorGas: calidades
        .filter((c) => c.fecha === d.fecha)
        .map((c) => ({
          gas: c.gas,
          calidad: evaluarCalidad(
            Number(c.periodo_min),
            Number(c.cobertura_min),
            num(c.cadencia_min),
            undefined,
            !GASES_SIN_EXPOSICION.has(c.gas),
          ),
        })),
      gases: d.gases ?? [],
      lecturas: d.lecturas,
      primeraLectura: d.primera,
      ultimaLectura: d.ultima,
      registro: registroPorFecha.get(d.fecha) ?? null,
      alarmas: alarmasPorFecha.get(d.fecha) ?? [],
    }));
  }

  /**
   * Las alarmas que pasan por un rango horario (HU-02), para la tabla
   * "Detalle hora a hora": cada tramo continuo fuera de límite con sus horas
   * al segundo, el pico y el límite que cruzó, y los límites vigentes de cada
   * gas para poder nombrarlo.
   *
   * No recalcula nada: son los episodios de `sqlAlarmas`, los mismos de la
   * jornada y el PDF. Lo único propio es el recorte. Las lecturas se piden con
   * `MARGEN_RANGO_ALARMAS_MS` a cada lado para que una alarma que cruza el
   * borde del bloque conserve su inicio y su fin reales; si se filtrara justo
   * al rango, la de las 09:58 a las 10:03 aparecería en el bloque de las 10:00
   * empezando a las 10:00, y en el de las 09:00 sin vuelta.
   */
  async alarmasRango(
    programaId: string,
    params: ParamsAlarmasRango,
  ): Promise<AlarmasRango> {
    const equipo = params.equipo.trim();
    const gas = params.gas?.trim().toUpperCase() || null;
    if (!equipo) throw new BadRequestException('Indica el equipo.');
    const conHora = (v: string) =>
      /^\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(:\d{2})?$/.test(v.trim());
    if (!conHora(params.desde ?? '') || !conHora(params.hasta ?? '')) {
      throw new BadRequestException(
        'El rango necesita hora de inicio y de fin (YYYY-MM-DDTHH:mm[:ss]).',
      );
    }
    // `hasta` es excluyente, a diferencia de `rangoFechas`: los bloques son
    // contiguos (10:00–11:00, 11:00–12:00) y una alarma de las 11:00:00 justas
    // no puede salir en los dos.
    const desde = parseFechaLocal(params.desde.trim());
    const hastaExcl = parseFechaLocal(params.hasta.trim());
    if (!desde || !hastaExcl)
      throw new BadRequestException('El rango no es una fecha válida.');
    const msDesde = Date.parse(`${desde}Z`);
    const msHasta = Date.parse(`${hastaExcl}Z`);
    // 2026-02-30 o las 24:00 pasan el formato, y Postgres las rechazaría con un
    // 500 al comparar: solo es válida la hora que sobrevive al viaje de ida y vuelta.
    const existe = (t: string, ms: number) =>
      !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 19) === t;
    if (!existe(desde, msDesde) || !existe(hastaExcl, msHasta))
      throw new BadRequestException('El rango no es una fecha válida.');
    if (msHasta <= msDesde)
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    if (msHasta - msDesde > MAX_RANGO_ALARMAS_MS)
      throw new BadRequestException(
        'El rango de alarmas no puede pasar de 31 días.',
      );
    const conMargen = (ms: number) => parseFechaLocal(new Date(ms));

    const filtro = sql`
      l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
      AND (${gas}::text IS NULL OR l.gas = ${gas})
      AND l.fecha_local >= ${conMargen(msDesde - MARGEN_RANGO_ALARMAS_MS)}::timestamp
      AND l.fecha_local < ${conMargen(msHasta + MARGEN_RANGO_ALARMAS_MS)}::timestamp
    `;
    // `inicio` y `fin` salen de `to_char` en el mismo formato que `desde` y
    // `hastaExcl`, así que se comparan como texto. Una alarma que acaba justo
    // en `desde` ya había vuelto y no entra; una de una sola lectura sin
    // vuelta (inicio = fin) en ese mismo instante, sí.
    const [{ alarmas, truncado }, umbrales] = await Promise.all([
      this.episodiosAlarma(
        programaId,
        equipo,
        filtro,
        sql`WHERE a.inicio < ${hastaExcl} AND (a.fin > ${desde} OR a.inicio >= ${desde})`,
      ),
      this.db.execute<{
        gas: string;
        unidad: string;
        limite_inferior: string | null;
        limite_superior: string | null;
        evacuacion: string | null;
        fuente_norma: string | null;
      }>(sql`
        SELECT u.gas, u.unidad, u.limite_inferior, u.limite_superior, u.evacuacion, u.fuente_norma
        FROM gas_umbrales u
        WHERE u.programa_id = ${programaId}
          AND u.gas IN (
            SELECT DISTINCT l.gas FROM gas_lecturas l
            WHERE l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba
              AND (${gas}::text IS NULL OR l.gas = ${gas})
              AND l.fecha_local >= ${desde}::timestamp AND l.fecha_local < ${hastaExcl}::timestamp
          )
        ORDER BY u.gas
      `),
    ]);

    return {
      desde,
      hasta: hastaExcl,
      limites: umbrales.map((u) => ({
        gas: u.gas,
        unidad: u.unidad,
        limiteInferior: num(u.limite_inferior),
        limiteSuperior: num(u.limite_superior),
        evacuacion: num(u.evacuacion),
        fuenteNorma: u.fuente_norma,
      })),
      alarmas,
      truncado,
    };
  }

  /**
   * Los episodios de `sqlAlarmas` sobre las lecturas de `filtro`, cada uno con
   * su justificación guardada. `donde` filtra los episodios ya cerrados (alias
   * `a`), no las lecturas: recortar las lecturas le cambiaría a la alarma el
   * inicio o el fin.
   */
  private async episodiosAlarma(
    programaId: string,
    equipo: string,
    filtro: SQL,
    donde: SQL = sql``,
    conexion = this.db,
  ): Promise<{ alarmas: EpisodioAlarma[]; truncado: boolean }> {
    const [episodios, justificaciones] = await Promise.all([
      // Tope de seguridad: una señal que rebota podría generar miles de
      // tramos y dejar la pantalla sin responder. Se pide uno más para saber
      // si se cortó.
      conexion.execute<FilaAlarma>(
        sql`SELECT * FROM (${sqlAlarmas(filtro)}) a ${donde} ORDER BY a.inicio, a.gas LIMIT ${MAX_ALARMAS_RANGO + 1}`,
      ),
      // El instante lo formatea Postgres, igual que en la consulta de alarmas:
      // leído como `timestamp` el driver lo entrega como Date y el texto que
      // sale depende de la zona horaria del proceso, así que las dos claves
      // dejaban de casar y la justificación no se volvía a encontrar nunca.
      conexion.execute<{
        gas: string;
        nivel: string;
        sentido: string;
        inicio: string;
        texto: string;
      }>(sql`
        SELECT gas, nivel, sentido, to_char(inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio, texto
        FROM gas_alarma_justificaciones
        WHERE programa_id = ${programaId} AND equipo = ${equipo}
      `),
    ]);
    const textoPorAlarma = new Map(
      justificaciones.map((j) => [
        claveAlarma(j.gas, j.nivel, j.sentido, j.inicio),
        j.texto,
      ]),
    );
    const alarmas = episodios.slice(0, MAX_ALARMAS_RANGO).map(
      (e): EpisodioAlarma => ({
        gas: e.gas,
        unidad: e.unidad,
        nivel: e.nivel,
        sentido: e.sentido,
        umbral: Number(e.umbral),
        inicio: e.inicio,
        fin: e.fin,
        cierre: e.cierre,
        duracionSeg: e.duracion_seg ?? 0,
        lecturas: e.lecturas,
        pico: Number(e.pico),
        picoEn: e.pico_en,
        eventos: e.eventos ?? [],
        justificacion:
          textoPorAlarma.get(
            claveAlarma(e.gas, e.nivel, e.sentido, e.inicio),
          ) ?? null,
      }),
    );
    return { alarmas, truncado: episodios.length > MAX_ALARMAS_RANGO };
  }

  /**
   * Crea o reemplaza la justificación de una alarma; texto vacío la borra.
   * Las altas y ediciones requieren el inicio real de una alarma vigente.
   * El borrado también permite retirar una nota histórica sin alarma.
   */
  async guardarJustificacionAlarma(
    programaId: string,
    input: GuardarJustificacionAlarmaInput,
    usuarioId: string | null,
  ): Promise<JustificacionAlarma> {
    const equipo = input.equipo.trim();
    const gas = input.gas.trim().toUpperCase();
    if (!equipo || !gas)
      throw new BadRequestException('Indica el equipo y el gas.');
    const inicio = input.inicio.trim();
    const instante = new Date(`${inicio}Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(inicio) ||
      inicio.startsWith('0000-') ||
      Number.isNaN(instante.getTime()) ||
      instante.toISOString().slice(0, 19) !== inicio
    ) {
      throw new BadRequestException(
        'El inicio de la alarma no es una fecha válida.',
      );
    }
    const texto = input.texto.trim();
    const filtro = and(
      eq(gasAlarmaJustificaciones.programaId, programaId),
      eq(gasAlarmaJustificaciones.equipo, equipo),
      eq(gasAlarmaJustificaciones.gas, gas),
      eq(gasAlarmaJustificaciones.nivel, input.nivel),
      eq(gasAlarmaJustificaciones.sentido, input.sentido),
      eq(gasAlarmaJustificaciones.inicio, inicio),
    );
    const salida = {
      equipo,
      gas,
      nivel: input.nivel,
      sentido: input.sentido,
      inicio: input.inicio,
    };
    if (!texto) {
      await this.db.delete(gasAlarmaJustificaciones).where(filtro);
      return { ...salida, texto: null };
    }
    await this.db.transaction(async (tx) => {
      // Conservar las lecturas y los umbrales entre la validación y el guardado.
      await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
      await tx.execute(
        sql`LOCK TABLE gas_lecturas, gas_umbrales IN SHARE MODE`,
      );
      const existe = sqlExisteAlarma({
        programaId: sql`${programaId}`,
        equipo: sql`${equipo}`,
        gas: sql`${gas}`,
        nivel: sql`${input.nivel}`,
        sentido: sql`${input.sentido}`,
        inicio: sql`${inicio}::timestamp`,
      });
      const [alarma] = await tx.execute<{ existe: boolean }>(
        sql`SELECT ${existe} AS existe`,
      );
      if (!alarma?.existe) {
        throw new BadRequestException(
          'La alarma indicada no existe. Recarga las alarmas de la jornada.',
        );
      }
      await tx
        .insert(gasAlarmaJustificaciones)
        .values({
          programaId,
          equipo,
          gas,
          nivel: input.nivel,
          sentido: input.sentido,
          inicio,
          texto,
          creadoPor: usuarioId,
        })
        .onConflictDoUpdate({
          target: [
            gasAlarmaJustificaciones.programaId,
            gasAlarmaJustificaciones.equipo,
            gasAlarmaJustificaciones.gas,
            gasAlarmaJustificaciones.nivel,
            gasAlarmaJustificaciones.sentido,
            gasAlarmaJustificaciones.inicio,
          ],
          set: {
            texto,
            creadoPor: usuarioId,
            updatedAt: new Date().toISOString(),
          },
        });
    });
    return { ...salida, texto };
  }

  /** Crea o reemplaza el registro de una jornada (equipo + día). */
  async guardarRegistroSeguridad(
    programaId: string,
    input: GuardarRegistroSeguridadInput,
    usuarioId: string | null,
  ): Promise<RegistroSeguridad> {
    const equipo = input.equipo.trim();
    if (!equipo || equipo.length > 60)
      throw new BadRequestException('Indica un equipo válido.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fecha) || !fechaExiste(input.fecha))
      throw new BadRequestException('La fecha de la jornada no existe.');
    const estado = input.estado ?? 'borrador';
    if (!['borrador', 'cerrada'].includes(estado))
      throw new BadRequestException('Estado de jornada inválido.');
    for (const campo of [
      'horaInicio',
      'horaFin',
      'evacuacionHora',
      'comunicacionHora',
    ] as const) {
      if (
        input[campo] != null &&
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(input[campo])
      )
        throw new BadRequestException(`Hora inválida: ${campo}.`);
    }
    return this.db
      .transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        await tx.execute(sql`SET LOCAL statement_timeout = '30s'`);
        // Mantener las evidencias estables durante el cierre. La migracion 0115
        // invalida el cierre si estas cambian despues del COMMIT.
        if (estado === 'cerrada')
          await tx.execute(
            sql`LOCK TABLE gas_lecturas, gas_umbrales, gas_alarma_justificaciones IN SHARE MODE`,
          );
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${programaId}|${equipo}|${input.fecha}`}, 0))`,
        );
        const [anterior] = await tx
          .select()
          .from(gasRegistroSeguridad)
          .where(
            and(
              eq(gasRegistroSeguridad.programaId, programaId),
              eq(gasRegistroSeguridad.equipo, equipo),
              eq(gasRegistroSeguridad.fecha, input.fecha),
            ),
          )
          .for('update');
        if (anterior?.estado === 'cerrada')
          throw new ConflictException(
            'La jornada ya está cerrada. Recarga los datos.',
          );
        if (
          input.version !== undefined &&
          (anterior?.version ?? null) !== input.version
        )
          throw new ConflictException(
            'La jornada cambió en otra sesión. Recarga antes de guardar.',
          );
        const datos = {
          ...anterior,
          ...Object.fromEntries(
            Object.entries(input).filter(([, v]) => v !== undefined),
          ),
        };
        const valores = {
          horaInicio: hora(datos.horaInicio),
          horaFin: hora(datos.horaFin),
          monitorista: textoLimpio(datos.monitorista, 200),
          acompanante: textoLimpio(datos.acompanante, 200),
          evacuacion: datos.evacuacion === true,
          evacuacionHora: hora(datos.evacuacionHora),
          comunicadoA: textoLimpio(datos.comunicadoA, 200),
          comunicacionHora: hora(datos.comunicacionHora),
          observaciones: textoLimpio(datos.observaciones, 2000),
          estado,
          version: (anterior?.version ?? 0) + 1,
          cerradoEn: estado === 'cerrada' ? sql`now()` : null,
        };
        if (
          valores.horaInicio &&
          valores.horaFin &&
          valores.horaInicio > valores.horaFin
        )
          throw new BadRequestException(
            'La hora de inicio no puede ser posterior a la hora de fin.',
          );
        // HU-19 (SIG:OBS-04): sin lecturas ese día no hay tarjeta que muestre el
        // registro, así que tampoco se acepta como borrador.
        const [lectura] = await tx
          .select({ id: gasLecturas.id })
          .from(gasLecturas)
          .where(
            and(
              eq(gasLecturas.programaId, programaId),
              eq(gasLecturas.equipo, equipo),
              eq(gasLecturas.esPrueba, false),
              sql`${gasLecturas.fechaLocal} >= ${input.fecha}::date AND ${gasLecturas.fechaLocal} < ${input.fecha}::date + interval '1 day'`,
            ),
          )
          .limit(1);
        if (!lectura)
          throw new BadRequestException(
            'El equipo no tiene lecturas ese día: no hay jornada que declarar.',
          );
        if (estado === 'cerrada') {
          if (!valores.monitorista)
            throw new BadRequestException(
              'Indica el trabajador que llevó el detector: sin él la jornada no identifica a nadie.',
            );
          if (!valores.horaInicio || !valores.horaFin)
            throw new BadRequestException(
              'Indica la hora de inicio y fin para cerrar la jornada.',
            );
          if (valores.evacuacion && !valores.comunicadoA)
            throw new BadRequestException(
              'Indica a quién se comunicó la evacuación.',
            );
          if (
            valores.evacuacion &&
            (!valores.evacuacionHora || !valores.comunicacionHora)
          )
            throw new BadRequestException(
              'Indica la hora de evacuación y la hora de la comunicación.',
            );
          const { alarmas, truncado } = await this.episodiosAlarma(
            programaId,
            equipo,
            sql`l.programa_id = ${programaId} AND l.equipo = ${equipo} AND NOT l.es_prueba`,
            sql`WHERE a.inicio::date = ${input.fecha}::date`,
            tx,
          );
          if (truncado)
            throw new BadRequestException(
              'Hay demasiadas alarmas para validar el cierre completo.',
            );
          const desorden = desordenEvacuacion(valores, alarmas);
          if (desorden) throw new BadRequestException(desorden);
          if (alarmas.some((a) => a.nivel === 'alta') && !valores.evacuacion)
            throw new BadRequestException(
              'Registra la evacuación y su comunicación: la jornada tiene alarma alta.',
            );
          if (alarmas.some((a) => !a.justificacion?.trim()))
            throw new BadRequestException(
              'Justifica todas las alarmas de todos los gases antes de cerrar la jornada.',
            );
        }
        const [fila] = await tx
          .insert(gasRegistroSeguridad)
          .values({
            programaId,
            equipo,
            fecha: input.fecha,
            ...valores,
            creadoPor: usuarioId,
          })
          .onConflictDoUpdate({
            target: [
              gasRegistroSeguridad.programaId,
              gasRegistroSeguridad.equipo,
              gasRegistroSeguridad.fecha,
            ],
            set: {
              ...valores,
              creadoPor: usuarioId,
              updatedAt: sql`clock_timestamp()`,
            },
          })
          .returning();
        return mapRegistroSeguridad(fila);
      })
      .catch((error: unknown) => {
        const causa = error as { code?: string; cause?: { code?: string } };
        if (
          ['55P03', '40P01', '57014'].includes(
            causa.code ?? causa.cause?.code ?? '',
          )
        )
          throw new ConflictException(
            'Hay otra operación sobre los datos. Reintenta guardar la jornada.',
          );
        throw error;
      });
  }
}
