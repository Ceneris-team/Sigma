import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  Inject,
} from '@nestjs/common';
import { eq, and, desc, inArray, isNull, lte, gte, ne, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { CreateProyectoDto } from './dto/create-proyecto.dto';
import { AsignarPersonalDto } from './dto/asignar-personal.dto';
import {
  ProyectoResponseDto,
  ProyectoListItemDto,
} from './dto/proyecto-response.dto';

import * as schema from '../../db/schema';
import {
  proyectos,
  clientes,
  sedesMineras,
  proyectosHistorial,
  proyectoPersonal,
} from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { emos } from '../../db/schema/emos';
import { ausencias } from '../../db/schema/personal';
import { DB } from '../../db/tokens';

// ── Tipos de respuesta HU-14 ──────────────────────────────────────────────────

export interface PersonalAsignadoItem {
  asignacionId: string;
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  rolEnProyecto: string | null;
  fechaAsignacion: string;
}

export interface PersonalElegibilidadItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  disponibilidad: string;
  elegible: boolean;
  motivoBloqueo: string | null;
  estadoEmo: string | null;
  proyectoConflicto: string | null;
  advertenciaAusencia: string | null;
}

@Injectable()
export class ProyectosService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ─── HU-12: Crear nuevo proyecto ─────────────────────────────────────────

  async crear(
    dto: CreateProyectoDto,
    usuarioId: string,
  ): Promise<ProyectoResponseDto> {
    // 1. Validar fechas
    if (dto.fechaFin < dto.fechaInicio) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    // 2. Verificar que cliente existe y está activo
    const [cliente] = await this.db
      .select()
      .from(clientes)
      .where(and(eq(clientes.id, dto.clienteId), eq(clientes.activo, true)))
      .limit(1);

    if (!cliente) {
      throw new NotFoundException(
        `Cliente con ID ${dto.clienteId} no encontrado o inactivo.`,
      );
    }

    // 3. Verificar que la sede existe y está activa
    const [sede] = await this.db
      .select()
      .from(sedesMineras)
      .where(
        and(
          eq(sedesMineras.id, dto.sedeMineraId),
          eq(sedesMineras.activa, true),
        ),
      )
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        `Sede minera con ID ${dto.sedeMineraId} no encontrada o inactiva.`,
      );
    }

    // 4. Generar código automático: PROJ-YYYY-NNNN
    const codigo = await this._generarCodigo();

    // 5. Calcular alerta de facturación (si fecha_fin > 7 dic del mismo año)
    const fechaFin = new Date(dto.fechaFin);
    const corteFacturacion = new Date(fechaFin.getFullYear(), 11, 7);
    const alertaFacturacion = fechaFin > corteFacturacion;

    // 6. Insertar proyecto
    const [nuevoProyecto] = await this.db
      .insert(proyectos)
      .values({
        codigo,
        nombre: dto.nombre,
        clienteId: dto.clienteId,
        sedeMineraId: dto.sedeMineraId,
        tipoServicio: dto.tipoServicio ?? null,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        estado: 'en_planificacion',
        alertaFacturacion,
        creadoPor: usuarioId,
      })
      .returning();

    // 7. Registrar en historial
    await this.db.insert(proyectosHistorial).values({
      proyectoId: nuevoProyecto.id,
      tipoCambio: 'edicion_basica',
      campoModificado: 'creacion',
      valorNuevo: JSON.stringify({
        nombre: dto.nombre,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        estado: 'en_planificacion',
      }),
      estadoNuevo: 'en_planificacion',
      registradoPor: usuarioId,
    });

    return this._mapearProyectoCompleto(nuevoProyecto, cliente, sede);
  }

  // ─── Listar proyectos activos ─────────────────────────────────────────────

  async listar(): Promise<ProyectoListItemDto[]> {
    const resultados = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
        alertaFacturacion: proyectos.alertaFacturacion,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(
        inArray(proyectos.estado, [
          'en_planificacion',
          'activo',
          'reprogramado',
        ]),
      )
      .orderBy(desc(proyectos.fechaInicio));

    return resultados.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      clienteRazonSocial: r.clienteRazonSocial,
      sedeNombre: r.sedeNombre,
      fechaInicio: r.fechaInicio,
      fechaFin: r.fechaFin,
      estado: r.estado,
      alertaFacturacion: r.alertaFacturacion,
    }));
  }

  // ─── Detalle de un proyecto ───────────────────────────────────────────────

  async obtenerPorId(id: string): Promise<ProyectoResponseDto> {
    const [resultado] = await this.db
      .select()
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, id))
      .limit(1);

    if (!resultado) {
      throw new NotFoundException(`Proyecto con ID ${id} no encontrado.`);
    }

    return this._mapearProyectoCompleto(
      resultado.proyectos,
      resultado.clientes,
      resultado.sedes_mineras,
    );
  }

  // ─── Helpers privados ─────────────────────────────────────────────────────

  private async _generarCodigo(): Promise<string> {
    const anio = new Date().getFullYear();
    const prefijo = `PROJ-${anio}-`;

    const existentes = await this.db
      .select({ codigo: proyectos.codigo })
      .from(proyectos);

    const nums = existentes
      .map((p) => p.codigo)
      .filter((c): c is string => c !== null && c.startsWith(prefijo))
      .map((c) => parseInt(c.replace(prefijo, ''), 10))
      .filter((n) => !isNaN(n));

    const siguiente = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return `${prefijo}${String(siguiente).padStart(4, '0')}`;
  }

  // ─── HU-14: Obtener personal elegible para un proyecto ───────────────────────

  async obtenerPersonalElegible(proyectoId: string): Promise<PersonalElegibilidadItem[]> {
    const proyecto = await this._obtenerProyectoPorId(proyectoId);

    // Personal activo
    const personalList = await this.db
      .select({
        id: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
      })
      .from(personal)
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);

    // Últimos EMOs (uno por personal)
    const ultimosEmos = await this.db
      .select({
        personalId: emos.personalId,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        vigente: emos.vigente,
      })
      .from(emos)
      .orderBy(emos.personalId, desc(emos.fechaVencimiento));

    const emoMap = new Map<string, typeof ultimosEmos[0]>();
    for (const e of ultimosEmos) {
      if (!emoMap.has(e.personalId)) emoMap.set(e.personalId, e);
    }

    // Asignaciones activas a OTROS proyectos con fechas solapadas
    const asignacionesConflicto = await this.db
      .select({
        personalId: proyectoPersonal.personalId,
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          isNull(proyectoPersonal.fechaDesasignacion),
          ne(proyectoPersonal.proyectoId, proyectoId),
          lte(proyectos.fechaInicio, proyecto.fechaFin),
          gte(proyectos.fechaFin, proyecto.fechaInicio),
        ),
      );

    const conflictoMap = new Map<string, string>();
    for (const a of asignacionesConflicto) {
      conflictoMap.set(a.personalId, a.proyectoNombre);
    }

    // Ausencias que BLOQUEAN: aprobada + aprobado_lider (fechas solapadas)
    const ausenciasBloqueo = await this.db
      .select({
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
      })
      .from(ausencias)
      .where(
        and(
          sql`${ausencias.estado} IN ('aprobada', 'aprobado_lider')`,
          lte(ausencias.fechaInicio, proyecto.fechaFin),
          gte(ausencias.fechaFin, proyecto.fechaInicio),
        ),
      );

    const ausenciaBloqueoMap = new Map<string, string>();
    for (const a of ausenciasBloqueo) {
      const label = a.tipo === 'vacaciones' ? 'Vacaciones'
        : a.tipo === 'permiso' ? 'Permiso'
        : a.tipo === 'enfermedad' ? 'Enfermedad'
        : 'Ausencia';
      ausenciaBloqueoMap.set(a.personalId, `${label}${a.motivo ? ': ' + a.motivo : ''}`);
    }

    // Ausencias que ADVIERTEN: pendiente + pendiente_rrhh (fechas solapadas)
    const ausenciasAdvertencia = await this.db
      .select({
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        estado: ausencias.estado,
      })
      .from(ausencias)
      .where(
        and(
          sql`${ausencias.estado} IN ('pendiente', 'pendiente_rrhh')`,
          lte(ausencias.fechaInicio, proyecto.fechaFin),
          gte(ausencias.fechaFin, proyecto.fechaInicio),
        ),
      );

    const ausenciaAdvertenciaMap = new Map<string, string>();
    for (const a of ausenciasAdvertencia) {
      const label = a.tipo === 'vacaciones' ? 'Vacaciones'
        : a.tipo === 'permiso' ? 'Permiso'
        : a.tipo === 'enfermedad' ? 'Enfermedad'
        : 'Ausencia';
      ausenciaAdvertenciaMap.set(a.personalId, `${label} (${a.estado === 'pendiente' ? 'pendiente' : 'pendiente RRHH'})`);
    }

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    return personalList.map((p) => {
      const emo = emoMap.get(p.id);
      const conflicto = conflictoMap.get(p.id);
      const ausenciaBloqueo = ausenciaBloqueoMap.get(p.id);
      const ausenciaAdvertencia = ausenciaAdvertenciaMap.get(p.id);

      // Verificar EMO
      let emoValido = false;
      let estadoEmoLabel: string | null = null;
      if (emo) {
        if (!emo.fechaVencimiento) {
          estadoEmoLabel = 'Sin fecha de vencimiento';
        } else {
          const venc = new Date(emo.fechaVencimiento + 'T00:00:00');
          const diffDias = Math.ceil((venc.getTime() - hoy.getTime()) / 86400000);
          if (diffDias < 0) {
            estadoEmoLabel = `EMO vencido (${emo.fechaVencimiento})`;
          } else if (diffDias <= 30) {
            estadoEmoLabel = `EMO por vencer (${diffDias} días)`;
            emoValido = emo.vigente &&
              (emo.estadoAptitud === 'apto' || emo.estadoAptitud === 'apto_con_restricciones');
          } else {
            estadoEmoLabel = `EMO vigente`;
            emoValido = emo.vigente &&
              (emo.estadoAptitud === 'apto' || emo.estadoAptitud === 'apto_con_restricciones');
          }
        }
      } else {
        estadoEmoLabel = 'Sin EMO registrado';
      }

      // Verificar descanso por régimen
      const enDescanso = p.disponibilidad === 'descanso';

      // Determinar elegibilidad y motivo
      let elegible = true;
      let motivoBloqueo: string | null = null;
      let proyectoConflicto: string | null = null;

      let advertenciaAusencia: string | null = null;

      if (!emoValido) {
        elegible = false;
        motivoBloqueo = estadoEmoLabel ?? 'Sin EMO vigente';
      } else if (ausenciaBloqueo) {
        elegible = false;
        motivoBloqueo = ausenciaBloqueo;
      } else if (conflicto) {
        elegible = false;
        motivoBloqueo = `Asignado al proyecto: ${conflicto}`;
        proyectoConflicto = conflicto;
      } else if (ausenciaAdvertencia) {
        // Advertencia sin bloquear
        advertenciaAusencia = `Tiene una ausencia en trámite: ${ausenciaAdvertencia}`;
      } else if (enDescanso) {
        // Advertencia, no bloqueo duro — se marca elegible pero con nota
        estadoEmoLabel = estadoEmoLabel ?? 'EMO vigente';
      }

      return {
        personalId: p.id,
        nombres: p.nombres,
        apellidos: p.apellidos,
        dni: p.dni,
        cargo: p.cargo,
        disponibilidad: p.disponibilidad,
        elegible,
        motivoBloqueo,
        estadoEmo: estadoEmoLabel,
        proyectoConflicto,
        advertenciaAusencia,
        enDescansoRegimen: enDescanso,
        diasDescansoAcumulados: p.diasDescansoAcumulados,
      } as PersonalElegibilidadItem;
    });
  }

  // ─── HU-14: Asignar personal a un proyecto ───────────────────────────────────

  async asignarPersonal(
    proyectoId: string,
    dto: AsignarPersonalDto,
    usuarioId: string,
  ): Promise<{ asignados: number; advertencias: string[] }> {
    const proyecto = await this._obtenerProyectoPorId(proyectoId);
    const fechaAsignacion = dto.fechaAsignacion ?? proyecto.fechaInicio;
    const advertencias: string[] = [];

    for (const pid of dto.personalIds) {
      // 1. Verificar que el personal existe y está activo
      const [trabajador] = await this.db
        .select({ id: personal.id, nombres: personal.nombres, apellidos: personal.apellidos, disponibilidad: personal.disponibilidad })
        .from(personal)
        .where(and(eq(personal.id, pid), eq(personal.activo, true)))
        .limit(1);

      if (!trabajador) {
        throw new NotFoundException(`Trabajador con ID ${pid} no encontrado o inactivo.`);
      }

      const nombreCompleto = `${trabajador.nombres} ${trabajador.apellidos}`;

      // 2. SM119: Verificar EMO vigente
      const [ultimoEmo] = await this.db
        .select({ fechaVencimiento: emos.fechaVencimiento, estadoAptitud: emos.estadoAptitud, vigente: emos.vigente })
        .from(emos)
        .where(eq(emos.personalId, pid))
        .orderBy(desc(emos.fechaVencimiento))
        .limit(1);

      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      let emoValido = false;

      if (ultimoEmo?.fechaVencimiento) {
        const venc = new Date(ultimoEmo.fechaVencimiento + 'T00:00:00');
        emoValido = venc >= hoy &&
          ultimoEmo.vigente &&
          (ultimoEmo.estadoAptitud === 'apto' || ultimoEmo.estadoAptitud === 'apto_con_restricciones');
      }

      if (!emoValido) {
        const motivo = !ultimoEmo ? 'sin EMO registrado'
          : !ultimoEmo.vigente ? 'EMO no vigente'
          : (ultimoEmo.estadoAptitud === 'no_apto') ? 'declarado no apto'
          : `EMO vencido (${ultimoEmo.fechaVencimiento})`;
        throw new BadRequestException(
          `${nombreCompleto} no puede ser asignado: ${motivo}.`,
        );
      }

      // 3. SM119: Verificar conflicto de asignación con otro proyecto en fechas solapadas
      const [conflicto] = await this.db
        .select({ proyectoNombre: proyectos.nombre })
        .from(proyectoPersonal)
        .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
        .where(
          and(
            eq(proyectoPersonal.personalId, pid),
            isNull(proyectoPersonal.fechaDesasignacion),
            ne(proyectoPersonal.proyectoId, proyectoId),
            lte(proyectos.fechaInicio, proyecto.fechaFin),
            gte(proyectos.fechaFin, proyecto.fechaInicio),
          ),
        )
        .limit(1);

      if (conflicto) {
        throw new ConflictException(
          `${nombreCompleto} ya está asignado al proyecto "${conflicto.proyectoNombre}" en esas fechas.`,
        );
      }

      // 4. Verificar ausencias BLOQUEANTES (aprobada + aprobado_lider) en el período
      const [ausenciaBloqueo] = await this.db
        .select({ tipo: ausencias.tipo, motivo: ausencias.motivo, estado: ausencias.estado })
        .from(ausencias)
        .where(
          and(
            eq(ausencias.personalId, pid),
            sql`${ausencias.estado} IN ('aprobada', 'aprobado_lider')`,
            lte(ausencias.fechaInicio, proyecto.fechaFin),
            gte(ausencias.fechaFin, proyecto.fechaInicio),
          ),
        )
        .limit(1);

      if (ausenciaBloqueo) {
        const tipoLabel = ausenciaBloqueo.tipo === 'vacaciones' ? 'Vacaciones'
          : ausenciaBloqueo.tipo === 'permiso' ? 'Permiso'
          : ausenciaBloqueo.tipo === 'enfermedad' ? 'Enfermedad'
          : 'Ausencia';
        throw new BadRequestException(
          `Personal no disponible por ${tipoLabel.toLowerCase()}.`,
        );
      }

      // 4b. Verificar ausencias en trámite (pendiente + pendiente_rrhh) → advertencia sin bloquear
      const [ausenciaPendiente] = await this.db
        .select({ tipo: ausencias.tipo, estado: ausencias.estado })
        .from(ausencias)
        .where(
          and(
            eq(ausencias.personalId, pid),
            sql`${ausencias.estado} IN ('pendiente', 'pendiente_rrhh')`,
            lte(ausencias.fechaInicio, proyecto.fechaFin),
            gte(ausencias.fechaFin, proyecto.fechaInicio),
          ),
        )
        .limit(1);

      if (ausenciaPendiente) {
        const tipoLabel = ausenciaPendiente.tipo === 'vacaciones' ? 'Vacaciones'
          : ausenciaPendiente.tipo === 'permiso' ? 'Permiso'
          : ausenciaPendiente.tipo === 'enfermedad' ? 'Enfermedad'
          : 'Ausencia';
        advertencias.push(
          `${nombreCompleto} tiene ${tipoLabel.toLowerCase()} en estado ${ausenciaPendiente.estado === 'pendiente' ? 'pendiente' : 'pendiente de RRHH'} en el rango de fechas del proyecto.`,
        );
      }

      // 5. Advertencia por descanso de régimen (no bloquea, solo advierte)
      if (trabajador.disponibilidad === 'descanso') {
        advertencias.push(
          `Personal en descanso por régimen: ${nombreCompleto}. Verifique fechas de descanso antes de confirmar.`,
        );
      }

      // 6. Evitar duplicado en el mismo proyecto (ya asignado sin desasignar)
      const [yaAsignado] = await this.db
        .select({ id: proyectoPersonal.id })
        .from(proyectoPersonal)
        .where(
          and(
            eq(proyectoPersonal.proyectoId, proyectoId),
            eq(proyectoPersonal.personalId, pid),
            isNull(proyectoPersonal.fechaDesasignacion),
          ),
        )
        .limit(1);

      if (yaAsignado) continue; // ya estaba, lo salteamos silenciosamente

      // 7. Insertar asignación
      await this.db.insert(proyectoPersonal).values({
        proyectoId,
        personalId: pid,
        rolEnProyecto: dto.rolEnProyecto ?? null,
        fechaAsignacion,
        asignadoPor: usuarioId,
      });

      // 8. Actualizar disponibilidad del trabajador a 'asignado'
      await this.db
        .update(personal)
        .set({ disponibilidad: 'asignado', updatedAt: new Date().toISOString() })
        .where(eq(personal.id, pid));
    }

    return { asignados: dto.personalIds.length, advertencias };
  }

  // ─── HU-14: Listar personal asignado a un proyecto ───────────────────────────

  async obtenerPersonalAsignado(proyectoId: string): Promise<PersonalAsignadoItem[]> {
    await this._obtenerProyectoPorId(proyectoId);

    const resultados = await this.db
      .select({
        asignacionId: proyectoPersonal.id,
        personalId: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
        fechaAsignacion: proyectoPersonal.fechaAsignacion,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .orderBy(personal.apellidos, personal.nombres);

    return resultados;
  }

  // ─── Helper: obtener proyecto o lanzar 404 ────────────────────────────────────

  private async _obtenerProyectoPorId(id: string) {
    const [proy] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre, fechaInicio: proyectos.fechaInicio, fechaFin: proyectos.fechaFin })
      .from(proyectos)
      .where(eq(proyectos.id, id))
      .limit(1);
    if (!proy) throw new NotFoundException(`Proyecto con ID ${id} no encontrado.`);
    return proy;
  }

  private _mapearProyectoCompleto(
    proyecto: typeof proyectos.$inferSelect,
    cliente: typeof clientes.$inferSelect,
    sede: typeof sedesMineras.$inferSelect,
  ): ProyectoResponseDto {
    return {
      id: proyecto.id,
      codigo: proyecto.codigo,
      nombre: proyecto.nombre,
      sedeMineraId: sede.id,
      cliente: {
        id: cliente.id,
        razonSocial: cliente.razonSocial,
        ruc: cliente.ruc,
      },
      sede: {
        id: sede.id,
        nombre: sede.nombre,
        ubicacion: sede.ubicacion,
        diasTraslado: sede.diasTraslado,
        diasInduccion: sede.diasInduccion,
      },
      tipoServicio: proyecto.tipoServicio,
      fechaInicio: proyecto.fechaInicio,
      fechaFin: proyecto.fechaFin,
      estado: proyecto.estado,
      alertaFacturacion: proyecto.alertaFacturacion,
      sustentoDocUrl: proyecto.sustentoDocUrl,
      sustentoDocNombre: proyecto.sustentoDocNombre,
      creadoPor: proyecto.creadoPor,
      createdAt: proyecto.createdAt,
      updatedAt: proyecto.updatedAt,
    };
  }
}