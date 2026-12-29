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
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaBiologicosDto } from './dto/guardar-ficha-biologicos.dto';
import { obtenerEquipoIdNoAplicaMonitoreo } from './monitoreo-equipo-no-aplica.util';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import { CodigosFichaService } from './codigos-ficha.service';

const AGENTE_BIOLOGICOS = 'Biológicos';
const EMPRESA_BIOLOGICOS = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoBiologicosService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
    tipoBiologico: 'superficie' | 'aire' = 'superficie',
  ): Promise<{ codigoCadena: string }> {
    const subtipo = tipoBiologico === 'aire' ? 'AMB' : 'SUP';
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_BIOLOGICOS,
      subtipo,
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
      .where(eq(proyectos.id, proyectoId))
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
      .innerJoin(
        proyectos,
        and(
          eq(proyectos.id, proyectoId),
          eq(proyectos.programaId, agentesMonitoreo.programaId),
          eq(proyectos.tenantId, agentesMonitoreo.tenantId),
        ),
      )
      .where(eq(agentesMonitoreo.nombre, AGENTE_BIOLOGICOS))
      .limit(1);
    if (!agente)
      throw new NotFoundException('Agente Biológicos no configurado');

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
        .where(eq(personal.dni, dni.trim()))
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
    );
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_BIOLOGICOS,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena,
      trabajador,
    };
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaInicio >= horaFin) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la hora de inicio.',
      );
    }
  }

  private validarFirmas(dto: GuardarFichaBiologicosDto) {
    const datos = dto.datosAgente ?? {};
    const colaboradorNoAplica = Boolean(datos['colaboradorNoAplica']);
    if (!colaboradorNoAplica) {
      if (!dto.dniEvaluado?.trim()) {
        throw new BadRequestException(
          'Ingrese el DNI del colaborador o marque No aplica.',
        );
      }
      if (!dto.nombreEvaluado?.trim()) {
        throw new BadRequestException(
          'Indique el nombre del colaborador o marque No aplica.',
        );
      }
    }
    if (!textoAgente(datos['area'] ?? dto.areaEvaluado).trim()) {
      throw new BadRequestException('El área es obligatoria.');
    }
    if (!textoAgente(datos['zonaEvaluada'] ?? dto.puntoMonitoreo).trim()) {
      throw new BadRequestException('La zona evaluada es obligatoria.');
    }
    this.validarHoras(dto.horaInicio, dto.horaFin);
  }

  async guardar(dto: GuardarFichaBiologicosDto, usuarioId?: string | null) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
      omitir: Boolean(dto.datosAgente?.['colaboradorNoAplica']),
    });

    const estricto = dto.accion === 'firmas';
    if (estricto) this.validarFirmas(dto);
    else if (dto.horaInicio && dto.horaFin)
      this.validarHoras(dto.horaInicio, dto.horaFin);

    const equipoId = await obtenerEquipoIdNoAplicaMonitoreo(this.db);

    const datos = { ...(dto.datosAgente ?? {}), equipoNoAplica: true };
    const colaboradorNoAplica = Boolean(datos['colaboradorNoAplica']);
    const tipoBiologico: 'superficie' | 'aire' =
      datos['tipoBiologico'] === 'aire' ? 'aire' : 'superficie';
    const siglaEsperada = tipoBiologico === 'aire' ? '-BIO-AMB-' : '-BIO-SUP-';

    let codigoCadena = dto.codigoCadena?.trim() || '';
    const esFichaNueva = !dto.fichaId;
    if (
      !codigoCadena ||
      codigoCadena.length > 30 ||
      (esFichaNueva && !codigoCadena.includes(siglaEsperada))
    ) {
      codigoCadena = (
        await this.generarCodigoEvaluacion(
          dto.proyectoId,
          dto.agenteId,
          tipoBiologico,
        )
      ).codigoCadena;
    }

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: colaboradorNoAplica ? null : (dto.personalId ?? null),
      vinculacionTipo: 'punto_fisico' as const,
      datosAgente: datos,
      equipoId,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: colaboradorNoAplica ? null : dto.dniEvaluado?.trim() || null,
      nombreEvaluado: colaboradorNoAplica
        ? null
        : dto.nombreEvaluado?.trim() || null,
      puestoEvaluado: colaboradorNoAplica
        ? null
        : dto.puestoEvaluado?.trim() || null,
      areaEvaluado:
        textoAgente(datos['area'] ?? dto.areaEvaluado).trim() || null,
      puntoMonitoreo:
        textoAgente(datos['zonaEvaluada'] ?? dto.puntoMonitoreo).trim() || null,
      valorMin: null,
      valorMax: null,
      valorPico: null,
      valorTwa: null,
      unidad: 'UFC',
      limitePermisible: null,
      superaLimite: false,
      notasCampo:
        dto.notasCampo ?? (String(datos['observaciones'] ?? '') || null),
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
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          creadoPor: usuarioId ?? null,
          createdAt: new Date().toISOString(),
        })
        .returning({
          id: fichasMonitoreo.id,
          codigoCadena: fichasMonitoreo.codigoCadena,
        });
      fichaId = nueva.id;
      codigoCadena = nueva.codigoCadena ?? codigoCadena;
    }

    return { fichaId, codigoCadena };
  }
}
