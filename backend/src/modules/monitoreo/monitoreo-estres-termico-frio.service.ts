import { filtroEquipoOperativoCampo } from '../../common/equipos-campo';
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
import { GuardarFichaEstresTermicoFrioDto } from './dto/guardar-ficha-estres-termico-frio.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { CodigosFichaService } from './codigos-ficha.service';

const AGENTE_ET_FRIO = 'Estrés Térmico por Frío';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

export const CATALOGO_ICL_ROPA: Array<{
  id: string;
  descripcion: string;
  valor: number | string;
}> = [
  {
    id: 'icl_01',
    descripcion:
      'Calzoncillos, camisa de manga corta, pantalones ajustados, calcetines hasta la pantorrilla, zapatos.',
    valor: 0.5,
  },
  {
    id: 'icl_02',
    descripcion:
      'Calzoncillos, camisa, pantalones ajustados, calcetines, zapatos.',
    valor: 0.6,
  },
  {
    id: 'icl_03',
    descripcion: 'Calzoncillos, overoles, calcetines, zapatos.',
    valor: 0.7,
  },
  {
    id: 'icl_04',
    descripcion: 'Calzoncillos, camisa, overol, calcetines, zapatos.',
    valor: 0.8,
  },
  {
    id: 'icl_05',
    descripcion: 'Calzoncillos, camisa, pantalones, bata, calcetines, zapatos.',
    valor: 0.9,
  },
  {
    id: 'icl_06',
    descripcion:
      'Calzoncillos, camiseta, calzoncillos, camisa, overoles, calcetines hasta la pantorrilla, zapatos.',
    valor: 1.0,
  },
  {
    id: 'icl_07',
    descripcion:
      'Calzoncillos, camiseta, camisa, pantalones, chaqueta, chaleco, calcetines, zapatos.',
    valor: 1.1,
  },
  {
    id: 'icl_08',
    descripcion:
      'Calzoncillos, camisa, pantalones, chaqueta, overoles, calcetines, zapatos.',
    valor: 1.3,
  },
  {
    id: 'icl_09',
    descripcion:
      'Camiseta interior, calzoncillos, pantalones aislantes, chaqueta aislante, calcetines, zapatos.',
    valor: 1.4,
  },
  {
    id: 'icl_10',
    descripcion:
      'Calzoncillos, camiseta, camisa, pantalones ajustados, overoles aislantes, calcetines hasta la pantorrilla, zapatos.',
    valor: 1.5,
  },
  {
    id: 'icl_11',
    descripcion:
      'Calzoncillos, camiseta, camisa, pantalones, chaqueta, sobrecamisa, gorro, guantes, calcetines, zapatos.',
    valor: 1.6,
  },
  {
    id: 'icl_12',
    descripcion:
      'Calzoncillos, camiseta, camisa, pantalones, chaqueta, sobrecamisa, sobrepantalones, calcetines, zapatos.',
    valor: 1.9,
  },
  {
    id: 'icl_13',
    descripcion:
      'Calzoncillos, camiseta, camisa, pantalones, chaqueta, sobrecamisa, sobrepantalones, calcetines, zapatos, sombrero, guantes.',
    valor: 2.0,
  },
  {
    id: 'icl_14',
    descripcion:
      'Camiseta interior, calzoncillos, pantalones aislantes, chaqueta aislante, sobrepantalones, sobrechaqueta, calcetines, zapatos.',
    valor: 2.2,
  },
  {
    id: 'icl_15',
    descripcion:
      'Camiseta interior, calzoncillos, pantalones aislantes, chaqueta aislante, sobrepantalones, sobrechaqueta, calcetines, zapatos, gorro, guantes.',
    valor: 2.6,
  },
  {
    id: 'icl_16',
    descripcion: 'Sistemas de vestimenta ártica.',
    valor: '3 a 4.5',
  },
  {
    id: 'icl_17',
    descripcion: 'Sacos de dormir.',
    valor: '3 a 9',
  },
];

