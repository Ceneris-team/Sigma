import { filtroEquipoOperativoCampo } from '../../common/equipos-campo';
import { textoAgente } from './texto-agente';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import {
  agentesMonitoreo,
  proyectoPersonal,
  proyectos,
  sedesMineras,
} from '../../db/schema/proyectos';
import {
  certificadosCalibracion,
  equipos,
  tiposEquipo,
} from '../../db/schema/equipos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaEstresTermicoCalorDto } from './dto/guardar-ficha-estres-termico-calor.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { CodigosFichaService } from './codigos-ficha.service';

const AGENTE_ET_CALOR = 'Estrés Térmico por Calor';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoEstresTermicoCalorService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_ET_CALOR,
    );
    return { codigoCadena };
  }

  async obtenerPrefill(proyectoId: string, dni?: string) {
    const [row] = await this.db
      .select({
        proyectoId: proyectos.id,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        sedeId: sedesMineras.id,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(and(eq(proyectos.id, proyectoId), filtroProyectoCompartidoCampo()))
      .limit(1);
    if (!row) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .innerJoin(
        proyectos,
        and(
          eq(proyectos.id, proyectoId),
          eq(proyectos.programaId, agentesMonitoreo.programaId),
          eq(proyectos.tenantId, agentesMonitoreo.tenantId),
        ),
      )
      .where(eq(agentesMonitoreo.nombre, AGENTE_ET_CALOR))
      .limit(1);
    if (!agente)
      throw new NotFoundException(
        'Agente Estrés Térmico por Calor no configurado',
      );

    let trabajador: Record<string, string | null> | null = null;
    if (dni?.trim()) {
      const [p] = await this.db
        .select({
          id: personal.id,
          dni: personal.dni,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          cargo: personal.cargo,
          area: personal.areaNombre,
        })
        .from(personal)
        .where(
          and(eq(personal.dni, dni.trim()), filtroPersonalCompartidoCampo()),
        )
        .limit(1);
      if (p) {
        const [asig] = await this.db
          .select({ id: proyectoPersonal.id })
          .from(proyectoPersonal)
          .where(
            and(
              eq(proyectoPersonal.proyectoId, proyectoId),
              eq(proyectoPersonal.personalId, p.id),
              isNull(proyectoPersonal.fechaDesasignacion),
            ),
          )
          .limit(1);
        trabajador = {
          personalId: p.id,
          dni: p.dni,
          nombre: `${p.nombres} ${p.apellidos}`.trim(),
          puesto: p.cargo,
          area: resolverAreaPersonal(p.area),
          asignadoAlProyecto: asig ? 'si' : 'no',
        };
      }
    }

    // El código no se reserva aquí (gastaría un correlativo por precarga): lo asigna `guardar`.
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_DEFAULT,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena: '',
      trabajador,
    };
  }

  async validarEquipo(equipoId: string) {
    const [row] = await this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        modelo: equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        tipoNombre: tiposEquipo.nombre,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(eq(equipos.id, equipoId), filtroEquipoOperativoCampo()))
      .limit(1);

    if (!row)
      throw new BadRequestException(
        'Equipo no encontrado o inactivo. Seleccione un equipo operativo.',
      );

    const [cert] = await this.db
      .select({
        numeroCertificado: certificadosCalibracion.numeroCertificado,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(certificadosCalibracion)
      .where(
        and(
          eq(certificadosCalibracion.equipoId, equipoId),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .limit(1);

    return {
      id: row.id,
      numeroSerie: row.numeroSerie,
      marca: row.marca,
      modelo: row.modelo,
      tipo: row.tipoNombre,
      estadoCalibracion: row.estadoCalibracion,
      certificadoVigente: cert ?? null,
    };
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaFin <= horaInicio) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  private validarFirmas(dto: GuardarFichaEstresTermicoCalorDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    const monIni = textoAgente(dto.datosAgente?.['horaMonitoreoInicio']).trim();
    const monFin = textoAgente(dto.datosAgente?.['horaMonitoreoFin']).trim();
    if (monIni && monFin && monFin <= monIni) {
      throw new BadRequestException(
        'La hora de fin de monitoreo debe ser posterior a la de inicio.',
      );
    }
    if (!dto.equipoId) {
      throw new BadRequestException('Debe registrar el equipo de medición.');
    }
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del trabajador son obligatorios.',
      );
    }
  }

  async guardar(
    dto: GuardarFichaEstresTermicoCalorDto,
    usuarioId?: string | null,
  ) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    const estricto = dto.accion === 'firmas';
    if (estricto) this.validarFirmas(dto);
    else if (dto.horaInicio && dto.horaFin)
      this.validarHoras(dto.horaInicio, dto.horaFin);

    if (dto.equipoId) await this.validarEquipo(dto.equipoId);

    const codigoCadena =
      (await this.codigosFichaService.codigoDeFicha(
        dto.fichaId,
        dto.proyectoId,
      )) ||
      (await this.generarCodigoEvaluacion(dto.proyectoId, dto.agenteId))
        .codigoCadena;
    const datosAgente: Record<string, unknown> = {
      ...dto.datosAgente,
      empresa: EMPRESA_DEFAULT,
    };

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      equipoId: dto.equipoId,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: dto.dniEvaluado ?? null,
      nombreEvaluado: (dto.nombreEvaluado ?? '').trim() || null,
      puestoEvaluado: dto.puestoEvaluado ?? null,
      areaEvaluado: dto.areaEvaluado ?? null,
      puntoMonitoreo: dto.puntoMonitoreo ?? null,
      valorMin: null,
      valorMax: null,
      valorPico: null,
      valorTwa: null,
      unidad: '°C',
      limitePermisible: null,
      superaLimite: false,
      notasCampo: dto.notasCampo ?? null,
      codigoCadena,
      estado: 'borrador' as const,
      updatedAt: new Date().toISOString(),
    };

    let fichaId = dto.fichaId;
    if (fichaId) {
      const [existente] = await this.db
        .select({ id: fichasMonitoreo.id })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);
      if (!existente) throw new NotFoundException('Ficha no encontrada');
      await this.db
        .update(fichasMonitoreo)
        .set(valores)
        .where(eq(fichasMonitoreo.id, fichaId));
    } else {
      if (!dto.equipoId) {
        throw new BadRequestException(
          'Debe registrar el equipo para crear la ficha.',
        );
      }
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          equipoId: dto.equipoId,
          creadoPor: usuarioId ?? null,
          pendienteOffline: false,
        })
        .returning({ id: fichasMonitoreo.id });
      fichaId = nueva.id;
    }

    return {
      fichaId,
      codigoCadena,
      siguientePaso: estricto ? 'firmas' : 'borrador',
    };
  }
}
