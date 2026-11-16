// HU-10 — webhook sync RRHH, bloqueo disponibilidad y notificación líder
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { and, eq, gte, isNull, lte, sql, sum } from 'drizzle-orm';
import { format } from 'date-fns';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { ausencias, personalHistorialDisponibilidad } from '../../db/schema/personal';
import {
  proyectoMetasMonitoreo,
  programas,
  proyectoPersonal,
  proyectos,
} from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { comoPlataforma, comoTenant } from '../../db/contexto-rls';
import { AusenciasEmailService } from './ausencias-email.service';
import { SyncAusenciaRrhhDto } from './dto/sync-ausencia-rrhh.dto';
import {
  calcularImpactoProyecto,
  diasInclusivosEntreFechas,
  type ImpactoProyectoResult,
} from './ausencias-impacto.logic';
import {
  disponibilidadPorTipoAusencia,
  elegirTrabajadorSync,
  esEstadoBloqueante,
  esEstadoCancelado,
  mapEstadoSync,
} from './ausencias-sync.logic';
import {
  buscarAusenciaContenedora,
  mensajeConflictoAusencia,
} from './ausencias-solape.logic';

export interface SyncAusenciaRrhhResponse {
  id: string;
  fuente: 'sync_rrhh';
  estado: string;
  disponibilidad: string;
  disponibilidadBloqueada: boolean;
  notificacionEnviada: boolean;
  proyectosAfectados: Array<{ proyectoNombre: string; tipoAusencia: string }>;
}