export const CATALOGO_TASA_METABOLICA = [
  { id: 'tm_01', descripcion: 'Descansando, sentado.', valor: 65 },
  {
    id: 'tm_02',
    descripcion:
      'Trabajo manual ligero (escritura, mecanografía, dibujo); inspección, montaje o clasificación de materiales muy ligeros.',
    valor: 80,
  },
  {
    id: 'tm_03',
    descripcion:
      'Trabajo manual (pequeñas herramientas de banco); trabajo de brazos (conducción de vehículo en condiciones normales, funcionamiento del interruptor de pie o pedal); mecanizado con herramientas de baja potencia; paseo ligero.',
    valor: 100,
  },
  {
    id: 'tm_04',
    descripcion:
      'Trabajo de manos y brazos a ritmo moderado; montaje y ensamble de piezas de material ligero.',
    valor: 140,
  },
  {
    id: 'tm_05',
    descripcion:
      'Trabajo sostenido de manos y brazos (martillar clavos, limar); trabajo con equipos y herramientas ligeras; trabajo de brazos y piernas (operación de tractores, camiones o equipos de construcción).',
    valor: 165,
  },
  {
    id: 'tm_06',
    descripcion:
      'Trabajo de brazos y tronco; trabajar con martillo neumático; manipulación intermitente de material moderadamente pesado; empujar o tirar carros o carretillas de peso ligero; caminar a una velocidad de 4 km/h a 5 km/h; conducción de motos de nieve.',
    valor: 175,
  },
  {
    id: 'tm_07',
    descripcion:
      'Trabajo intenso de brazos y tronco; llevar material pesado; palear con mazo; tala de árboles con motosierra; cortar césped a mano; excavación; caminar a 5 km/h a 6 km/h; empujar o tirar carros de mano o carretillas muy cargadas; astillado de piezas fundidas; colocación de bloques de hormigón; moto de nieve en terreno pesado.',
    valor: 230,
  },
  {
    id: 'tm_08',
    descripcion:
      'Actividad muy intensa a ritmo rápido al máximo; trabajar con hacha; palear o cavar intensamente; subir escaleras, rampas o escaleras; caminar rápidamente con pequeños pasos; correr; caminar a una velocidad superior a 6 km/h; caminando en nieve profunda y suelta.',
    valor: 290,
  },
  {
    id: 'tm_09',
    descripcion:
      'Actividad muy intensa sostenida sin interrupciones; trabajos de emergencia y rescate de alta intensidad.',
    valor: 400,
  },
];

@Injectable()
export class MonitoreoEstresTermicoFrioService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  obtenerCatalogos() {
    return {
      iclRopa: CATALOGO_ICL_ROPA,
      tasaMetabolica: CATALOGO_TASA_METABOLICA,
    };
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_ET_FRIO,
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
      .where(eq(agentesMonitoreo.nombre, AGENTE_ET_FRIO))
      .limit(1);
    if (!agente)
      throw new NotFoundException(
        'Agente Estrés Térmico por Frío no configurado',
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
      catalogos: this.obtenerCatalogos(),
      datosPorDefecto: {
        condicionesAtmosfericas: '',
        lugarActividad: '',
        condicionTecho: null,
        calefaccionTipo: '',
        calefaccionFrecuencia: '',
        descripcionPrenda: '',
        iclId: null,
        partesNoCubiertas: '',
        prendaExteriorExterior: null,
        actividadesRealizadas: '',
        mediciones: [],
        observaciones: '',
        tasaMetabolicaId: null,
      },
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

  private validarFirmas(dto: GuardarFichaEstresTermicoFrioDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del trabajador son obligatorios.',
      );
    }
  }

  async guardar(
    dto: GuardarFichaEstresTermicoFrioDto,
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
    if (dto.equipoId2) await this.validarEquipo(dto.equipoId2);

    const codigoCadena =
      (await this.codigosFichaService.codigoDeFicha(
        dto.fichaId,
        dto.proyectoId,
      )) ||
      (await this.generarCodigoEvaluacion(dto.proyectoId, dto.agenteId))
        .codigoCadena;
    const datosAgente = {
      ...dto.datosAgente,
      empresa: EMPRESA_DEFAULT,
      // La ficha solo tiene columna para un equipo; la cadena de custodia lee
      // el segundo de aquí.
      equipo2Id: dto.equipoId2 ?? null,
    };

    const valoresBase = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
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
        .set({ ...valoresBase, equipoId: dto.equipoId! })
        .where(eq(fichasMonitoreo.id, fichaId));
    } else {
      if (!dto.equipoId) {
        throw new BadRequestException(
          'Debe registrar al menos el equipo 1 para crear la ficha.',
        );
      }
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valoresBase,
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
