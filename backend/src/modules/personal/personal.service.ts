import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, max, ne, or, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { personal, roles, usuarios } from '../../db/schema/auth';
import { emos, emosStaging, emosSyncLog, alertasEmo } from '../../db/schema/emos';
import { sedesMineras, proyectos, proyectoPersonal, clientes, programas } from '../../db/schema/proyectos';
import { codigoProgramaEfectivo, programaActual, programaIdParaNuevo } from '../../common/programa-contexto';
import { jornadasCampo, ajustesDescanso, ausencias } from '../../db/schema/personal';
import { DB } from '../../db/tokens';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';
import type { QueryPersonalDto } from './dto/query-personal.dto';
import type { CreateJornadaCampoDto } from './dto/create-jornada-campo.dto';
import type { CreateAjusteDescansoDto } from './dto/create-ajuste-descanso.dto';
import type { QueryDisponibilidadPeriodoDto } from './dto/query-disponibilidad-periodo.dto';
import type { CrearPersonalCerroVerdeDto } from './dto/crear-personal-cerro-verde.dto';
import type { CrearPersonalDto } from './dto/crear-personal.dto';
import {
  calcularPeriodoDescansoProyectado,
  etiquetaTipoAusencia,
  fechasSolapan,
} from './personal-disponibilidad.util';
import { parsearExcelPersonal, parseNombresCompletos, parseFechaIngresoDb } from './personal-excel.parser';
import type { FilaPersonalExcel } from './personal-excel.parser';
import { normalizarAreaPersonal } from './personal-areas.constants';
import { ROL_FRONTEND_A_DB, rolDbAFrontend } from '../usuarios/usuarios.constants';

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
   *
   * Cada fila trae también la cuenta del panel enlazada (`usuarios.personal_id`),
   * si la hay: es lo que permite separar en la UI a los monitoristas —dados de
   * alta como usuarios— del resto de la planilla, que entra por Excel.
   */
  async findAll(
    query: QueryPersonalDto,
    actor?: { programaId: string | null; programaCodigo: string | null } | null,
  ) {
    const soloInactivos = query.soloInactivos === 'true';
    const conditions = [eq(personal.activo, !soloInactivos)];

    if (!soloInactivos && query.disponibilidad) {
      conditions.push(eq(personal.disponibilidad, query.disponibilidad));
    }

    // Muro por programa: cada espacio ve solo su personal. El personal histórico
    // de San Martín tiene `programa_origen_id` en null, así que ese null cuenta
    // como San Martín. El owner (programaId null) no entra aquí y los ve todos,
    // salvo que tenga abierto un entorno demo (header X-Programa): ahí solo ve
    // la isla del demo. Fuera de un demo, el personal de los demos nunca se lista.
    const demo = programaActual();
    const programaMuro = actor?.programaId ?? (demo?.esDemo ? demo.id : null);
    if (programaMuro) {
      const smId = await this._obtenerProgramaIdPorCodigo('SM');
      conditions.push(
        smId
          ? sql`coalesce(${personal.programaOrigenId}, ${smId}) = ${programaMuro}`
          : eq(personal.programaOrigenId, programaMuro),
      );
    } else {
      conditions.push(
        sql`(${personal.programaOrigenId} IS NULL OR ${personal.programaOrigenId} NOT IN (SELECT id FROM programas WHERE es_demo = TRUE))`,
      );
    }

    if (query.sedeId) {
      conditions.push(
        or(
          eq(personal.sedeId, query.sedeId),
          eq(proyectos.sedeMineraId, query.sedeId),
        )!,
      );
    }

    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        nombresCompletos: personal.nombresCompletos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        codSap: personal.codSap,
        fechaIngreso: personal.fechaIngreso,
        subAreaNombre: personal.subAreaNombre,
        guardiaSap: personal.guardiaSap,
        frente: personal.frente,
        proyectoRrhh: personal.proyectoRrhh,
        turno: personal.turno,
        grupo: personal.grupo,
        grupo2: personal.grupo2,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        fechaRetornoEstimada: personal.fechaRetornoEstimada,
        activo: personal.activo,
        // Sede
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
        proyectoSedeMineraId: proyectos.sedeMineraId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        proyectoFechaInicio: proyectos.fechaInicio,
        proyectoFechaFin: proyectos.fechaFin,
        // Cuenta del panel enlazada (0 o 1: `usuarios.personal_id` es único).
        usuarioId: usuarios.id,
        usuarioEmail: usuarios.email,
        usuarioRolDb: roles.nombre,
        usuarioCreadoEn: usuarios.createdAt,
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
      .leftJoin(usuarios, eq(usuarios.personalId, personal.id))
      .leftJoin(roles, eq(usuarios.rolId, roles.id))
      .where(and(...conditions))
      .orderBy(personal.apellidos, personal.nombres);

    // Un trabajador con varias asignaciones activas generaba filas duplicadas (mismo id).
    // Cuando se filtra por sede, preferimos la fila cuyo proyecto pertenece a esa sede
    // para que el proyecto mostrado sea el que motivó el match.
    const vistos = new Map<string, typeof rows[number]>();
    for (const row of rows) {
      const existente = vistos.get(row.id);
      if (!existente) {
        vistos.set(row.id, row);
        continue;
      }
      if (
        query.sedeId &&
        existente.proyectoSedeMineraId !== query.sedeId &&
        row.proyectoSedeMineraId === query.sedeId
      ) {
        vistos.set(row.id, row);
      }
    }
    return Array.from(vistos.values(), ({ usuarioRolDb, ...row }) => ({
      ...row,
      // El nombre en BD ('lider_proyecto') no es el que usa el frontend ('lider').
      usuarioRol: usuarioRolDb ? rolDbAFrontend(usuarioRolDb) : null,
    }));
  }

  /** Perfil de trabajador por DNI (cargo, área, sede asignada al personal). */
  async findByDni(dni: string) {
    const norm = dni.trim().toUpperCase();
    if (!norm) {
      throw new BadRequestException('El DNI es obligatorio.');
    }

    const [row] = await this.db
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
      .where(sql`upper(trim(${personal.dni})) = ${norm}`)
      .limit(1);

    if (!row) {
      throw new NotFoundException(`No se encontró trabajador con DNI ${dni.trim()}.`);
    }

    return row;
  }

  /**
   * Monitoristas dados de alta en el panel del espacio, para el apartado
   * "Monitoristas" de Ver personal. Se filtra por rol: gabinete, líderes y
   * administradores tienen cuenta pero no son personal de campo, así que no
   * pintan en este listado.
   *
   * `programaCodigo` (SM, CV…) acota al espacio que pregunta, igual que hace el
   * panel de Usuarios permitidos. Sin él salían mezcladas cuentas de otros
   * programas, que aquí se veían pero en su panel de origen no.
   *
   * La fuente es `usuarios`, no `personal`: el enlace `usuarios.personal_id` es
   * reciente y las cuentas anteriores lo tienen en null, así que partir la
   * planilla por "tiene cuenta" dejaría fuera justamente a los monitoristas que
   * ya trabajan. Se enlaza la ficha cuando existe para poder mostrar DNI,
   * estado y proyecto; sin ficha, esos campos van en null y la UI lo señala,
   * que es la misma carencia que impide asignarlos a un proyecto.
   */
  async listarUsuariosPanel(programaCodigo?: string) {
    let programaId: string | undefined;
    if (programaCodigo?.trim()) {
      const [programa] = await this.db
        .select({ id: programas.id })
        .from(programas)
        .where(eq(programas.codigo, codigoProgramaEfectivo(programaCodigo)))
        .limit(1);
      // Un código inexistente devuelve lista vacía en vez de todos los usuarios:
      // mostrar de más es justo el fallo que este filtro viene a cerrar.
      if (!programa) return [];
      programaId = programa.id;
    }

    const filas = await this.db
      .select({
        usuarioId: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        email: usuarios.email,
        rolDb: roles.nombre,
        creadoEn: usuarios.createdAt,
        activo: usuarios.activo,
        personalId: usuarios.personalId,
        dni: personal.dni,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        personalActivo: personal.activo,
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        proyectoFechaInicio: proyectos.fechaInicio,
        proyectoFechaFin: proyectos.fechaFin,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .leftJoin(
        proyectoPersonal,
        and(
          eq(proyectoPersonal.personalId, personal.id),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .leftJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(roles.nombre, ROL_FRONTEND_A_DB.monitorista),
          programaId ? eq(usuarios.programaId, programaId) : undefined,
        ),
      )
      .orderBy(desc(usuarios.createdAt));

    // Varias asignaciones activas del mismo trabajador duplican la fila; se
    // conserva la primera, igual que en findAll.
    const vistos = new Map<string, (typeof filas)[number]>();
    for (const fila of filas) if (!vistos.has(fila.usuarioId)) vistos.set(fila.usuarioId, fila);

    return Array.from(vistos.values(), ({ rolDb, ...fila }) => ({
      ...fila,
      // 'lider_proyecto' en BD es 'lider' para el frontend.
      rol: rolDbAFrontend(rolDb),
      nombre: [fila.apellidos, fila.nombres]
        .map((s) => (s ?? '').replace(/^[,\s]+|[,\s]+$/g, '').trim())
        .filter(Boolean)
        .join(', '),
    }));
  }

  /** Proyectos ofrecidos en el selector de "Proyecto asignado" del apartado
   *  Monitoristas. Se excluyen los cerrados: asignar a uno terminado no tiene
   *  sentido y solo ensucia la lista. */
  async listarProyectosAsignables() {
    return this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(inArray(proyectos.estado, ['activo', 'en_planificacion', 'reprogramado']))
      .orderBy(desc(proyectos.fechaInicio));
  }

  /**
   * Asigna (o quita) el proyecto de un monitorista desde Ver personal. Un
   * monitorista está en un proyecto a la vez, así que se cierran las
   * asignaciones vigentes antes de abrir la nueva: dos activas dejarían la
   * columna mostrando una cualquiera de las dos.
   *
   * Escribe en `proyecto_personal`, que referencia `personal`: por eso la
   * cuenta necesita su ficha (el DNI del alta) para poder asignarse.
   */
  async asignarProyectoAMonitorista(
    usuarioId: string,
    proyectoId: string | null,
    asignadoPor: string | null,
  ) {
    const [cuenta] = await this.db
      .select({ personalId: usuarios.personalId })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    if (!cuenta) throw new NotFoundException('La cuenta indicada no existe.');
    if (!cuenta.personalId) {
      throw new BadRequestException(
        'Esta cuenta no tiene DNI registrado, así que no se le puede asignar un proyecto. ' +
          'Edítela en el panel del espacio y complete el DNI.',
      );
    }
    const personalId = cuenta.personalId;

    if (proyectoId) {
      const [proyecto] = await this.db
        .select({ id: proyectos.id })
        .from(proyectos)
        .where(eq(proyectos.id, proyectoId))
        .limit(1);
      if (!proyecto) throw new NotFoundException('El proyecto indicado no existe.');
    }

    const hoy = new Date().toISOString().slice(0, 10);
    await this.db
      .update(proyectoPersonal)
      .set({ fechaDesasignacion: hoy })
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          proyectoId ? ne(proyectoPersonal.proyectoId, proyectoId) : undefined,
        ),
      );

    if (proyectoId) {
      const [yaAsignado] = await this.db
        .select({ id: proyectoPersonal.id })
        .from(proyectoPersonal)
        .where(
          and(
            eq(proyectoPersonal.proyectoId, proyectoId),
            eq(proyectoPersonal.personalId, personalId),
            isNull(proyectoPersonal.fechaDesasignacion),
          ),
        )
        .limit(1);

      if (!yaAsignado) {
        await this.db.insert(proyectoPersonal).values({
          proyectoId,
          personalId,
          rolEnProyecto: 'Monitorista',
          fechaAsignacion: hoy,
          asignadoPor,
        });
      }
    }

    // La disponibilidad la lee el resto del sistema (Cronograma, planificación),
    // así que tiene que seguir a la asignación. Un trabajador de baja o en
    // descanso no se "libera" por quitarle el proyecto.
    await this.db
      .update(personal)
      .set({ disponibilidad: proyectoId ? 'asignado' : 'disponible', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(personal.id, personalId),
          proyectoId ? undefined : eq(personal.disponibilidad, 'asignado'),
        ),
      );

    return { ok: true, personalId, proyectoId };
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

// ── Planificación de disponibilidad en rango de fechas ──────────────────────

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
        nombresCompletos: personal.nombresCompletos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        codSap: personal.codSap,
        fechaIngreso: personal.fechaIngreso,
        subAreaNombre: personal.subAreaNombre,
        guardiaSap: personal.guardiaSap,
        frente: personal.frente,
        proyectoRrhh: personal.proyectoRrhh,
        turno: personal.turno,
        grupo: personal.grupo,
        grupo2: personal.grupo2,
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
        sedeMineraNombre: sedesMineras.nombre,
        sedeMineraUbicacion: sedesMineras.ubicacion,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .leftJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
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

  /** Exporta todos los trabajadores activos a Excel (hoja «Activos»). */
  async exportarActivosExcel(): Promise<{ buffer: Buffer; filename: string; count: number }> {
    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        nombresCompletos: personal.nombresCompletos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        codSap: personal.codSap,
        fechaIngreso: personal.fechaIngreso,
        subAreaNombre: personal.subAreaNombre,
        guardiaSap: personal.guardiaSap,
        frente: personal.frente,
        proyectoRrhh: personal.proyectoRrhh,
        turno: personal.turno,
        grupo: personal.grupo,
        grupo2: personal.grupo2,
        sedeNombre: sedesMineras.nombre,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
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
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);

    const vistos = new Set<string>();
    const trabajadores = rows.filter((row) => {
      if (vistos.has(row.id)) return false;
      vistos.add(row.id);
      return true;
    });

    const cenerisPorDni = new Map<
      string,
      { nombreCompleto: string; cargo: string | null; fechaIngreso: string | null; areaNombre: string | null; centroCostoId: string | null }
    >();
    try {
      const [cenerisTrabajadores, areas] = await Promise.all([
        this.cenerisDbService.getTrabajadores(true),
        this.cenerisDbService.getAreas(),
      ]);
      for (const t of cenerisTrabajadores) {
        cenerisPorDni.set(t.dni, {
          nombreCompleto: t.nombreCompleto,
          cargo: t.cargo,
          fechaIngreso: t.fechaIngreso,
          areaNombre: t.areaId ? (areas.get(t.areaId) ?? null) : null,
          centroCostoId: t.centroCostoId,
        });
      }
    } catch {
      /* Sin Ceneris: se exporta solo con datos de SIGMA */
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Activos');

    sheet.columns = [
      { header: 'N°', key: 'numero', width: 6 },
      { header: 'GRUPO', key: 'grupo', width: 14 },
      { header: 'Cod SAP', key: 'codSap', width: 14 },
      { header: 'Nombres Completos', key: 'nombresCompletos', width: 38 },
      { header: 'DNI', key: 'dni', width: 12 },
      { header: 'CARGO ACTUALIZADO CON EE', key: 'cargo', width: 28 },
      { header: 'Fecha ingreso', key: 'fechaIngreso', width: 14 },
      { header: 'AREA', key: 'area', width: 22 },
      { header: 'SUB AREA', key: 'subArea', width: 22 },
      { header: 'GUARDIA SAP', key: 'guardiaSap', width: 14 },
      { header: 'FRENTE', key: 'frente', width: 14 },
      { header: 'PROYECTO', key: 'proyecto', width: 28 },
      { header: 'TURNO', key: 'turno', width: 14 },
      { header: 'GRUPO', key: 'grupo2', width: 14 },
    ];

    trabajadores.forEach((w, idx) => {
      const ext = cenerisPorDni.get(w.dni);
      const nombresCompletos =
        w.nombresCompletos?.trim() ||
        ext?.nombreCompleto ||
        `${w.apellidos} ${w.nombres}`.trim();
      const cargo = (w.cargo ?? ext?.cargo ?? '').trim();
      const area = (w.areaNombre ?? ext?.areaNombre ?? '').trim();
      const codSap = (w.codSap ?? ext?.centroCostoId ?? w.proyectoCodigo ?? '').trim();

      sheet.addRow({
        numero: idx + 1,
        grupo: (w.grupo ?? '').trim(),
        codSap,
        nombresCompletos,
        dni: w.dni,
        cargo,
        fechaIngreso: this._fmtFechaExport(w.fechaIngreso ?? ext?.fechaIngreso),
        area,
        subArea: (w.subAreaNombre ?? w.proyectoNombre ?? w.sedeNombre ?? '').trim(),
        guardiaSap: (w.guardiaSap ?? '').trim(),
        frente: (w.frente ?? '').trim(),
        proyecto: (w.proyectoRrhh ?? w.proyectoNombre ?? '').trim(),
        turno: (w.turno ?? w.rolEnProyecto ?? '').trim(),
        grupo2: (w.grupo2 ?? '').trim(),
      });
    });

    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF185FA5' } };
    sheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const fecha = new Date().toISOString().slice(0, 10);
    return {
      buffer,
      filename: `personal-activos-${fecha}.xlsx`,
      count: trabajadores.length,
    };
  }

  private _fmtFechaExport(val: string | Date | number | null | undefined): string {
    if (val == null) return '';
    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) return '';
      return val.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    if (typeof val === 'number' && val > 30000 && val < 60000) {
      const d = new Date((val - 25569) * 86400 * 1000);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
      }
    }
    const iso = String(val).trim();
    if (!iso) return '';
    const normalizado = iso.includes('T') ? iso : `${iso}T12:00:00`;
    const d = new Date(normalizado);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  /** Importa trabajadores desde Excel (hoja «Activos»). Actualiza por DNI o crea nuevos. */
  async importarDesdeExcel(buffer: Buffer): Promise<{
    total: number;
    creados: number;
    actualizados: number;
    omitidos: number;
  }> {
    const filas = await parsearExcelPersonal(buffer);

    const existentes = await this.db
      .select({ id: personal.id, dni: personal.dni })
      .from(personal);
    const porDni = new Map(existentes.map((p) => [p.dni, p.id]));

    let creados = 0;
    let actualizados = 0;
    let omitidos = 0;

    for (const fila of filas) {
      const datos = this._datosRrhhDesdeFila(fila);
      if (!datos.nombres && !datos.apellidos && !datos.nombresCompletos) {
        omitidos++;
        continue;
      }

      const idExistente = porDni.get(fila.dni);

      if (idExistente) {
        await this.db
          .update(personal)
          .set({
            ...datos,
            activo: true,
            updatedAt: sql`now()`,
          })
          .where(eq(personal.id, idExistente));
        actualizados++;
      } else {
        const [insertado] = await this.db
          .insert(personal)
          .values({
            dni: fila.dni,
            ...datos,
            activo: true,
            disponibilidad: 'disponible',
            programaOrigenId: programaIdParaNuevo(),
          })
          .returning({ id: personal.id });
        if (insertado) {
          porDni.set(fila.dni, insertado.id);
          creados++;
        } else {
          omitidos++;
        }
      }
    }

    return { total: filas.length, creados, actualizados, omitidos };
  }

  /**
   * Alta individual de un trabajador (San Martín). Complementa la importación
   * por Excel para el caso de una persona suelta.
   *
   * Un DNI ya registrado y activo se rechaza en vez de sobrescribirse: la
   * importación es la fuente de verdad de los datos de RR. HH. y un alta manual
   * no debería pisarlos en silencio. Si el DNI existe pero está dado de baja, se
   * reactiva con los datos nuevos, que es lo que se espera de una recontratación.
   */
  async crearIndividual(dto: CrearPersonalDto) {
    const dni = dto.dni.trim();

    const [existente] = await this.db
      .select({
        id: personal.id,
        activo: personal.activo,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
      })
      .from(personal)
      .where(eq(personal.dni, dni))
      .limit(1);

    if (existente?.activo) {
      throw new ConflictException(
        `Ya existe un trabajador activo con DNI ${dni}: ${existente.apellidos}, ${existente.nombres}.`,
      );
    }

    if (dto.sedeId) {
      const [sede] = await this.db
        .select({ id: sedesMineras.id })
        .from(sedesMineras)
        .where(eq(sedesMineras.id, dto.sedeId))
        .limit(1);
      if (!sede) throw new NotFoundException('La sede seleccionada no existe.');
    }

    const datos = {
      nombres: dto.nombres.trim().slice(0, 100),
      apellidos: dto.apellidos.trim().slice(0, 100),
      nombresCompletos: `${dto.apellidos.trim()}, ${dto.nombres.trim()}`.slice(0, 200),
      cargo: dto.cargo?.trim() || null,
      areaNombre: normalizarAreaPersonal(dto.areaNombre ?? '')?.slice(0, 150) || null,
      subAreaNombre: dto.subAreaNombre?.trim().slice(0, 150) || null,
      codSap: dto.codSap?.trim().slice(0, 50) || null,
      fechaIngreso: dto.fechaIngreso || null,
      sedeId: dto.sedeId || null,
    };

    const [fila] = existente
      ? await this.db
          .update(personal)
          .set({
            ...datos,
            activo: true,
            disponibilidad: 'disponible',
            updatedAt: sql`now()`,
          })
          .where(eq(personal.id, existente.id))
          .returning({ id: personal.id })
      : await this.db
          .insert(personal)
          .values({
            dni,
            ...datos,
            activo: true,
            disponibilidad: 'disponible',
            programaOrigenId: programaIdParaNuevo(),
          })
          .returning({ id: personal.id });

    return {
      id: fila.id,
      dni,
      nombres: datos.nombres,
      apellidos: datos.apellidos,
      reactivado: !!existente,
    };
  }

  private _datosRrhhDesdeFila(fila: FilaPersonalExcel) {
    const { nombres, apellidos } = parseNombresCompletos(fila.nombresCompletos);
    return {
      nombres: nombres.slice(0, 100),
      apellidos: apellidos.slice(0, 100),
      nombresCompletos: fila.nombresCompletos.trim().slice(0, 200) || null,
      cargo: (fila.cargo || '').slice(0, 100) || null,
      areaNombre: normalizarAreaPersonal(fila.area)?.slice(0, 150) || null,
      subAreaNombre: (fila.subArea || '').slice(0, 150) || null,
      codSap: (fila.codSap || '').slice(0, 50) || null,
      fechaIngreso: parseFechaIngresoDb(fila.fechaIngreso),
      guardiaSap: (fila.guardiaSap || '').slice(0, 100) || null,
      frente: (fila.frente || '').slice(0, 100) || null,
      proyectoRrhh: (fila.proyecto || '').slice(0, 300) || null,
      turno: (fila.turno || '').slice(0, 100) || null,
      grupo: (fila.grupo || '').slice(0, 100) || null,
      grupo2: (fila.grupo2 || '').slice(0, 100) || null,
    };
  }

  // ── Personal simplificado — Cerro Verde ─────────────────────────────────────
  // Alta rápida (DNI, nombre, puesto, área) sin las validaciones de EMO/ausencias
  // de San Martín (HU-14): Cerro Verde aún no gestiona esos datos.

  private async _obtenerProgramaCV() {
    const [programa] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, codigoProgramaEfectivo('CV')))
      .limit(1);
    if (!programa) {
      throw new NotFoundException('El programa Cerro Verde no está registrado.');
    }
    return programa;
  }

  /** Id de un programa por su código (SM, CV…), o null si no está registrado. */
  /** Búsqueda literal por código (sin mapear a demo): sirve para el `coalesce`
   *  del muro de personal, donde 'SM' debe seguir siendo el SM real. */
  private async _obtenerProgramaIdPorCodigo(codigo: string): Promise<string | null> {
    const [programa] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, codigo.trim().toUpperCase()))
      .limit(1);
    return programa?.id ?? null;
  }

  private async _asignarPersonalAProyectoCV(personalId: string, proyectoId: string) {
    const [proyecto] = await this.db
      .select({ id: proyectos.id, programaId: proyectos.programaId })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proyecto) {
      throw new NotFoundException('El proyecto indicado no existe.');
    }
    const programa = await this._obtenerProgramaCV();
    if (proyecto.programaId !== programa.id) {
      throw new BadRequestException('El proyecto indicado no pertenece a Cerro Verde.');
    }

    const [yaAsignado] = await this.db
      .select({ id: proyectoPersonal.id })
      .from(proyectoPersonal)
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .limit(1);
    if (yaAsignado) return;

    const hoy = new Date().toISOString().slice(0, 10);
    await this.db.insert(proyectoPersonal).values({
      proyectoId,
      personalId,
      fechaAsignacion: hoy,
    });
  }

  /**
   * Crea (o reutiliza por DNI) un trabajador con los datos mínimos que usa
   * Cerro Verde y, si se indica proyectoId, lo asigna de inmediato.
   */
  async crearParaCerroVerde(dto: CrearPersonalCerroVerdeDto) {
    const dni = dto.dni.trim();
    const programa = await this._obtenerProgramaCV();

    const [existente] = await this.db
      .select({ id: personal.id })
      .from(personal)
      .where(eq(personal.dni, dni))
      .limit(1);

    let personalId: string;
    if (existente) {
      const [actualizado] = await this.db
        .update(personal)
        .set({
          nombres: dto.nombres.trim(),
          apellidos: dto.apellidos.trim(),
          cargo: dto.cargo?.trim() || null,
          areaNombre: dto.areaNombre?.trim() || null,
          programaOrigenId: programa.id,
          codSap: dto.codSap?.trim() || null,
          activo: true,
        })
        .where(eq(personal.id, existente.id))
        .returning({ id: personal.id });
      personalId = actualizado.id;
    } else {
      const [creado] = await this.db
        .insert(personal)
        .values({
          dni,
          nombres: dto.nombres.trim(),
          apellidos: dto.apellidos.trim(),
          cargo: dto.cargo?.trim() || null,
          areaNombre: dto.areaNombre?.trim() || null,
          programaOrigenId: programa.id,
          codSap: dto.codSap?.trim() || null,
        })
        .returning({ id: personal.id });
      personalId = creado.id;
    }

    if (dto.proyectoId) {
      await this._asignarPersonalAProyectoCV(personalId, dto.proyectoId);
    }

    return this._detallePersonalCV(personalId);
  }

  async asignarACerroVerde(personalId: string, proyectoId: string) {
    const [trabajador] = await this.db
      .select({ id: personal.id })
      .from(personal)
      .where(and(eq(personal.id, personalId), eq(personal.activo, true)))
      .limit(1);
    if (!trabajador) {
      throw new NotFoundException('Trabajador no encontrado o inactivo.');
    }
    await this._asignarPersonalAProyectoCV(personalId, proyectoId);
    return this._detallePersonalCV(personalId);
  }

  async desasignarDeCerroVerde(personalId: string, proyectoId: string) {
    const hoy = new Date().toISOString().slice(0, 10);
    await this.db
      .update(proyectoPersonal)
      .set({ fechaDesasignacion: hoy })
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      );
    return { ok: true };
  }

  /** Eliminar (soft-delete, mismo patrón que equipos): no borra el registro
   *  para no perder su historial de jornadas/EMOs/habilitaciones, solo lo
   *  saca de los listados activos. */
  async eliminarCerroVerde(personalId: string) {
    const [trabajador] = await this.db
      .select({ id: personal.id })
      .from(personal)
      .where(and(eq(personal.id, personalId), eq(personal.activo, true)))
      .limit(1);
    if (!trabajador) {
      throw new NotFoundException('Trabajador no encontrado o ya eliminado.');
    }

    const hoy = new Date().toISOString().slice(0, 10);
    await this.db
      .update(proyectoPersonal)
      .set({ fechaDesasignacion: hoy })
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      );

    await this.db
      .update(personal)
      .set({ activo: false })
      .where(eq(personal.id, personalId));

    return { ok: true };
  }

  private async _detallePersonalCV(personalId: string) {
    const [row] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        codSap: personal.codSap,
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
      })
      .from(personal)
      .leftJoin(
        proyectoPersonal,
        and(
          eq(proyectoPersonal.personalId, personal.id),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .leftJoin(proyectos, eq(proyectos.id, proyectoPersonal.proyectoId))
      .where(eq(personal.id, personalId))
      .limit(1);
    return row ?? null;
  }

  /**
   * Lista el personal de Cerro Verde: los que tienen una asignación vigente a
   * un proyecto del programa CV, más los registrados desde este flujo que aún
   * no tienen proyecto (`programa_origen_id`). Estos últimos son los que
   * alimentan el bucket "Personal sin proyecto" del panel de asignación.
   *
   * El origen se distingue por columna, no por ausencia de asignación: filtrar
   * por "sin proyecto" a secas expondría personal de otros programas.
   */
  async listarCerroVerde() {
    const programa = await this._obtenerProgramaCV();

    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        codSap: personal.codSap,
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoProgramaId: proyectos.programaId,
        programaOrigenId: personal.programaOrigenId,
      })
      .from(personal)
      .leftJoin(
        proyectoPersonal,
        and(
          eq(proyectoPersonal.personalId, personal.id),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .leftJoin(proyectos, eq(proyectos.id, proyectoPersonal.proyectoId))
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);

    // Un trabajador puede tener varias asignaciones vigentes y el join lo
    // duplica. Se colapsa a una fila por trabajador, quedándose con la
    // asignación de Cerro Verde si existe; las de otros programas se ignoran
    // para no exponerlas en esta vista.
    const porTrabajador = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const previo = porTrabajador.get(row.id);
      const esAsignacionCV = row.proyectoProgramaId === programa.id;
      if (!previo) {
        porTrabajador.set(row.id, esAsignacionCV ? row : { ...row, proyectoId: null, proyectoNombre: null });
      } else if (esAsignacionCV && !previo.proyectoId) {
        porTrabajador.set(row.id, row);
      }
    }

    return [...porTrabajador.values()]
      .filter((r) => r.proyectoId || r.programaOrigenId === programa.id)
      .map(({ proyectoProgramaId, programaOrigenId, ...r }) => r);
  }
}
