import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, desc, sql, inArray, isNull, lte, gte, or, ilike, like } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { oportunidadesComerciales } from '../../db/schema/comercial';
import { clientes, proyectos, proyectoPersonal, sedesMineras } from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { equipos, tiposEquipo, proyectoEquipos } from '../../db/schema/equipos';
import { DB } from '../../db/tokens';
import { ProyectosService } from '../proyectos/proyectos.service';
import { patronesEquipoPorTipoServicio } from './comercial.constants';
import {
  ActualizarEstadoOportunidadDto,
  ConvertirOportunidadDto,
  CrearOportunidadDto,
} from './dto/oportunidad.dto';

@Injectable()
export class ComercialService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly proyectosService: ProyectosService,
  ) {}

  private async _generarCodigoCotizacion(): Promise<string> {
    const anio = new Date().getFullYear().toString();
    const prefijo = `COT-${anio}-`;
    const [ultima] = await this.db
      .select({ codigo: oportunidadesComerciales.codigoCotizacion })
      .from(oportunidadesComerciales)
      .where(like(oportunidadesComerciales.codigoCotizacion, `${prefijo}%`))
      .orderBy(desc(oportunidadesComerciales.codigoCotizacion))
      .limit(1);

    let siguiente = 1;
    if (ultima?.codigo) {
      const partes = ultima.codigo.split('-');
      const num = Number(partes[partes.length - 1]);
      if (!isNaN(num)) siguiente = num + 1;
    }
    return `${prefijo}${String(siguiente).padStart(3, '0')}`;
  }

  async listarOportunidades() {
    const rows = await this.db
      .select({
        id: oportunidadesComerciales.id,
        codigoCotizacion: oportunidadesComerciales.codigoCotizacion,
        nombreCliente: oportunidadesComerciales.nombreCliente,
        clienteId: oportunidadesComerciales.clienteId,
        sedeMineraId: oportunidadesComerciales.sedeMineraId,
        tipoServicio: oportunidadesComerciales.tipoServicio,
        alcancePreliminar: oportunidadesComerciales.alcancePreliminar,
        puntosEstimados: oportunidadesComerciales.puntosEstimados,
        fechaEjecucionEstimada: oportunidadesComerciales.fechaEjecucionEstimada,
        estado: oportunidadesComerciales.estado,
        proyectoId: oportunidadesComerciales.proyectoId,
        convertidoEn: oportunidadesComerciales.convertidoEn,
        createdAt: oportunidadesComerciales.createdAt,
        updatedAt: oportunidadesComerciales.updatedAt,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
      })
      .from(oportunidadesComerciales)
      .leftJoin(clientes, eq(oportunidadesComerciales.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(oportunidadesComerciales.sedeMineraId, sedesMineras.id))
      .orderBy(desc(oportunidadesComerciales.createdAt));

    return rows;
  }

  async crearOportunidad(dto: CrearOportunidadDto, usuarioId: string | null) {
    if (dto.clienteId) {
      const [cliente] = await this.db
        .select({ id: clientes.id })
        .from(clientes)
        .where(and(eq(clientes.id, dto.clienteId), eq(clientes.activo, true)))
        .limit(1);
      if (!cliente) {
        throw new NotFoundException('Cliente no encontrado o inactivo.');
      }
    }

    const codigoCotizacion = await this._generarCodigoCotizacion();

    const [row] = await this.db
      .insert(oportunidadesComerciales)
      .values({
        codigoCotizacion,
        nombreCliente: dto.nombreCliente.trim(),
        clienteId: dto.clienteId ?? null,
        sedeMineraId: dto.sedeMineraId ?? null,
        tipoServicio: dto.tipoServicio.trim(),
        alcancePreliminar: dto.alcancePreliminar?.trim() ?? null,
        puntosEstimados: dto.puntosEstimados ?? null,
        fechaEjecucionEstimada: dto.fechaEjecucionEstimada,
        estado: dto.estado ?? 'en_cotizacion',
        creadoPor: usuarioId,
      })
      .returning();

    return row;
  }

  async actualizarEstado(id: string, dto: ActualizarEstadoOportunidadDto) {
    const [existente] = await this.db
      .select({ id: oportunidadesComerciales.id, proyectoId: oportunidadesComerciales.proyectoId })
      .from(oportunidadesComerciales)
      .where(eq(oportunidadesComerciales.id, id))
      .limit(1);

    if (!existente) {
      throw new NotFoundException('Oportunidad no encontrada.');
    }

    if (existente.proyectoId && dto.estado !== 'aprobado') {
      throw new BadRequestException(
        'No se puede cambiar el estado de una oportunidad ya convertida en proyecto.',
      );
    }

    const [row] = await this.db
      .update(oportunidadesComerciales)
      .set({
        estado: dto.estado,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(oportunidadesComerciales.id, id))
      .returning();

    return row;
  }

  async convertirEnProyecto(
    id: string,
    dto: ConvertirOportunidadDto,
    usuarioId: string | null,
  ) {
    const [oportunidad] = await this.db
      .select()
      .from(oportunidadesComerciales)
      .where(eq(oportunidadesComerciales.id, id))
      .limit(1);

    if (!oportunidad) {
      throw new NotFoundException('Oportunidad no encontrada.');
    }
    if (oportunidad.estado !== 'aprobado') {
      throw new BadRequestException(
        'Solo las oportunidades aprobadas pueden convertirse en proyecto activo.',
      );
    }
    if (oportunidad.proyectoId) {
      throw new BadRequestException('Esta oportunidad ya fue convertida en proyecto.');
    }
    if (dto.fechaFin < oportunidad.fechaEjecucionEstimada) {
      throw new BadRequestException(
        'La fecha de fin del proyecto no puede ser anterior a la fecha estimada de ejecución.',
      );
    }

    const nombreProyecto =
      dto.nombreProyecto?.trim() ||
      `${oportunidad.tipoServicio} — ${oportunidad.nombreCliente}`;

    const proyecto = await this.proyectosService.crear(
      {
        nombre: nombreProyecto,
        clienteId: dto.clienteId,
        sedeMineraId: dto.sedeMineraId,
        fechaInicio: oportunidad.fechaEjecucionEstimada,
        fechaFin: dto.fechaFin,
        tipoServicio: oportunidad.tipoServicio,
      },
      usuarioId,
    );

    if (oportunidad.puntosEstimados) {
      await this.db
        .update(proyectos)
        .set({
          puntosTotalesMonitoreo: oportunidad.puntosEstimados,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyecto.id));
    }

    const ahora = new Date().toISOString();
    const [actualizada] = await this.db
      .update(oportunidadesComerciales)
      .set({
        proyectoId: proyecto.id,
        clienteId: dto.clienteId,
        sedeMineraId: dto.sedeMineraId,
        convertidoEn: ahora,
        updatedAt: ahora,
      })
      .where(eq(oportunidadesComerciales.id, id))
      .returning();

    return { oportunidad: actualizada, proyecto };
  }

  async obtenerPreconversion(id: string) {
    const [row] = await this.db
      .select({
        id: oportunidadesComerciales.id,
        codigoCotizacion: oportunidadesComerciales.codigoCotizacion,
        nombreCliente: oportunidadesComerciales.nombreCliente,
        clienteId: oportunidadesComerciales.clienteId,
        sedeMineraId: oportunidadesComerciales.sedeMineraId,
        tipoServicio: oportunidadesComerciales.tipoServicio,
        alcancePreliminar: oportunidadesComerciales.alcancePreliminar,
        puntosEstimados: oportunidadesComerciales.puntosEstimados,
        fechaEjecucionEstimada: oportunidadesComerciales.fechaEjecucionEstimada,
        estado: oportunidadesComerciales.estado,
        proyectoId: oportunidadesComerciales.proyectoId,
        convertidoEn: oportunidadesComerciales.convertidoEn,
        createdAt: oportunidadesComerciales.createdAt,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
        proyectoCodigo: proyectos.codigo,
      })
      .from(oportunidadesComerciales)
      .leftJoin(clientes, eq(oportunidadesComerciales.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(oportunidadesComerciales.sedeMineraId, sedesMineras.id))
      .leftJoin(proyectos, eq(oportunidadesComerciales.proyectoId, proyectos.id))
      .where(eq(oportunidadesComerciales.id, id))
      .limit(1);

    if (!row) throw new NotFoundException('Oportunidad no encontrada.');
    return row;
  }

  async obtenerOportunidadConCapacidad(id: string) {
    const [oportunidad] = await this.db
      .select()
      .from(oportunidadesComerciales)
      .where(eq(oportunidadesComerciales.id, id))
      .limit(1);

    if (!oportunidad) {
      throw new NotFoundException('Oportunidad no encontrada.');
    }

    const capacidad = await this.consultarCapacidadOperativa(
      oportunidad.fechaEjecucionEstimada,
      oportunidad.tipoServicio,
      oportunidad.puntosEstimados ?? undefined,
    );

    return { oportunidad, capacidad };
  }

  async consultarCapacidadOperativa(
    fecha: string,
    tipoServicio?: string,
    puntosEstimados?: number,
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      throw new BadRequestException('La fecha debe tener formato YYYY-MM-DD.');
    }

    const estadosOperativos = ['disponible', 'asignado', 'gabinete'] as const;
    const estadosProyectoActivos = ['activo', 'en_planificacion', 'reprogramado'] as const;

    const [totalMonitoristasRow] = await this.db
      .select({ count: sql<number>`cast(count(*) as int)` })
      .from(personal)
      .where(
        and(
          eq(personal.activo, true),
          inArray(personal.disponibilidad, [...estadosOperativos]),
        ),
      );

    const ocupadosMonitoristas = await this.db
      .selectDistinct({ personalId: proyectoPersonal.personalId })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          isNull(proyectoPersonal.fechaDesasignacion),
          inArray(proyectos.estado, [...estadosProyectoActivos]),
          lte(proyectos.fechaInicio, fecha),
          gte(proyectos.fechaFin, fecha),
        ),
      );

    const totalMonitoristas = totalMonitoristasRow?.count ?? 0;
    const monitoristasOcupados = ocupadosMonitoristas.length;
    const monitoristasLibres = Math.max(0, totalMonitoristas - monitoristasOcupados);

    const [totalDosimetrosRow] = await this.db
      .select({ count: sql<number>`cast(count(*) as int)` })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          eq(equipos.activo, true),
          eq(equipos.estadoOperatividad, 'operativo'),
          or(
            ilike(tiposEquipo.nombre, '%dosimet%'),
            ilike(tiposEquipo.nombre, '%dosímet%'),
          ),
        ),
      );

    const dosimetrosAsignados = await this.db
      .selectDistinct({ equipoId: proyectoEquipos.equipoId })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
      .where(
        and(
          isNull(proyectoEquipos.fechaDevolucion),
          inArray(proyectos.estado, [...estadosProyectoActivos]),
          lte(proyectos.fechaInicio, fecha),
          gte(proyectos.fechaFin, fecha),
        ),
      );

    const totalDosimetros = totalDosimetrosRow?.count ?? 0;
    const dosimetrosOcupados = dosimetrosAsignados.length;
    const dosimetrosLibres = Math.max(0, totalDosimetros - dosimetrosOcupados);

    const ratios: number[] = [];
    if (totalMonitoristas > 0) {
      ratios.push(monitoristasLibres / totalMonitoristas);
    }
    if (totalDosimetros > 0) {
      ratios.push(dosimetrosLibres / totalDosimetros);
    }
    const porcentajeLibre =
      ratios.length > 0
        ? Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100)
        : 100;

    let recursoServicio: {
      etiqueta: string;
      total: number;
      libres: number;
      ocupados: number;
    } | null = null;

    if (tipoServicio?.trim()) {
      const { etiqueta, patrones } = patronesEquipoPorTipoServicio(tipoServicio);
      const condicionesPatron = patrones.map((p) => ilike(tiposEquipo.nombre, `%${p}%`));

      const [totalRecursoRow] = await this.db
        .select({ count: sql<number>`cast(count(*) as int)` })
        .from(equipos)
        .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
        .where(
          and(
            eq(equipos.activo, true),
            eq(equipos.estadoOperatividad, 'operativo'),
            or(...condicionesPatron),
          ),
        );

      const recursosAsignados = await this.db
        .selectDistinct({ equipoId: proyectoEquipos.equipoId })
        .from(proyectoEquipos)
        .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
        .innerJoin(equipos, eq(proyectoEquipos.equipoId, equipos.id))
        .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
        .where(
          and(
            isNull(proyectoEquipos.fechaDevolucion),
            inArray(proyectos.estado, [...estadosProyectoActivos]),
            lte(proyectos.fechaInicio, fecha),
            gte(proyectos.fechaFin, fecha),
            or(...condicionesPatron),
          ),
        );

      const total = totalRecursoRow?.count ?? 0;
      const ocupados = recursosAsignados.length;
      recursoServicio = {
        etiqueta,
        total,
        libres: Math.max(0, total - ocupados),
        ocupados,
      };
    }

    let observacionPuntos: string | null = null;
    if (puntosEstimados && puntosEstimados > 0 && monitoristasLibres > 0) {
      const puntosPorDia = 5;
      const capacidadPuntosDia = monitoristasLibres * puntosPorDia;
      if (puntosEstimados > capacidadPuntosDia) {
        observacionPuntos =
          `El alcance estimado (${puntosEstimados} pts) supera la capacidad diaria proyectada ` +
          `(${capacidadPuntosDia} pts con ${monitoristasLibres} monitorista(s) libre(s)).`;
      }
    }

    return {
      fecha,
      tipoServicio: tipoServicio?.trim() || null,
      monitoristas: {
        total: totalMonitoristas,
        libres: monitoristasLibres,
        ocupados: monitoristasOcupados,
      },
      dosimetros: {
        total: totalDosimetros,
        libres: dosimetrosLibres,
        ocupados: dosimetrosOcupados,
      },
      recursoServicio,
      puntosEstimados: puntosEstimados ?? null,
      observacionPuntos,
      porcentajeLibre,
      mensaje: `Hay ${monitoristasLibres} monitorista${monitoristasLibres === 1 ? '' : 's'} y ${dosimetrosLibres} dosímetro${dosimetrosLibres === 1 ? '' : 's'} libres para la fecha seleccionada.`,
    };
  }
}
