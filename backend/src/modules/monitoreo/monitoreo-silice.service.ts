import { prepararCalculosFicha } from './calculos-ficha.util';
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
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaSiliceDto } from './dto/guardar-ficha-silice.dto';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { CodigosFichaService } from './codigos-ficha.service';

const EMPRESA_AGENTES_QUIMICOS = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoSiliceService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  /** Determina si el agente requiere L.M.P. (todos excepto Humos Met\u00e1licos). */
  private prefijoCodigoPorAgente(agenteNombre: string): 'AQ' | 'HM' {
    const n = agenteNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return n.includes('humos metalicos') || n.includes('humos met')
      ? 'HM'
      : 'AQ';
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
    agenteNombre: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      agenteNombre,
    );
    return { codigoCadena };
  }

  async obtenerPrefill(
    proyectoId: string,
    agenteNombre: string,
    dni?: string,
    usuarioId?: string | null,
  ) {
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
      .where(eq(agentesMonitoreo.nombre, agenteNombre))
      .limit(1);
    if (!agente)
      throw new NotFoundException(`Agente ${agenteNombre} no configurado`);

    let monitorista: { nombre: string } | null = null;
    if (usuarioId) {
      const [u] = await this.db
        .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
        .from(usuarios)
        .where(eq(usuarios.id, usuarioId))
        .limit(1);
      if (u) monitorista = { nombre: `${u.nombres} ${u.apellidos}`.trim() };
    }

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

    const { codigoCadena } = await this.generarCodigoEvaluacion(
      proyectoId,
      agente.id,
      agenteNombre,
    );
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_AGENTES_QUIMICOS,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena,
      monitorista,
      trabajador,
    };
  }

  async validarEquipo(
    equipoId: string,
    _proyectoId: string,
    categoriaEsperada: 'bomba' | 'calibrador' | 'otro',
  ) {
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
      .where(and(eq(equipos.id, equipoId), eq(equipos.activo, true)))
      .limit(1);

    if (!row) {
      throw new BadRequestException('Equipo no encontrado o inactivo.');
    }

    const tipoNorm = row.tipoNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let categoria: 'bomba' | 'calibrador' | 'otro' = 'otro';
    if (
      tipoNorm.includes('bomba') ||
      tipoNorm.includes('muestreo') ||
      tipoNorm.includes('partic') ||
      tipoNorm.includes('ciclo') ||
      tipoNorm.includes('quim')
    ) {
      categoria = 'bomba';
    } else if (tipoNorm.includes('calibr')) {
      categoria = 'calibrador';
    }

    if (categoriaEsperada === 'bomba') {
      if (categoria === 'calibrador') {
        throw new BadRequestException(
          `El equipo ${row.numeroSerie} no es una bomba de muestreo.`,
        );
      }
    } else if (categoriaEsperada === 'calibrador' && categoria === 'bomba') {
      throw new BadRequestException(
        `El equipo ${row.numeroSerie} no es un calibrador.`,
      );
    }

    // Calibración/asignación: aviso en UI; no bloquear guardado en campo.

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
      categoria,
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

  private validarFirmas(dto: GuardarFichaSiliceDto, requiereLmp: boolean) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.equipoId) {
      throw new BadRequestException('Debe registrar la bomba de muestreo.');
    }
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del trabajador son obligatorios.',
      );
    }
    if (
      requiereLmp &&
      dto.limitePermisible == null &&
      dto.datosAgente?.['lmp'] == null
    ) {
      throw new BadRequestException('L.M.P. (mg/m³) es obligatorio.');
    }
  }

  async guardar(dto: GuardarFichaSiliceDto, usuarioId?: string | null) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    const [agenteRow] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, dto.agenteId))
      .limit(1);
    const prefijoCodigo = this.prefijoCodigoPorAgente(agenteRow?.nombre ?? '');
    const requiereLmp = prefijoCodigo === 'AQ';

    const estricto = dto.accion === 'firmas';
    if (estricto) this.validarFirmas(dto, requiereLmp);
    else if (dto.horaInicio && dto.horaFin)
      this.validarHoras(dto.horaInicio, dto.horaFin);

    if (dto.equipoId) {
      await this.validarEquipo(dto.equipoId, dto.proyectoId, 'bomba');
    }
    if (dto.calibradorEquipoId) {
      await this.validarEquipo(
        dto.calibradorEquipoId,
        dto.proyectoId,
        'calibrador',
      );
    }

    let codigoCadena =
      dto.codigoCadena?.trim() ||
      (
        await this.generarCodigoEvaluacion(
          dto.proyectoId,
          dto.agenteId,
          agenteRow?.nombre ?? '',
        )
      ).codigoCadena;
    if (codigoCadena.length > 30) {
      codigoCadena = (
        await this.generarCodigoEvaluacion(
          dto.proyectoId,
          dto.agenteId,
          agenteRow?.nombre ?? '',
        )
      ).codigoCadena;
    }

    const datosCapturados = {
      ...dto.datosAgente,
      calibradorEquipoId: dto.calibradorEquipoId ?? null,
    };
    const { datosAgente, agenteVersionId } = await prepararCalculosFicha(
      this.db,
      {
        fichaId: dto.fichaId,
        agenteId: dto.agenteId,
        proyectoId: dto.proyectoId,
        datosAgente: datosCapturados,
      },
    );

    const lmpFromDatos = datosAgente['lmp'] ?? datosAgente['limitePermisible'];
    const limiteNum =
      dto.limitePermisible ??
      (typeof lmpFromDatos === 'number'
        ? lmpFromDatos
        : typeof lmpFromDatos === 'string'
          ? Number(lmpFromDatos)
          : undefined);

    let superaLimite = dto.superaLimite ?? false;
    const valorRef = dto.valorTwa ?? dto.valorMax;
    if (
      limiteNum != null &&
      !Number.isNaN(limiteNum) &&
      valorRef != null &&
      valorRef > limiteNum
    ) {
      superaLimite = true;
    }

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      agenteVersionId,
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
      valorMin: dto.valorMin?.toString() ?? null,
      valorMax: dto.valorMax?.toString() ?? null,
      valorPico: dto.valorPico?.toString() ?? null,
      valorTwa: dto.valorTwa?.toString() ?? null,
      unidad: 'mg/m³',
      limitePermisible:
        limiteNum != null && !Number.isNaN(limiteNum)
          ? String(limiteNum)
          : null,
      superaLimite,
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
          'Debe registrar la bomba de muestreo para crear la ficha.',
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
