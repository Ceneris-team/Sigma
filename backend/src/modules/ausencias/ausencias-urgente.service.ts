import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { and, eq, gte, isNull, lte, or, sql, sum } from 'drizzle-orm';
import * as fs from 'fs';
import * as path from 'path';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { ausencias, personalHistorialDisponibilidad } from '../../db/schema/personal';
import { proyectoMetasMonitoreo, proyectoPersonal, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { ProyectosService } from '../proyectos/proyectos.service';
import { HabilitacionesService } from '../personal/habilitaciones.service';
import { EmailService } from '../emos-sync/services/email.service';
import { CrearAusenciaUrgenteDto } from './dto/crear-ausencia-urgente.dto';
import {
  buscarAusenciaContenedora,
  mensajeConflictoAusencia,
} from './ausencias-solape.logic';
import {
  calcularImpactoProyecto,
  diasInclusivosEntreFechas,
  type ImpactoProyectoResult,
} from './ausencias-impacto.logic';
import { disponibilidadPorTipoAusencia } from './ausencias-sync.logic'; // HU-10

export interface ReemplazoSugerido {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  estadoEmo: string | null;
  habilitacionesOk: boolean;
  motivoHabilitacion: string | null;
  proyectoId: string;
  proyectoNombre: string;
  /** apto = EMO + habilitaciones + disponible; parcial = EMO vigente pero falta algún requisito */
  nivel?: 'apto' | 'parcial';
  motivoParcial?: string | null;
}

export interface PreviewAusenciaUrgenteResponse {
  trabajador: { id: string; nombre: string };
  proyectosAfectados: ImpactoProyectoResult[];
  reemplazosSugeridos: ReemplazoSugerido[];
}

export interface CrearAusenciaUrgenteResponse {
  id: string;
  mensaje: string;
  trabajador: { id: string; nombre: string };
  tipo: string;
  estado: string;
  disponibilidadBloqueada: boolean;
  proyectosAfectados: ImpactoProyectoResult[];
  reemplazosSugeridos: ReemplazoSugerido[];
  notificacionEnviada: boolean;
  notificacionDestinatarios?: string | null;
  notificacionError?: string | null;
}

@Injectable()
export class AusenciasUrgenteService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly proyectosService: ProyectosService,
    private readonly habilitacionesService: HabilitacionesService,
    private readonly emailService: EmailService,
  ) {}

  /** Simula impacto y reemplazos antes de confirmar el registro (HU-45). */
  async previewUrgente(
    personalId: string,
    fechaInicio: string,
    fechaFin: string,
  ): Promise<PreviewAusenciaUrgenteResponse> {
    const trabajador = await this._obtenerTrabajadorActivo(personalId);
    if (fechaFin < fechaInicio) {
      throw new BadRequestException('La fecha de fin debe ser mayor o igual a la de inicio.');
    }

    const proyectosAfectados = await this._calcularProyectosAfectados(
      personalId,
      fechaInicio,
      fechaFin,
    );
    const reemplazosSugeridos = await this._sugerirReemplazos(
      personalId,
      proyectosAfectados,
      fechaInicio,
      fechaFin,
    );

    return {
      trabajador: {
        id: trabajador.id,
        nombre: `${trabajador.nombres} ${trabajador.apellidos}`,
      },
      proyectosAfectados,
      reemplazosSugeridos,
    };
  }

  async crearUrgente(
    dto: CrearAusenciaUrgenteDto,
    usuarioId: string,
  ): Promise<CrearAusenciaUrgenteResponse> {
    const trabajador = await this._obtenerTrabajadorActivo(dto.personalId);

    if (dto.fechaFin < dto.fechaInicio) {
      throw new BadRequestException('La fecha de fin debe ser mayor o igual a la de inicio.');
    }

    const conflicto = await buscarAusenciaContenedora(
      this.db,
      dto.personalId,
      dto.fechaInicio,
      dto.fechaFin,
    );
    if (conflicto) {
      throw new BadRequestException(mensajeConflictoAusencia(conflicto));
    }

    const ahora = new Date().toISOString();
    // HU-10: enfermedad/emergencia = bloqueo inmediato (HU-45); permiso/vacaciones = pendiente RRHH
    const esInterrupcionInmediata =
      dto.tipo === 'enfermedad' || dto.tipo === 'emergencia';
    const estado = esInterrupcionInmediata ? 'aprobada' : 'pendiente_rrhh';

    const [ausencia] = await this.db
      .insert(ausencias)
      .values({
        personalId: dto.personalId,
        tipo: dto.tipo,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        motivo: dto.motivo ?? null,
        estado,
        solicitadoPor: usuarioId,
        validadoLiderPor: esInterrupcionInmediata ? usuarioId : null,
        validadoLiderEn: esInterrupcionInmediata ? ahora : null,
        aprobadoRrhhPor: null,
        aprobadoRrhhEn: null,
        fuente: 'manual',
      })
      .returning();

    let disponibilidadBloqueada = false;
    if (esInterrupcionInmediata) {
      await this._bloquearDisponibilidad(
        dto.personalId,
        trabajador.disponibilidad,
        usuarioId,
        dto.tipo,
      );
      disponibilidadBloqueada = true;
    }

    const proyectosAfectados = await this._calcularProyectosAfectados(
      dto.personalId,
      dto.fechaInicio,
      dto.fechaFin,
    );

    const reemplazosSugeridos = await this._sugerirReemplazos(
      dto.personalId,
      proyectosAfectados,
      dto.fechaInicio,
      dto.fechaFin,
    );

    const nombreTrabajador = `${trabajador.nombres} ${trabajador.apellidos}`;
    let notificacionEnviada = false;
    let notificacionDestinatarios: string | null = null;
    let notificacionError: string | null = null;
    // HU-45: al confirmar interrupción inmediata → correo alta prioridad a Líder, Soporte y RRHH
    if (esInterrupcionInmediata) {
      notificacionDestinatarios = this.emailService.getDestinatariosAusenciaUrgente();
      try {
        await this.emailService.enviarAlertaAusenciaUrgente({
          trabajadorNombre: nombreTrabajador,
          tipoAusencia: dto.tipo,
          fechaInicio: dto.fechaInicio,
          fechaFin: dto.fechaFin,
          proyectos: proyectosAfectados.map((p) => ({
            nombre: p.proyectoNombre,
            puntosPendientes: p.puntosPendientes,
            fechaFinProyectada: p.fechaFinProyectada,
            horasRetraso: p.horasRetrasoEstimadas,
          })),
        });
        notificacionEnviada = true;
      } catch (err) {
        notificacionError =
          err instanceof Error ? err.message : 'No se pudo enviar el correo de alerta';
        console.error('[SIGMA:HU-45] Email ausencia urgente:', err);
      }
    }

    return {
      id: ausencia.id,
      mensaje: esInterrupcionInmediata
        ? 'Ausencia registrada. Disponibilidad bloqueada de inmediato. Revise el impacto en proyectos y reemplazos sugeridos.'
        : 'Solicitud registrada en SIGMA. Queda pendiente de validación en RRHH antes de bloquear disponibilidad.',
      trabajador: { id: trabajador.id, nombre: nombreTrabajador },
      tipo: dto.tipo,
      estado,
      disponibilidadBloqueada,
      proyectosAfectados,
      reemplazosSugeridos,
      notificacionEnviada,
      notificacionDestinatarios,
      notificacionError,
    };
  }

  async adjuntarRespaldo(
    ausenciaId: string,
    archivo: Express.Multer.File,
  ): Promise<{ url: string; nombre: string }> {
    const [row] = await this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
      })
      .from(ausencias)
      .where(eq(ausencias.id, ausenciaId))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Ausencia no encontrada.');
    }

    if (row.tipo !== 'enfermedad' && row.tipo !== 'emergencia') {
      throw new BadRequestException(
        'Solo ausencias de enfermedad o emergencia admiten documento de respaldo.',
      );
    }

    const { url, nombre } = this._guardarArchivoRespaldo(archivo);

    await this.db
      .update(ausencias)
      .set({
        documentoRespaldoUrl: url,
        documentoRespaldoNombre: nombre,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(ausencias.id, ausenciaId));

    return { url, nombre };
  }

  private async _bloquearDisponibilidad(
    personalId: string,
    disponibilidadAnterior: string,
    usuarioId: string,
    tipo: string,
  ) {
    const nueva = disponibilidadPorTipoAusencia(
      tipo as 'permiso' | 'vacaciones' | 'enfermedad' | 'emergencia',
    );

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
      motivo: `HU-45: ausencia por ${tipo} registrada en tiempo real`,
      registradoPor: usuarioId,
    });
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
        sedeMineraId: proyectos.sedeMineraId,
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
          lte(proyectoPersonal.fechaAsignacion, fechaFin),
          or(
            isNull(proyectoPersonal.fechaDesasignacion),
            gte(proyectoPersonal.fechaDesasignacion, fechaInicio),
          ),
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
          monitoristasAsignados: countRow?.total ?? 0,
          diasAusencia,
        }),
      );
    }

    return resultados;
  }

  private async _sugerirReemplazos(
    personalAusenteId: string,
    proyectosAfectados: ImpactoProyectoResult[],
    fechaInicio: string,
    fechaFin: string,
  ): Promise<ReemplazoSugerido[]> {
    const sugerencias: ReemplazoSugerido[] = [];
    const vistos = new Set<string>();

    for (const impacto of proyectosAfectados) {
      const [proy] = await this.db
        .select({ sedeMineraId: proyectos.sedeMineraId })
        .from(proyectos)
        .where(eq(proyectos.id, impacto.proyectoId))
        .limit(1);

      if (!proy) continue;

      const elegibles = await this.proyectosService.obtenerPersonalElegible(
        impacto.proyectoId,
      );

      for (const e of elegibles) {
        if (e.personalId === personalAusenteId) continue;

        const key = `${impacto.proyectoId}:${e.personalId}`;
        if (vistos.has(key)) continue;

        const [ausenciaSolapa] = await this.db
          .select({ id: ausencias.id })
          .from(ausencias)
          .where(
            and(
              eq(ausencias.personalId, e.personalId),
              sql`${ausencias.estado} IN ('aprobada', 'aprobado_lider')`,
              lte(ausencias.fechaInicio, fechaFin),
              gte(ausencias.fechaFin, fechaInicio),
            ),
          )
          .limit(1);

        if (ausenciaSolapa) continue;

        const hab = await this.habilitacionesService.getHabilitacionesPorPersonal(
          e.personalId,
          { sedeMineraId: proy.sedeMineraId },
        );
        const sede = hab.sedes.find((s) => s.sedeMineraId === proy.sedeMineraId);
        const habilitacionesOk = sede?.aptoParaIngreso ?? false;
        const emoVigente =
          !!e.estadoEmo &&
          !e.estadoEmo.toLowerCase().includes('vencido') &&
          !e.estadoEmo.toLowerCase().includes('sin emo');

        if (!emoVigente) continue;

        let nivel: 'apto' | 'parcial' = 'apto';
        let motivoParcial: string | null = null;

        if (!e.elegible) {
          nivel = 'parcial';
          motivoParcial = e.motivoBloqueo ?? 'No disponible para asignación inmediata';
        } else if (!habilitacionesOk) {
          nivel = 'parcial';
          motivoParcial =
            sede?.motivoNoApto ?? sede?.documentoFaltanteOVencido ?? 'Habilitaciones incompletas en sede';
        }

        vistos.add(key);
        sugerencias.push({
          personalId: e.personalId,
          nombres: e.nombres,
          apellidos: e.apellidos,
          dni: e.dni,
          cargo: e.cargo,
          estadoEmo: e.estadoEmo,
          habilitacionesOk,
          motivoHabilitacion: habilitacionesOk ? null : motivoParcial,
          proyectoId: impacto.proyectoId,
          proyectoNombre: impacto.proyectoNombre,
          nivel,
          motivoParcial,
        });

        if (sugerencias.length >= 12) break;
      }
      if (sugerencias.length >= 12) break;
    }

    sugerencias.sort((a, b) => {
      if (a.nivel === 'apto' && b.nivel !== 'apto') return -1;
      if (a.nivel !== 'apto' && b.nivel === 'apto') return 1;
      return 0;
    });

    return sugerencias;
  }

  private async _obtenerTrabajadorActivo(personalId: string) {
    const [trabajador] = await this.db
      .select({
        id: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        disponibilidad: personal.disponibilidad,
      })
      .from(personal)
      .where(and(eq(personal.id, personalId), eq(personal.activo, true)))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException('Trabajador no encontrado o inactivo.');
    }
    return trabajador;
  }

  private _guardarArchivoRespaldo(archivo: Express.Multer.File): { url: string; nombre: string } {
    const ext = path.extname(archivo.originalname) || '.pdf';
    const nombreFinal = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}${ext}`;
    const uploadDir = path.join(process.cwd(), 'uploads', 'ausencias');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    fs.writeFileSync(path.join(uploadDir, nombreFinal), archivo.buffer);
    return {
      url: `/uploads/ausencias/${nombreFinal}`,
      nombre: archivo.originalname,
    };
  }
}