@Injectable()
export class AusenciasSyncService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly emailService: AusenciasEmailService,
  ) {}

  async sincronizar(dto: SyncAusenciaRrhhDto): Promise<SyncAusenciaRrhhResponse> {
    if (!dto.personalId && !dto.dni) {
      throw new BadRequestException('Debe indicar personalId o dni.');
    }

    // HT-21: sin sesión no hay tenant. Ubicar al trabajador cruza
    // organizaciones; todo lo demás corre con el tenant del trabajador.
    const { personalId, tenantId } = await comoPlataforma(
      'webhook RRHH: ubicar al trabajador',
      () => this._resolverPersonalId(dto),
    );
    return comoTenant(tenantId, () => this._sincronizar(dto, personalId));
  }

  private async _sincronizar(
    dto: SyncAusenciaRrhhDto,
    personalId: string,
  ): Promise<SyncAusenciaRrhhResponse> {
    const [trabajador] = await this.db
      .select({
        id: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        disponibilidad: personal.disponibilidad,
        activo: personal.activo,
      })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (!trabajador?.activo) {
      throw new NotFoundException('Trabajador no encontrado o inactivo.');
    }

    if (dto.fechaFin < dto.fechaInicio) {
      throw new BadRequestException(
        'La fecha de fin debe ser mayor o igual a la de inicio.',
      );
    }

    const estado = mapEstadoSync(dto.estado, dto.accion);
    const now = new Date().toISOString();
    const existente = await this._buscarAusenciaExistente(dto, personalId);

    const conflicto = await buscarAusenciaContenedora(
      this.db,
      personalId,
      dto.fechaInicio,
      dto.fechaFin,
      existente?.id,
    );
    if (conflicto) {
      throw new BadRequestException(mensajeConflictoAusencia(conflicto));
    }

    const valores = {
      personalId,
      tipo: dto.tipo,
      fechaInicio: dto.fechaInicio,
      fechaFin: dto.fechaFin,
      motivo: dto.motivo ?? null,
      estado,
      fuente: 'sync_rrhh' as const,
      refExternaRrhh: dto.idExternoRrhh ?? existente?.refExternaRrhh ?? null,
      aprobadoRrhhEn: estado === 'aprobada' ? now : null,
      updatedAt: now,
    };

    let ausenciaId: string;

    if (existente) {
      const [actualizada] = await this.db
        .update(ausencias)
        .set(valores)
        .where(eq(ausencias.id, existente.id))
        .returning({ id: ausencias.id });
      ausenciaId = actualizada.id;
    } else {
      const [nueva] = await this.db
        .insert(ausencias)
        .values(valores)
        .returning({ id: ausencias.id });
      ausenciaId = nueva.id;
    }

    let disponibilidad: string = trabajador.disponibilidad;
    const cancelada = esEstadoCancelado(estado, dto.accion);

    if (esEstadoBloqueante(estado)) {
      disponibilidad = await this._aplicarBloqueo(
        personalId,
        trabajador.disponibilidad,
        dto.tipo,
      );
    } else if (cancelada) {
      disponibilidad = await this._recalcularDisponibilidad(personalId);
    }

    const proyectosAfectados =
      estado === 'aprobada'
        ? await this._calcularProyectosAfectados(
            personalId,
            dto.fechaInicio,
            dto.fechaFin,
          )
        : [];

    let notificacionEnviada = false;
    if (proyectosAfectados.length > 0) {
      // No lanza: si el correo no sale, la sincronización igual responde bien
      // e informa notificacionEnviada = false (OBS-HT16-02).
      notificacionEnviada =
        await this.emailService.enviarAlertaAusenciaRrhhSync({
          trabajadorNombre: `${trabajador.nombres} ${trabajador.apellidos}`,
          tipoAusencia: dto.tipo,
          fechaInicio: dto.fechaInicio,
          fechaFin: dto.fechaFin,
          proyectos: proyectosAfectados.map((p) => ({
            nombre: p.proyectoNombre,
            mensajeAlerta: p.mensajeAlerta,
          })),
        });
    }

    return {
      id: ausenciaId,
      fuente: 'sync_rrhh',
      estado,
      disponibilidad,
      disponibilidadBloqueada: esEstadoBloqueante(estado),
      notificacionEnviada,
      proyectosAfectados: proyectosAfectados.map((p) => ({
        proyectoNombre: p.proyectoNombre,
        tipoAusencia: dto.tipo,
      })),
    };
  }

  /**
   * El webhook entra sin sesión, así que no hay organización en el contexto.
   * La da `programaCodigo` si el emisor la envía; si no, el DNI tiene que
   * existir en una sola organización (ver `elegirTrabajadorSync`).
   */
  private async _resolverPersonalId(
    dto: SyncAusenciaRrhhDto,
  ): Promise<{ personalId: string; tenantId: string }> {
    let tenantId: string | null = null;
    if (dto.programaCodigo) {
      const [programa] = await this.db
        .select({ tenantId: programas.tenantId })
        .from(programas)
        .where(eq(programas.codigo, dto.programaCodigo))
        .limit(1);
      if (!programa) {
        throw new NotFoundException(
          `Organización con código ${dto.programaCodigo} no encontrada.`,
        );
      }
      tenantId = programa.tenantId;
    }

    const candidatos = await this.db
      .select({ id: personal.id, tenantId: personal.tenantId })
      .from(personal)
      .where(
        and(
          dto.personalId
            ? eq(personal.id, dto.personalId)
            : eq(personal.dni, dto.dni!),
          tenantId ? eq(personal.tenantId, tenantId) : undefined,
        ),
      )
      .limit(2);

    const eleccion = elegirTrabajadorSync(candidatos);
    if (eleccion.tipo === 'ambiguo') {
      throw new ConflictException(
        `El DNI ${dto.dni} existe en más de una organización: indique programaCodigo.`,
      );
    }
    if (eleccion.tipo === 'no_encontrado') {
      throw new NotFoundException(
        dto.personalId
          ? 'Trabajador no encontrado en la organización indicada.'
          : `Trabajador con DNI ${dto.dni} no encontrado.`,
      );
    }
    const elegido = candidatos.find((c) => c.id === eleccion.personalId)!;
    return { personalId: elegido.id, tenantId: elegido.tenantId };
  }

  private async _buscarAusenciaExistente(
    dto: SyncAusenciaRrhhDto,
    personalId: string,
  ) {
    if (dto.ausenciaId) {
      const [row] = await this.db
        .select({
          id: ausencias.id,
          refExternaRrhh: ausencias.refExternaRrhh,
        })
        .from(ausencias)
        .where(
          and(eq(ausencias.id, dto.ausenciaId), eq(ausencias.personalId, personalId)),
        )
        .limit(1);
      return row ?? null;
    }

    if (dto.idExternoRrhh) {
      const [row] = await this.db
        .select({
          id: ausencias.id,
          refExternaRrhh: ausencias.refExternaRrhh,
        })
        .from(ausencias)
        // Por trabajador: el id externo de RRHH no es único entre organizaciones.
        .where(
          and(
            eq(ausencias.refExternaRrhh, dto.idExternoRrhh),
            eq(ausencias.personalId, personalId),
          ),
        )
        .limit(1);
      return row ?? null;
    }

    const [row] = await this.db
      .select({
        id: ausencias.id,
        refExternaRrhh: ausencias.refExternaRrhh,
      })
      .from(ausencias)
      .where(
        and(
          eq(ausencias.personalId, personalId),
          eq(ausencias.fuente, 'sync_rrhh'),
          eq(ausencias.tipo, dto.tipo),
          eq(ausencias.fechaInicio, dto.fechaInicio),
          eq(ausencias.fechaFin, dto.fechaFin),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  private async _aplicarBloqueo(
    personalId: string,
    disponibilidadAnterior: string,
    tipo: SyncAusenciaRrhhDto['tipo'],
  ): Promise<string> {
    const nueva = disponibilidadPorTipoAusencia(tipo);

    await this.db
      .update(personal)
      .set({ disponibilidad: nueva, updatedAt: new Date().toISOString() })
      .where(eq(personal.id, personalId));

    await this.db.insert(personalHistorialDisponibilidad).values({
      personalId,
      disponibilidadAnterior: disponibilidadAnterior as
        | 'disponible'
        | 'asignado'
        | 'gabinete'
        | 'descanso'
        | 'vacaciones'
        | 'ausente'
        | 'inactivo',
      disponibilidadNueva: nueva,
      motivo: `HU-10: ausencia ${tipo} sincronizada desde RRHH`,
      registradoPor: null,
    });

    return nueva;
  }

  private async _recalcularDisponibilidad(personalId: string): Promise<string> {
    const hoy = format(new Date(), 'yyyy-MM-dd');

    const [activa] = await this.db
      .select({ tipo: ausencias.tipo })
      .from(ausencias)
      .where(
        and(
          eq(ausencias.personalId, personalId),
          eq(ausencias.estado, 'aprobada'),
          lte(ausencias.fechaInicio, hoy),
          gte(ausencias.fechaFin, hoy),
        ),
      )
      .orderBy(sql`${ausencias.fechaInicio} DESC`)
      .limit(1);

    const nueva = activa
      ? disponibilidadPorTipoAusencia(
          activa.tipo as SyncAusenciaRrhhDto['tipo'],
        )
      : 'disponible';

    const [actual] = await this.db
      .select({ disponibilidad: personal.disponibilidad })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (actual?.disponibilidad === nueva) return nueva;

    await this.db
      .update(personal)
      .set({ disponibilidad: nueva, updatedAt: new Date().toISOString() })
      .where(eq(personal.id, personalId));

    if (actual) {
      await this.db.insert(personalHistorialDisponibilidad).values({
        personalId,
        disponibilidadAnterior: actual.disponibilidad,
        disponibilidadNueva: nueva,
        motivo: 'HU-10: ausencia RRHH cancelada o rechazada — recálculo',
        registradoPor: null,
      });
    }

    return nueva;
  }

  private async _calcularProyectosAfectados(
    personalId: string,
    fechaInicio: string,
    fechaFin: string,
  ): Promise<ImpactoProyectoResult[]> {
    const asignaciones = await this.db
      .select({
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
        fechaFin: proyectos.fechaFin,
        puntosTotalesMonitoreo: proyectos.puntosTotalesMonitoreo,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          eq(proyectos.estado, 'activo'),
          lte(proyectos.fechaInicio, fechaFin),
          gte(proyectos.fechaFin, fechaInicio),
        ),
      );

    const resultados: ImpactoProyectoResult[] = [];
    const diasAusencia = diasInclusivosEntreFechas(fechaInicio, fechaFin);

    for (const asig of asignaciones) {
      const [metaRow] = await this.db
        .select({
          puntosAsignados: sum(proyectoMetasMonitoreo.puntosRequeridos),
        })
        .from(proyectoMetasMonitoreo)
        .where(eq(proyectoMetasMonitoreo.proyectoId, asig.proyectoId));

      const [countRow] = await this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(proyectoPersonal)
        .where(
          and(
            eq(proyectoPersonal.proyectoId, asig.proyectoId),
            isNull(proyectoPersonal.fechaDesasignacion),
          ),
        );

      resultados.push(
        calcularImpactoProyecto({
          proyectoId: asig.proyectoId,
          proyectoNombre: asig.proyectoNombre,
          fechaFinActual: asig.fechaFin,
          puntosTotalesMonitoreo: asig.puntosTotalesMonitoreo,
          puntosAsignadosMetas: Number(metaRow?.puntosAsignados ?? 0),
          monitoristasAsignados: Number(countRow?.total ?? 0),
          diasAusencia,
        }),
      );
    }

    return resultados;
  }
}
