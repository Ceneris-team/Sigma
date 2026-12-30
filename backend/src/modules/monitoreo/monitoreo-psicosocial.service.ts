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
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaPsicosocialDto } from './dto/guardar-ficha-psicosocial.dto';
import { obtenerEquipoIdNoAplicaMonitoreo } from './monitoreo-equipo-no-aplica.util';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import {
  APARTADO_1,
  APARTADO_2,
  APARTADO_4,
  APARTADO_5_DOMESTICO,
  APARTADO_6,
  catalogoPsicosocial,
  respuestasFrecuenciaVacias,
  respuestasPreocupacionVacias,
} from './psicosocial-cuestionario.constants';
import { CodigosFichaService } from './codigos-ficha.service';

const AGENTE_PSICOSOCIAL = 'F. Psicosociales';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoPsicosocialService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  obtenerCatalogo() {
    return catalogoPsicosocial();
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_PSICOSOCIAL,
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
      .where(eq(agentesMonitoreo.nombre, AGENTE_PSICOSOCIAL))
      .limit(1);
    if (!agente)
      throw new NotFoundException('Agente F. Psicosociales no configurado');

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

    const frecuencia = {
      ...respuestasFrecuenciaVacias(APARTADO_1),
      ...respuestasFrecuenciaVacias(APARTADO_2),
      ...respuestasFrecuenciaVacias(APARTADO_4),
      ...respuestasFrecuenciaVacias(APARTADO_5_DOMESTICO),
      ...respuestasFrecuenciaVacias(APARTADO_6),
    };

    return {
      agente,
      empresa: EMPRESA_DEFAULT,
      catalogo: catalogoPsicosocial(),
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
        tareasPuesto: Array.from({ length: 8 }, (_, i) => ({
          item: String(i + 1).padStart(2, '0'),
          descripcion: '',
          duracionPct: '',
        })),
        apartado1: respuestasFrecuenciaVacias(APARTADO_1),
        apartado2: respuestasFrecuenciaVacias(APARTADO_2),
        apartado3: respuestasPreocupacionVacias(),
        apartado4: respuestasFrecuenciaVacias(APARTADO_4),
        apartado5TrabajoDomestico: null,
        apartado5: respuestasFrecuenciaVacias(APARTADO_5_DOMESTICO),
        apartado6: respuestasFrecuenciaVacias(APARTADO_6),
        cambiosPuesto: '',
        observacionesCuestionario: '',
        respuestasFrecuencia: frecuencia,
      },
    };
  }

  /** "Apellidos, Nombres" del usuario indicado, preferiendo los datos de
   *  planilla (`personal`) sobre los de la cuenta. Null si no se puede resolver. */
  private async nombreMonitoristaUsuario(
    usuarioId?: string | null,
  ): Promise<string | null> {
    if (!usuarioId) return null;
    const [row] = await this.db
      .select({
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        planillaNombres: personal.nombres,
        planillaApellidos: personal.apellidos,
      })
      .from(usuarios)
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    if (!row) return null;

    const limpiar = (s: string | null) =>
      (s ?? '').replace(/^[,\s]+|[,\s]+$/g, '').trim();
    const planilla = [
      limpiar(row.planillaApellidos),
      limpiar(row.planillaNombres),
    ]
      .filter(Boolean)
      .join(', ');
    const cuenta = [limpiar(row.apellidos), limpiar(row.nombres)]
      .filter(Boolean)
      .join(', ');
    return planilla || cuenta || null;
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaFin <= horaInicio) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  private validarFirmas(dto: GuardarFichaPsicosocialDto) {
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

  async guardar(dto: GuardarFichaPsicosocialDto, usuarioId?: string | null) {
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

    const equipoId = await obtenerEquipoIdNoAplicaMonitoreo(this.db);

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
      equipoNoAplica: true,
    };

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
      const [existente] = await this.db
        .select({
          id: fichasMonitoreo.id,
          datosAgente: fichasMonitoreo.datosAgente,
          creadoPor: fichasMonitoreo.creadoPor,
        })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);
      if (!existente) throw new NotFoundException('Ficha no encontrada');

      // `dto.datosAgente` trae solo el cuestionario, así que al reemplazar el
      // JSON se perdía el monitorista ya estampado (y su enlace a planilla) si
      // la ficha había pasado antes por el panel de firmas.
      const previos = (existente.datosAgente ?? {}) as Record<string, unknown>;
      if (previos['monitorista'])
        datosAgente['monitorista'] = previos['monitorista'];
      if (previos['monitoristaPersonalId'])
        datosAgente['monitoristaPersonalId'] = previos['monitoristaPersonalId'];
      // Si nunca se estampó, se toma de quien creó la ficha en campo (no de quien
      // la edita ahora, que puede ser el supervisor revisando el borrador).
      if (!datosAgente['monitorista']) {
        const nombre = await this.nombreMonitoristaUsuario(
          existente.creadoPor ?? usuarioId,
        );
        if (nombre) datosAgente['monitorista'] = nombre;
      }

      await this.db
        .update(fichasMonitoreo)
        .set({ ...valores, datosAgente })
        .where(eq(fichasMonitoreo.id, fichaId));
    } else {
      // Quien llena la ficha en campo es el monitorista: su nombre queda
      // registrado desde el primer guardado, sin esperar al panel de firmas,
      // para que el PDF nunca salga con el bloque MONITORISTA en blanco.
      if (!datosAgente['monitorista']) {
        const nombre = await this.nombreMonitoristaUsuario(usuarioId);
        if (nombre) datosAgente['monitorista'] = nombre;
      }

      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          datosAgente,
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
