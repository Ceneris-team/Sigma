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
import { proyectoEquipos } from '../../db/schema/equipos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaDisergonomicosDto } from './dto/guardar-ficha-disergonomicos.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  FACTORES_DISERGONOMICOS,
  respuestasFactoresVacias,
} from './disergonomicos-factores.constants';
import { CodigosFichaService } from './codigos-ficha.service';

const AGENTE_DISERGONOMICOS = 'F. Disergonómicos';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoDisergonomicosService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  obtenerCatalogo() {
    return { factores: FACTORES_DISERGONOMICOS };
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
    tipoDisergonomico: 'general' | 'pantallas' = 'general',
  ): Promise<{ codigoCadena: string }> {
    const subtipo = tipoDisergonomico === 'pantallas' ? 'PVD' : '';
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_DISERGONOMICOS,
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
      .where(eq(agentesMonitoreo.nombre, AGENTE_DISERGONOMICOS))
      .limit(1);
    if (!agente)
      throw new NotFoundException('Agente F. Disergonómicos no configurado');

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

    // El código no se reserva aquí: cada precarga gastaría un correlativo y aún
    // no se conoce la variante (general/PVD). Lo asigna `guardar`.
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_DEFAULT,
      catalogo: { factores: FACTORES_DISERGONOMICOS },
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena: '',
      trabajador,
      datosPorDefecto: {
        factoresRiesgo: respuestasFactoresVacias(),
        tareasPuesto: Array.from({ length: 5 }, (_, i) => ({
          item: String(i + 1).padStart(2, '0'),
          descripcion: '',
          duracion: '',
        })),
        descripcionAreaTrabajo: '',
        posturasForzadas: Array.from({ length: 4 }, () => ({
          observacion: '',
          tiempo: '',
        })),
        tareasRepetitivas: {
          cuello: {
            extension: '',
            flexion: '',
            torsion: '',
            inclinacionLateral: '',
          },
          brazo: { extension: '', flexion: '' },
          muneca: { extension: '', flexion: '', supinacionPronacion: '' },
          esfuerzoMano: { tareaLigera: '', tareaDura: '', casiMaximo: '' },
        },
        manipulacionCarga: {},
        mobiliarioHerramientas: Array.from({ length: 4 }, (_, i) => ({
          numero: String(i + 1).padStart(2, '0'),
          descripcion: '',
        })),
      },
    };
  }

  private async resolverEquipoId(
    proyectoId: string,
    equipoId?: string,
  ): Promise<string> {
    if (equipoId) return equipoId;
    const [asig] = await this.db
      .select({ equipoId: proyectoEquipos.equipoId })
      .from(proyectoEquipos)
      .where(
        and(
          eq(proyectoEquipos.proyectoId, proyectoId),
          isNull(proyectoEquipos.fechaDevolucion),
        ),
      )
      .limit(1);
    if (!asig) {
      throw new BadRequestException(
        'Asigne al menos un equipo al proyecto para registrar la ficha de factores disergonómicos.',
      );
    }
    return asig.equipoId;
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaFin <= horaInicio) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  private validarFirmas(dto: GuardarFichaDisergonomicosDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del trabajador son obligatorios.',
      );
    }
    if (!dto.areaEvaluado?.trim()) {
      throw new BadRequestException('El área del trabajador es obligatoria.');
    }
  }

  async guardar(dto: GuardarFichaDisergonomicosDto, usuarioId?: string | null) {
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

    const equipoId = await this.resolverEquipoId(dto.proyectoId, dto.equipoId);

    const datos = dto.datosAgente ?? {};
    const tipoDisergonomico: 'general' | 'pantallas' =
      datos['tipoDisergonomico'] === 'pantallas' ? 'pantallas' : 'general';

    // El código del cliente no se usa: puede venir de otro proyecto o repetirse
    // en dos envíos. Una ficha guardada conserva el suyo mientras siga en el
    // mismo proyecto.
    let codigoCadena = '';
    if (dto.fichaId) {
      const [existente] = await this.db
        .select({
          proyectoId: fichasMonitoreo.proyectoId,
          codigoCadena: fichasMonitoreo.codigoCadena,
        })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, dto.fichaId))
        .limit(1);
      if (!existente) throw new NotFoundException('Ficha no encontrada');
      if (existente.proyectoId === dto.proyectoId)
        codigoCadena = existente.codigoCadena?.trim() ?? '';
    }
    if (!codigoCadena) {
      codigoCadena = (
        await this.generarCodigoEvaluacion(
          dto.proyectoId,
          dto.agenteId,
          tipoDisergonomico,
        )
      ).codigoCadena;
    }

    const datosAgente = { ...dto.datosAgente, empresa: EMPRESA_DEFAULT };

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      equipoId,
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
      unidad: '—',
      limitePermisible: null,
      superaLimite: false,
      notasCampo: dto.notasCampo ?? null,
      codigoCadena,
      estado: 'borrador' as const,
      updatedAt: new Date().toISOString(),
    };

    let fichaId = dto.fichaId;
    if (fichaId) {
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
