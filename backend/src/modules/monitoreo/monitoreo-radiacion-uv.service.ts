import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, ilike, isNull, or } from 'drizzle-orm';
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
  proyectoEquipos,
  tiposEquipo,
} from '../../db/schema/equipos';
import { personal, usuarios } from '../../db/schema/auth';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { DB } from '../../db/tokens';
import { GuardarFichaRadiacionUvDto } from './dto/guardar-ficha-radiacion-uv.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import {
  calcularPromedioUva,
  catalogoRadiacionUv,
  descripcionAmbienteUvVacia,
  esMedidorUvTipoNombre,
  exposicionUvVacia,
  medicionesUvaVacias,
  medidasProteccionUvVacias,
  type MedicionesUva,
} from './radiacion-uv.constants';
import { CodigosFichaService } from './codigos-ficha.service';
import { filtroPrograma } from '../../common/programa-contexto';
import { usarInventarioDelEspacioEnCampo } from '../../common/equipos-campo';

const AGENTE_RADIACION_UV = 'Radiación UV';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoRadiacionUvService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  obtenerCatalogo() {
    return catalogoRadiacionUv();
  }

  async buscarEquiposProyecto(proyectoId: string, query?: string) {
    const inventarioDelEspacio = usarInventarioDelEspacioEnCampo();
    const conditions = [
      eq(equipos.activo, true),
      filtroPrograma(equipos.programaId),
    ];
    if (!inventarioDelEspacio) {
      conditions.push(
        eq(proyectoEquipos.proyectoId, proyectoId),
        isNull(proyectoEquipos.fechaDevolucion),
      );
    }
    if (query?.trim()) {
      const termino = `%${query.trim()}%`;
      conditions.push(
        or(
          ilike(equipos.numeroSerie, termino),
          ilike(equipos.nombreModelo, termino),
          ilike(equipos.marca, termino),
          ilike(tiposEquipo.nombre, termino),
        )!,
      );
    }

    const columnas = {
      id: equipos.id,
      numeroSerie: equipos.numeroSerie,
      marca: equipos.marca,
      modelo: equipos.nombreModelo,
      tipoEquipoId: equipos.tipoEquipoId,
      tipoNombre: tiposEquipo.nombre,
      estadoCalibracion: equipos.estadoCalibracion,
      estadoOperatividad: equipos.estadoOperatividad,
      fechaProximaCalibracion: equipos.fechaProximaCalibracion,
    };
    if (inventarioDelEspacio) {
      const rows = await this.db
        .select(columnas)
        .from(equipos)
        .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
        .where(and(...conditions))
        .orderBy(equipos.numeroSerie);
      return rows.filter((r) => esMedidorUvTipoNombre(r.tipoNombre));
    }

    const rows = await this.db
      .select(columnas)
      .from(proyectoEquipos)
      .innerJoin(equipos, eq(proyectoEquipos.equipoId, equipos.id))
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(...conditions))
      .orderBy(equipos.numeroSerie)
      .limit(100);

    return rows.filter((r) => esMedidorUvTipoNombre(r.tipoNombre));
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_RADIACION_UV,
    );
    return { codigoCadena };
  }

  async obtenerPrefill(
    proyectoId: string,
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
      .innerJoin(
        proyectos,
        and(
          eq(proyectos.id, proyectoId),
          eq(proyectos.programaId, agentesMonitoreo.programaId),
          eq(proyectos.tenantId, agentesMonitoreo.tenantId),
        ),
      )
      .where(eq(agentesMonitoreo.nombre, AGENTE_RADIACION_UV))
      .limit(1);
    if (!agente)
      throw new NotFoundException('Agente Radiación UV no configurado');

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
          nombreCompleto: `${p.nombres} ${p.apellidos}`.trim(),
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
      catalogo: catalogoRadiacionUv(),
      trabajador,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena: '',
      monitorista,
      datosPorDefecto: {
        horarioTrabajo: '07:00 - 19:00',
        medicionesUva: medicionesUvaVacias(),
        antiguedadPuesto: '',
        tiempoExpDiaria: '',
        horaEvaluacion: '',
        descripcionAmbiente: descripcionAmbienteUvVacia(),
        exposicion: exposicionUvVacia(),
        medidasProteccion: medidasProteccionUvVacias(),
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
      .where(
        and(
          eq(equipos.id, equipoId),
          eq(equipos.activo, true),
          filtroPrograma(equipos.programaId),
        ),
      )
      .limit(1);

    if (!row) throw new BadRequestException('Equipo no encontrado o inactivo.');
    if (!esMedidorUvTipoNombre(row.tipoNombre)) {
      throw new BadRequestException(
        `El equipo ${row.numeroSerie} no es un medidor de radiación UV.`,
      );
    }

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

  private validarFirmas(dto: GuardarFichaRadiacionUvDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.equipoId) {
      throw new BadRequestException('Debe registrar el equipo de medición UV.');
    }
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del colaborador son obligatorios.',
      );
    }
    if (!dto.puestoEvaluado?.trim()) {
      throw new BadRequestException('El puesto de trabajo es obligatorio.');
    }
    if (!dto.areaEvaluado?.trim()) {
      throw new BadRequestException('El área es obligatoria.');
    }
    if (!dto.puntoMonitoreo?.trim()) {
      throw new BadRequestException('La zona donde labora es obligatoria.');
    }
  }

  async guardar(dto: GuardarFichaRadiacionUvDto, usuarioId?: string | null) {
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
    const datosAgente = { ...dto.datosAgente, empresa: EMPRESA_DEFAULT };
    const medRaw = (datosAgente['medicionesUva'] ?? {}) as MedicionesUva;
    const promedio = calcularPromedioUva(medRaw);
    if (promedio != null) {
      datosAgente['medicionesUva'] = { ...medRaw, promedio: String(promedio) };
    }

    const horarioTrabajo = String(datosAgente['horarioTrabajo'] ?? '').trim();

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
      dniEvaluado: dto.dniEvaluado?.trim() || null,
      nombreEvaluado: dto.nombreEvaluado?.trim() || null,
      puestoEvaluado: dto.puestoEvaluado?.trim() || null,
      areaEvaluado: dto.areaEvaluado?.trim() || null,
      puntoMonitoreo: dto.puntoMonitoreo?.trim() || null,
      valorMin: null,
      valorMax: null,
      valorPico: null,
      valorTwa: promedio != null ? String(promedio) : null,
      unidad: 'W/m²',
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
          'Debe registrar el equipo UV para crear la ficha.',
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
      horarioTrabajo: horarioTrabajo || undefined,
    };
  }
}
