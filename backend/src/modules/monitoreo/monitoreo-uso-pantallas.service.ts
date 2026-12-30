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
import { GuardarFichaUsoPantallasDto } from './dto/guardar-ficha-uso-pantallas.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { CodigosFichaService } from './codigos-ficha.service';

const AGENTE_USO_PANTALLAS = 'Uso de Pantallas de Visualización';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoUsoPantallasService {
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
      AGENTE_USO_PANTALLAS,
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
      .where(eq(agentesMonitoreo.nombre, AGENTE_USO_PANTALLAS))
      .limit(1);
    if (!agente)
      throw new NotFoundException(
        'Agente Uso de Pantallas de Visualización no configurado',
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
      datosPorDefecto: {
        tareasPuesto: Array.from({ length: 5 }, (_, i) => ({
          item: String(i + 1).padStart(2, '0'),
          descripcion: '',
          duracion: '',
        })),
        condicionesMobiliario: '',
        observaciones: '',
        evaluacion: respuestasEvaluacionVacias(),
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
        'Asigne al menos un equipo al proyecto para registrar la ficha.',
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

  private validarFirmas(dto: GuardarFichaUsoPantallasDto) {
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

  async guardar(dto: GuardarFichaUsoPantallasDto, usuarioId?: string | null) {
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

    const codigoCadena =
      (await this.codigosFichaService.codigoDeFicha(
        dto.fichaId,
        dto.proyectoId,
      )) ||
      (await this.generarCodigoEvaluacion(dto.proyectoId, dto.agenteId))
        .codigoCadena;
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

function respuestasEvaluacionVacias(): Record<
  string,
  { respuesta: 'si' | 'no' | null; observacion: string }
> {
  const out: Record<
    string,
    { respuesta: 'si' | 'no' | null; observacion: string }
  > = {};
  for (const cat of CATEGORIAS_EVALUACION) {
    for (const item of cat.items) {
      out[item.id] = { respuesta: null, observacion: '' };
    }
  }
  return out;
}

export const CATEGORIAS_EVALUACION = [
  {
    categoria: 'ORDENADOR',
    items: [
      {
        id: 'ordenador_1',
        texto:
          'El borde superior de la pantalla está por encima del nivel de los ojos del usuario.',
      },
      {
        id: 'ordenador_2',
        texto: 'La distancia visual entre la pantalla y los ojos es <40 cm.',
      },
      {
        id: 'ordenador_3',
        texto: 'La pantalla está situada frente al usuario.',
      },
      { id: 'ordenador_4', texto: 'El teclado está frente al usuario.' },
      {
        id: 'ordenador_5',
        texto:
          'La inclinación del teclado es ajustable y/o permanece estable en la posición elegida.',
      },
      {
        id: 'ordenador_6',
        texto:
          'La distancia horizontal entre el borde frontal de la mesa y el del teclado es <10 cm.',
      },
      {
        id: 'ordenador_7',
        texto:
          'El tamaño de la pantalla (medido diagonalmente) es <35 cm. (14") para las tareas de lectura, o <42cm. (17") para las tareas con gráficos.',
      },
      {
        id: 'ordenador_8',
        texto:
          'El accionamiento del ratón puede ser modificado para adaptarlo a las personas zurdas.',
      },
      {
        id: 'ordenador_9',
        texto:
          'Al usar el ratón, puede apoyarse el antebrazo sobre la superficie de trabajo o se estira excesivamente el brazo.',
      },
      {
        id: 'ordenador_10',
        texto:
          'El trabajador tiene dificultad para leer la información de la pantalla debido al pequeño tamaño de los caracteres, a la inestabilidad de la imagen o al ajuste inadecuado del brillo y el contraste entre el fondo de la pantalla y los caracteres.',
      },
      {
        id: 'ordenador_11',
        texto:
          'El trabajador tiene dificultad para leer documentos (en papel) durante el trabajo con pantallas de visualización, debido a factores como el tamaño de los caracteres o el contraste entre los caracteres y el fondo del documento.',
      },
    ],
  },
  {
    categoria: 'SILLA',
    items: [
      {
        id: 'silla_1',
        texto:
          'Las partes de la silla accesibles al usuario tienen rebabas, salientes o acabados que pueden producir lesiones.',
      },
      {
        id: 'silla_2',
        texto:
          'La silla es estable y no se puede volcar al apoyarse sobre el borde del asiento, el respaldo o uno de los reposabrazos.',
      },
      {
        id: 'silla_3',
        texto:
          'El asiento o el respaldo están acolchadas o son de material transpirable.',
      },
      { id: 'silla_4', texto: 'El asiento de la silla es giratorio.' },
      { id: 'silla_5', texto: 'La base de la silla tiene 5 patas con ruedas.' },
      {
        id: 'silla_6',
        texto: 'La altura del asiento es regulable estando sentado.',
      },
      {
        id: 'silla_7',
        texto: 'La inclinación del respaldo es regulable estando sentado.',
      },
      {
        id: 'silla_8',
        texto:
          'La altura del borde superior del respaldo hasta el asiento es <36 cm.',
      },
      {
        id: 'silla_9',
        texto:
          'Cuando el trabajador apoya la espalda completamente en el respaldo, el borde del asiento le presiona la parte posterior de las piernas.',
      },
      { id: 'silla_10', texto: 'La silla dispone de reposabrazos.' },
      {
        id: 'silla_11',
        texto:
          'Los reposabrazos impiden acercarse a la mesa (al tropezar con el borde de la mesa).',
      },
    ],
  },
  {
    categoria: 'MESA',
    items: [
      {
        id: 'mesa_1',
        texto:
          'Los bordes y esquinas están redondeados o hay salientes que pueden producir lesiones.',
      },
      {
        id: 'mesa_2',
        texto: 'Hay cajones o traviesas bajo la parte central del tablero.',
      },
      { id: 'mesa_3', texto: 'La mesa tiene un acabado mate y color suave.' },
      {
        id: 'mesa_4',
        texto:
          'La altura de la mesa está aproximadamente a la altura de los codos del usuario cuando está sentado.',
      },
      {
        id: 'mesa_5',
        texto:
          'El espacio libre bajo la mesa tiene una anchura <60 cm o una altura <65 cm.',
      },
      {
        id: 'mesa_6',
        texto:
          'La superficie del tablero principal es suficiente para colocar todos los elementos de trabajo y realizar la tarea cómodamente.',
      },
    ],
  },
  {
    categoria: 'ACCESORIOS',
    items: [
      {
        id: 'accesorios_1',
        texto: 'El trabajador dispone de un reposapiés en caso necesario.',
      },
      {
        id: 'accesorios_2',
        texto:
          'Existe un soporte especial o atril para los documentos en las tareas que requieren la lectura frecuente de documentos.',
      },
    ],
  },
  {
    categoria: 'ENTORNO',
    items: [
      {
        id: 'entorno_1',
        texto:
          'Los trabajadores consideran que el nivel de iluminación es suficiente para realizar la tarea con comodidad.',
      },
      {
        id: 'entorno_2',
        texto:
          'En el campo visual del trabajador hay fuentes de luz brillantes que producen deslumbramiento directo (luminaria, ventanas, lámparas, etc.)',
      },
      {
        id: 'entorno_3',
        texto:
          'En el campo visual del trabajador hay reflejos que producen deslumbramiento indirecto (desde la pantalla, teclado, mesa, equipos, etc.)',
      },
      {
        id: 'entorno_4',
        texto:
          'El nivel de ruido en la oficina es tan alto que altera la capacidad de comunicación o de concentración de los trabajadores.',
      },
      {
        id: 'entorno_5',
        texto:
          'Los trabajadores consideran inadecuada la temperatura en el lugar de trabajo.',
      },
      {
        id: 'entorno_6',
        texto:
          'En el entorno de la mesa donde está la silla del trabajador: La superficie libre mínima es <2m² o la distancia entre el borde frontal de la mesa y el obstáculo más cercano detrás del trabajador es <115 cm.',
      },
    ],
  },
  {
    categoria: 'ORGANIZACIONAL',
    items: [
      {
        id: 'organizacional_1',
        texto:
          'El trabajo permite levantarse de vez en cuando y cambiar de actividad.',
      },
      {
        id: 'organizacional_2',
        texto:
          'El trabajador ha sido formado sobre los riesgos derivados de su trabajo y las medidas preventivas relacionadas con estos.',
      },
      {
        id: 'organizacional_3',
        texto:
          'El trabajador dispone de las instrucciones de uso de sus equipos de trabajo (equipo informático, silla de trabajo, etc.) para saber cómo ajustar su puesto.',
      },
    ],
  },
] as const;
