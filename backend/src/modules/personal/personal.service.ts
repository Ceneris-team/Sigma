import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, max, ne, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { emos, emosStaging, emosSyncLog, alertasEmo } from '../../db/schema/emos';
import { sedesMineras, proyectos, proyectoPersonal, clientes } from '../../db/schema/proyectos';
import { jornadasCampo, ajustesDescanso, ausencias } from '../../db/schema/personal';
import { DB } from '../../db/tokens';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';
import type { QueryPersonalDto } from './dto/query-personal.dto';
import type { CreateJornadaCampoDto } from './dto/create-jornada-campo.dto';
import type { CreateAjusteDescansoDto } from './dto/create-ajuste-descanso.dto';
import type { QueryDisponibilidadPeriodoDto } from './dto/query-disponibilidad-periodo.dto';
import {
  calcularPeriodoDescansoProyectado,
  etiquetaTipoAusencia,
  fechasSolapan,
} from './personal-disponibilidad.util';

export type CategoriaDisponibilidadPeriodo = 'disponible' | 'advertencia' | 'no_disponible';

export interface PersonalDisponibilidadPeriodoItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  sedeNombre: string | null;
  disponibilidadActual: string;
  categoria: CategoriaDisponibilidadPeriodo;
  disponibleEnPeriodo: boolean;
  motivos: string[];
  ausenciasEnPeriodo: Array<{
    tipo: string;
    estado: string;
    fechaInicio: string;
    fechaFin: string;
  }>;
  descansoProyectado: { fechaInicio: string; fechaFin: string } | null;
  proyectosSolapados: Array<{ proyectoId: string; nombre: string; fechaInicio: string; fechaFin: string }>;
}

// ── Tipos exportados ──────────────────────────────────────────────────────────

export type EstadoEmo = 'vigente' | 'por_vencer' | 'vencido' | 'sin_emo';

export interface EmoPersonalItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  emoId: string | null;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
  estadoEmo: EstadoEmo;
  diasParaVencer: number | null;
  restricciones: string | null;
  vigente: boolean;
}

export interface EmosResumen {
  totalPersonal: number;
  aptosCampo: number;
  porVencer: number;
  vencidos: number;
  sinEmo: number;
  ultimaSincronizacion: string | null;
}

// ── Tipos internos ────────────────────────────────────────────────────────────

type PersonalRow = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
};

type EmoRow = {
  id: string;
  personalId: string;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
  restricciones: string | null;
  vigente: boolean;
};

// ── Servicio ──────────────────────────────────────────────────────────────────

@Injectable()
export class PersonalService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly cenerisDbService: CenerisDbService,
  ) { }

  // ── Disponibilidad (SM-81 / SM-83) ─────────────────────────────────────────

  /**
   * Retorna el listado de personal activo con filtros opcionales.
   * SM-81 / SM-83: solo devuelve personal con activo = true.
   */
  async findAll(query: QueryPersonalDto) {
    const soloInactivos = query.soloInactivos === 'true';
    const conditions = [eq(personal.activo, !soloInactivos)];

    if (!soloInactivos && query.disponibilidad) {
      conditions.push(eq(personal.disponibilidad, query.disponibilidad));
    }

    if (query.sedeId) {
      conditions.push(eq(personal.sedeId, query.sedeId));
    }

    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        fechaRetornoEstimada: personal.fechaRetornoEstimada,
        activo: personal.activo,
        // Sede
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        proyectoFechaInicio: proyectos.fechaInicio,
        proyectoFechaFin: proyectos.fechaFin,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .leftJoin(
        proyectoPersonal,
        and(
          eq(proyectoPersonal.personalId, personal.id),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .leftJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(and(...conditions))
      .orderBy(personal.apellidos, personal.nombres);

    // Un trabajador con varias asignaciones activas generaba filas duplicadas (mismo id).
    const vistos = new Set<string>();
    return rows.filter((row) => {
      if (vistos.has(row.id)) return false;
      vistos.add(row.id);
      return true;
    });
  }

  /** Retorna un resumen con conteo por estado de disponibilidad e inactivos */
  async getResumen() {
    const [activos, [inactivosRow]] = await Promise.all([
      this.db
        .select({ disponibilidad: personal.disponibilidad })
        .from(personal)
        .where(eq(personal.activo, true)),
      this.db
        .select({ count: sql<number>`cast(count(*) as int)` })
        .from(personal)
        .where(eq(personal.activo, false)),
    ]);

    const conteo: Record<string, number> = {};
    for (const p of activos) {
      conteo[p.disponibilidad] = (conteo[p.disponibilidad] ?? 0) + 1;
    }

    return {
      total: activos.length,
      porEstado: conteo,
      inactivo: inactivosRow?.count ?? 0,
    };
  }

// ── Búsqueda para autocompletado en fichas ─────────────────────────────────

  /**
   * Busca un trabajador exacto por DNI para autocompletar la ficha.
   */
  async buscarPorDni(dni: string) {
    const [row] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        disponibilidad: personal.disponibilidad,
        activo: personal.activo,
        // Sede
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(eq(personal.dni, dni))
      .limit(1);

    if (!row) return null;

    const [asignacion] = await this.db
      .select({
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
      })
      .from(proyectoPersonal)
      .leftJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, row.id),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .limit(1);

    return { ...row, ...asignacion };
  }

  /**
   * Búsqueda libre por nombre, apellido o DNI.
   * Devuelve hasta 20 resultados para el autocomplete del frontend.
   */
  async buscar(query: string) {
    const term = `%${query}%`;
    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        disponibilidad: personal.disponibilidad,
        activo: personal.activo,
        // Sede
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(
        sql`(${personal.dni} ILIKE ${term} OR ${personal.nombres} ILIKE ${term} OR ${personal.apellidos} ILIKE ${term}) AND ${personal.activo} = true`,
      )
      .orderBy(personal.apellidos, personal.nombres)
      .limit(20);

    return rows;
  }

  /**
   * Planificación: disponibilidad del personal en un rango de fechas
   * (ausencias, descanso proyectado, asignaciones a proyectos).
   */
  async consultarDisponibilidadPeriodo(dto: QueryDisponibilidadPeriodoDto) {
    const { desde, hasta, sedeId, soloDisponibles } = dto;

    if (hasta < desde) {
      throw new BadRequestException(
        'La fecha hasta no puede ser anterior a la fecha desde.',
      );
    }

    const condiciones = [eq(personal.activo, true)];
    if (sedeId) condiciones.push(eq(personal.sedeId, sedeId));

    const trabajadores = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        fechaRetornoEstimada: personal.fechaRetornoEstimada,
        sedeNombre: sedesMineras.nombre,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(and(...condiciones))
      .orderBy(personal.apellidos, personal.nombres);

    if (trabajadores.length === 0) {
      return {
        periodo: { desde, hasta },
        resumen: { total: 0, disponibles: 0, conAdvertencia: 0, noDisponibles: 0 },
        data: [] as PersonalDisponibilidadPeriodoItem[],
      };
    }

    const ids = trabajadores.map((t) => t.id);

    const ausenciasPeriodo = await this.db
      .select({
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        estado: ausencias.estado,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        motivo: ausencias.motivo,
      })
      .from(ausencias)
      .where(
        and(
          inArray(ausencias.personalId, ids),
          ne(ausencias.estado, 'rechazada'),
          lte(ausencias.fechaInicio, hasta),
          gte(ausencias.fechaFin, desde),
        ),
      );

    const ausenciasPorPersonal = new Map<string, typeof ausenciasPeriodo>();
    for (const a of ausenciasPeriodo) {
      const lista = ausenciasPorPersonal.get(a.personalId) ?? [];
      lista.push(a);
      ausenciasPorPersonal.set(a.personalId, lista);
    }

    const asignacionesPeriodo = await this.db
      .select({
        personalId: proyectoPersonal.personalId,
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          inArray(proyectoPersonal.personalId, ids),
          isNull(proyectoPersonal.fechaDesasignacion),
          inArray(proyectos.estado, ['activo', 'en_planificacion', 'reprogramado']),
          lte(proyectos.fechaInicio, hasta),
          gte(proyectos.fechaFin, desde),
        ),
      );

    const proyectosPorPersonal = new Map<
      string,
      Array<{
        proyectoId: string;
        nombre: string;
        fechaInicio: string;
        fechaFin: string;
      }>
    >();
    for (const a of asignacionesPeriodo) {
      const lista = proyectosPorPersonal.get(a.personalId) ?? [];
      lista.push({
        proyectoId: a.proyectoId,
        nombre: a.proyectoNombre,
        fechaInicio: a.fechaInicio,
        fechaFin: a.fechaFin,
      });
      proyectosPorPersonal.set(a.personalId, lista);
    }

    const ultimasJornadas = await this.db
      .select({
        personalId: jornadasCampo.personalId,
        maxFecha: max(jornadasCampo.fecha),
      })
      .from(jornadasCampo)
      .where(inArray(jornadasCampo.personalId, ids))
      .groupBy(jornadasCampo.personalId);

    const ultimaJornadaMap = new Map(
      ultimasJornadas.map((r) => [r.personalId, r.maxFecha as string | null]),
    );

    const data: PersonalDisponibilidadPeriodoItem[] = [];

    for (const t of trabajadores) {
      const motivos: string[] = [];
      let categoria: CategoriaDisponibilidadPeriodo = 'disponible';

      const ausenciasDel = (ausenciasPorPersonal.get(t.id) ?? []).map((a) => ({
        tipo: a.tipo,
        estado: a.estado,
        fechaInicio: a.fechaInicio,
        fechaFin: a.fechaFin,
      }));

      for (const a of ausenciasDel) {
        const label = etiquetaTipoAusencia(a.tipo);
        const rango = `${a.fechaInicio} – ${a.fechaFin}`;
        if (a.estado === 'aprobada' || a.estado === 'aprobado_lider') {
          categoria = 'no_disponible';
          motivos.push(`${label} aprobada (${rango})`);
        } else if (categoria !== 'no_disponible') {
          categoria = 'advertencia';
          const est =
            a.estado === 'pendiente_rrhh' ? 'pendiente RRHH' : 'pendiente';
          motivos.push(`${label} ${est} (${rango})`);
        }
      }

      const diasAcum = parseFloat(t.diasDescansoAcumulados ?? '0');
      const descansoProyectado = calcularPeriodoDescansoProyectado(
        ultimaJornadaMap.get(t.id) ?? null,
        diasAcum,
      );

      if (
        descansoProyectado &&
        fechasSolapan(
          descansoProyectado.fechaInicio,
          descansoProyectado.fechaFin,
          desde,
          hasta,
        )
      ) {
        if (categoria === 'disponible') categoria = 'advertencia';
        motivos.push(
          `Descanso proyectado (${descansoProyectado.fechaInicio} – ${descansoProyectado.fechaFin})`,
        );
      }

      if (
        t.disponibilidad === 'descanso' &&
        categoria === 'disponible' &&
        !descansoProyectado
      ) {
        categoria = 'advertencia';
        motivos.push('Estado actual: en descanso (régimen)');
      }

      if (
        t.disponibilidad === 'vacaciones' &&
        t.fechaRetornoEstimada &&
        fechasSolapan(desde, hasta, desde, t.fechaRetornoEstimada)
      ) {
        if (categoria === 'disponible') categoria = 'advertencia';
        motivos.push(`Vacaciones vigentes (retorno estimado ${t.fechaRetornoEstimada})`);
      }

      if (t.disponibilidad === 'ausente' && categoria === 'disponible') {
        categoria = 'advertencia';
        motivos.push('Estado actual: ausente');
      }

      const proyectosSolapados = proyectosPorPersonal.get(t.id) ?? [];
      for (const p of proyectosSolapados) {
        if (categoria === 'disponible') categoria = 'advertencia';
        motivos.push(
          `Asignado a ${p.nombre} (${p.fechaInicio} – ${p.fechaFin})`,
        );
      }

      const disponibleEnPeriodo = categoria === 'disponible';

      if (soloDisponibles === 'true' && !disponibleEnPeriodo) continue;

      data.push({
        personalId: t.id,
        nombres: t.nombres,
        apellidos: t.apellidos,
        dni: t.dni,
        cargo: t.cargo,
        sedeNombre: t.sedeNombre,
        disponibilidadActual: t.disponibilidad,
        categoria,
        disponibleEnPeriodo,
        motivos,
        ausenciasEnPeriodo: ausenciasDel,
        descansoProyectado,
        proyectosSolapados,
      });
    }

    const resumen = {
      total: data.length,
      disponibles: data.filter((d) => d.categoria === 'disponible').length,
      conAdvertencia: data.filter((d) => d.categoria === 'advertencia').length,
      noDisponibles: data.filter((d) => d.categoria === 'no_disponible').length,
    };

    return { periodo: { desde, hasta }, resumen, data };
  }

  // ── EMOs ──────────────────────────────────────────────────────────────────

  calcularEstadoEmo(fechaVencimiento: string | null): EstadoEmo {
    if (!fechaVencimiento) return 'sin_emo';

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(fechaVencimiento + 'T00:00:00');
    const diffMs = vencimiento.getTime() - hoy.getTime();
    const diffDias = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffDias < 0) return 'vencido';
    if (diffDias <= 30) return 'por_vencer';
    return 'vigente';
  }

  protected calcularDiasParaVencer(fechaVencimiento: string | null): number | null {
    if (!fechaVencimiento) return null;

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(fechaVencimiento + 'T00:00:00');
    const diffMs = vencimiento.getTime() - hoy.getTime();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  protected async fetchPersonalActivo(): Promise<PersonalRow[]> {
    return this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);
  }

  protected async fetchUltimosEmos(): Promise<EmoRow[]> {
    return this.db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .orderBy(emos.personalId, desc(emos.fechaVencimiento));
  }

  protected async fetchUltimaSincronizacion(): Promise<string | null> {
    const [ultimo] = await this.db
      .select({ finalizadoEn: emosSyncLog.finalizadoEn })
      .from(emosSyncLog)
      .where(isNotNull(emosSyncLog.finalizadoEn))
      .orderBy(desc(emosSyncLog.finalizadoEn))
      .limit(1);

    return ultimo?.finalizadoEn ?? null;
  }

  private buildLatestEmoMap(emosList: EmoRow[]): Map<string, EmoRow> {
    const map = new Map<string, EmoRow>();
    for (const emo of emosList) {
      if (!map.has(emo.personalId)) {
        map.set(emo.personalId, emo);
      }
    }
    return map;
  }

  private buildItem(p: PersonalRow, emo?: EmoRow | null): EmoPersonalItem {
    const fechaVencimiento = emo?.fechaVencimiento ?? null;
    const estadoEmo = this.calcularEstadoEmo(fechaVencimiento);

    return {
      personalId: p.id,
      nombres: p.nombres,
      apellidos: p.apellidos,
      dni: p.dni,
      cargo: p.cargo,
      emoId: emo?.id ?? null,
      fechaEmision: emo?.fechaEmision ?? null,
      fechaVencimiento,
      estadoAptitud: emo?.estadoAptitud ?? null,
      estadoEmo,
      diasParaVencer: this.calcularDiasParaVencer(fechaVencimiento),
      restricciones: emo?.restricciones ?? null,
      vigente: emo?.vigente ?? false,
    };
  }

  async getEmosPersonal(): Promise<EmoPersonalItem[]> {
    console.log('[SIGMA:Personal] Consultando EMOs del personal activo');

    const [personalList, emosList] = await Promise.all([
      this.fetchPersonalActivo(),
      this.fetchUltimosEmos(),
    ]);

    const latestEmoMap = this.buildLatestEmoMap(emosList);
    return personalList.map((p) => this.buildItem(p, latestEmoMap.get(p.id)));
  }

  async getEmoPersonal(id: string): Promise<EmoPersonalItem> {
    console.log(`[SIGMA:Personal] Consultando EMO del trabajador ${id}`);

    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) {
      throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);
    }

    const [ultimoEmo] = await this.db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .where(eq(emos.personalId, id))
      .orderBy(desc(emos.fechaVencimiento))
      .limit(1);

    return this.buildItem(persona, ultimoEmo ?? null);
  }

  async getEmosPorPersonal(id: string) {
    console.log(`[SIGMA:Personal] Consultando historial de EMOs del trabajador ${id}`);

    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) {
      throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);
    }

    // Traer historial completo desde Ceneris (incluye proyecto)
    const emosCeneris = await this.cenerisDbService.getHistorialEmosPorDni(persona.dni);

    // Mapear al formato que espera el frontend
    const emosList = emosCeneris
      .filter((c) => c.emoId !== null) // solo EMOs reales (no trabajadores sin EMO)
      .map((c) => ({
        id: c.emoId!,
        personalId: id,
        fechaEmision: c.fechaRealizacion ? new Date(c.fechaRealizacion).toISOString().split('T')[0] : null,
        fechaVencimiento: c.fechaVencimiento ? new Date(c.fechaVencimiento).toISOString().split('T')[0] : null,
        estadoAptitud: c.aptitud ?? null,
        restricciones: c.restriccion ?? null,
        vigente: false, // se determina después
        fuenteOrigen: 'sistema_externo' as const,
        refExternaId: c.emoId!,
        datosClinicosJson: {
          proyectoNombre: c.subproyectoCodigo ?? c.proyectoNombre ?? null,
          tipoEmo: c.tipoEmo ?? null,
        },
        createdAt: new Date().toISOString(),
      }));

    // Marcar el más reciente (por fecha_vencimiento) como vigente
    if (emosList.length > 0) {
      const conVencimiento = emosList.filter((e) => e.fechaVencimiento !== null);
      if (conVencimiento.length > 0) {
        conVencimiento.sort((a, b) => (new Date(b.fechaVencimiento!) > new Date(a.fechaVencimiento!) ? 1 : -1));
        conVencimiento[0].vigente = true;
      } else {
        // Si ninguno tiene vencimiento, marcar el primero (más reciente)
        emosList[0].vigente = true;
      }
    }

    return {
      personal: persona,
      emos: emosList,
    };
  }

  async getEmosResumen(): Promise<EmosResumen> {
    console.log('[SIGMA:Personal] Generando resumen de EMOs');

    const [items, ultimaSincronizacion] = await Promise.all([
      this.getEmosPersonal(),
      this.fetchUltimaSincronizacion(),
    ]);

    return {
      totalPersonal: items.length,
      aptosCampo: items.filter(
        (i) =>
          (i.estadoAptitud === 'apto' || i.estadoAptitud === 'apto_con_restricciones') &&
          i.estadoEmo === 'vigente',
      ).length,
      porVencer: items.filter((i) => i.estadoEmo === 'por_vencer').length,
      vencidos: items.filter((i) => i.estadoEmo === 'vencido').length,
      sinEmo: items.filter((i) => i.estadoEmo === 'sin_emo').length,
      ultimaSincronizacion,
    };
  }

  // ── Alertas de vencimiento EMO (HU-11) ────────────────────────────────────

  async getAlertas() {
    console.log('[SIGMA:Personal] Consultando alertas de vencimiento');

    return this.db
      .select({
        alertaId: alertasEmo.id,
        tipoEntidad: alertasEmo.tipoEntidad,
        entidadId: alertasEmo.entidadId,
        diasAnticipacion: alertasEmo.diasAnticipacion,
        enviadaEn: alertasEmo.enviadaEn,
        leida: alertasEmo.leida,
        createdAt: alertasEmo.createdAt,
        personalId: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
      })
      .from(alertasEmo)
      .innerJoin(personal, eq(alertasEmo.personalId, personal.id))
      .innerJoin(emos, eq(alertasEmo.entidadId, emos.id))
      .orderBy(desc(alertasEmo.createdAt));
  }

  // ── HU-09 SM-143: Jornadas de campo y saldo de descanso ──────────────────

  async registrarJornadaCampo(dto: CreateJornadaCampoDto, usuarioId: string | null) {
    const [trabajador] = await this.db
      .select({ id: personal.id, activo: personal.activo })
      .from(personal)
      .where(and(eq(personal.id, dto.personalId), eq(personal.activo, true)))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Personal con ID ${dto.personalId} no encontrado o inactivo.`);
    }

    const [proyecto] = await this.db
      .select({ id: proyectos.id, fechaInicio: proyectos.fechaInicio, fechaFin: proyectos.fechaFin })
      .from(proyectos)
      .where(eq(proyectos.id, dto.proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con ID ${dto.proyectoId} no encontrado.`);
    }

    if (dto.fecha < proyecto.fechaInicio || dto.fecha > proyecto.fechaFin) {
      throw new BadRequestException(
        `La fecha ${dto.fecha} está fuera del rango del proyecto (${proyecto.fechaInicio} – ${proyecto.fechaFin}).`,
      );
    }

    const [jornada] = await this.db
      .insert(jornadasCampo)
      .values({
        personalId: dto.personalId,
        proyectoId: dto.proyectoId,
        fecha: dto.fecha,
        horasJornada: dto.horasJornada ?? 12,
        generaDescanso: dto.generaDescanso ?? true,
        notas: dto.notas ?? null,
        registradoPor: usuarioId,
      })
      .onConflictDoUpdate({
        target: [jornadasCampo.personalId, jornadasCampo.fecha],
        set: {
          horasJornada: dto.horasJornada ?? 12,
          generaDescanso: dto.generaDescanso ?? true,
          notas: dto.notas ?? null,
        },
      })
      .returning();

    return { data: jornada, message: 'Jornada registrada correctamente' };
  }

  async limpiarJornadasProyecto(personalId: string, proyectoId: string): Promise<{ eliminadas: number }> {
    const result = await this.db
      .delete(jornadasCampo)
      .where(and(
        eq(jornadasCampo.personalId, personalId),
        eq(jornadasCampo.proyectoId, proyectoId),
      ))
      .returning({ id: jornadasCampo.id });

    return { eliminadas: result.length };
  }

  async registrarAjusteDescanso(dto: CreateAjusteDescansoDto, usuarioId: string | null) {
    if (!usuarioId) {
      throw new BadRequestException('Se requiere autenticación para registrar ajustes de descanso.');
    }

    const [trabajador] = await this.db
      .select({ id: personal.id, diasDescansoAcumulados: personal.diasDescansoAcumulados })
      .from(personal)
      .where(eq(personal.id, dto.personalId))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Personal con ID ${dto.personalId} no encontrado.`);
    }

    const saldoActual = parseFloat(trabajador.diasDescansoAcumulados ?? '0');
    const nuevoSaldo = saldoActual + dto.delta;

    if (nuevoSaldo < 0) {
      throw new BadRequestException(
        `El ajuste dejaría el saldo en ${nuevoSaldo.toFixed(1)} días, lo cual no es válido. Saldo actual: ${saldoActual}.`,
      );
    }

    const result = await this.db.transaction(async (tx) => {
      const [ajuste] = await tx
        .insert(ajustesDescanso)
        .values({
          personalId: dto.personalId,
          diasAjuste: dto.delta.toFixed(1),
          motivo: dto.motivo,
          registradoPor: usuarioId,
        })
        .returning();

      await tx
        .update(personal)
        .set({
          diasDescansoAcumulados: nuevoSaldo.toFixed(1),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(personal.id, dto.personalId));

      return ajuste;
    });

    return { data: result, message: 'Ajuste registrado con trazabilidad de auditoría' };
  }

  async getJornadasPorPersonal(personalId: string) {
    const [trabajador] = await this.db
      .select({ id: personal.id })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Personal con ID ${personalId} no encontrado.`);
    }

    const jornadas = await this.db
      .select({
        id: jornadasCampo.id,
        fecha: jornadasCampo.fecha,
        horasJornada: jornadasCampo.horasJornada,
        generaDescanso: jornadasCampo.generaDescanso,
        notas: jornadasCampo.notas,
        registradoPor: jornadasCampo.registradoPor,
        createdAt: jornadasCampo.createdAt,
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
      })
      .from(jornadasCampo)
      .leftJoin(proyectos, eq(jornadasCampo.proyectoId, proyectos.id))
      .where(eq(jornadasCampo.personalId, personalId))
      .orderBy(desc(jornadasCampo.fecha));

    return { data: jornadas };
  }

  async getSaldoDescanso(personalId: string) {
    const [trabajador] = await this.db
      .select({ id: personal.id, diasDescansoAcumulados: personal.diasDescansoAcumulados })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Personal con ID ${personalId} no encontrado.`);
    }

    const diasAcumulados = parseFloat(trabajador.diasDescansoAcumulados ?? '0');

    const [ultimaJornada] = await this.db
      .select({ maxFecha: max(jornadasCampo.fecha) })
      .from(jornadasCampo)
      .where(eq(jornadasCampo.personalId, personalId));

    const [totalRow] = await this.db
      .select({ count: sql<number>`cast(count(*) as int)` })
      .from(jornadasCampo)
      .where(eq(jornadasCampo.personalId, personalId));

    const ajustes = await this.db
      .select({
        id: ajustesDescanso.id,
        diasAjuste: ajustesDescanso.diasAjuste,
        motivo: ajustesDescanso.motivo,
        registradoPor: ajustesDescanso.registradoPor,
        createdAt: ajustesDescanso.createdAt,
      })
      .from(ajustesDescanso)
      .where(eq(ajustesDescanso.personalId, personalId))
      .orderBy(desc(ajustesDescanso.createdAt));

    let periodoProyectado: { fechaInicio: string; fechaFin: string } | null = null;

    if (ultimaJornada.maxFecha && diasAcumulados > 0) {
      const fechaUltima = new Date(ultimaJornada.maxFecha + 'T00:00:00');
      const fechaInicio = new Date(fechaUltima);
      fechaInicio.setDate(fechaInicio.getDate() + 1);

      const fechaFin = new Date(fechaInicio);
      fechaFin.setDate(fechaFin.getDate() + Math.ceil(diasAcumulados) - 1);

      const toISO = (d: Date) => d.toISOString().split('T')[0];
      periodoProyectado = { fechaInicio: toISO(fechaInicio), fechaFin: toISO(fechaFin) };
    }

    return {
      data: {
        diasAcumulados,
        periodoProyectado,
        totalJornadas: totalRow?.count ?? 0,
        ajustes,
      },
    };
  }

  // ── Detalle completo de un trabajador (para modal/drawer) ─────────────────

  async findOne(id: string) {
    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        saldoVacaciones: personal.saldoVacaciones,
        fechaRetornoEstimada: personal.fechaRetornoEstimada,
        activo: personal.activo,
        createdAt: personal.createdAt,
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);

    const [ultimoEmo] = await this.db
      .select({
        emoId: emos.id,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .where(eq(emos.personalId, id))
      .orderBy(desc(emos.fechaVencimiento))
      .limit(1);

    const [asignacion] = await this.db
      .select({
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        proyectoEstado: proyectos.estado,
        proyectoFechaInicio: proyectos.fechaInicio,
        proyectoFechaFin: proyectos.fechaFin,
        tipoServicio: proyectos.tipoServicio,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
        fechaAsignacion: proyectoPersonal.fechaAsignacion,
        clienteNombre: clientes.razonSocial,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .leftJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .where(and(
        eq(proyectoPersonal.personalId, id),
        isNull(proyectoPersonal.fechaDesasignacion),
      ))
      .limit(1);

    const emo = ultimoEmo
      ? {
          ...ultimoEmo,
          estadoEmo: this.calcularEstadoEmo(ultimoEmo.fechaVencimiento),
          diasParaVencer: this.calcularDiasParaVencer(ultimoEmo.fechaVencimiento),
        }
      : null;

    return {
      ...persona,
      emo,
      proyecto: asignacion ?? null,
    };
  }
}
