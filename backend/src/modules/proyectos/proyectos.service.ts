import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  Inject,
  UnprocessableEntityException,
} from '@nestjs/common';
import { eq, and, desc, inArray, isNull, lte, gte, ne, max, sql, ilike } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { CreateProyectoDto } from './dto/create-proyecto.dto';
import { CrearProyectoProgramaDto } from './dto/crear-proyecto-programa.dto';
import { ActualizarProyectoBasicoDto } from './dto/actualizar-proyecto-basico.dto';
import { AsignarPersonalDto } from './dto/asignar-personal.dto';
import { UpdateSedeProyectoDto } from './dto/update-sede-proyecto.dto';
import { UpdateHeadcountProyectoDto } from './dto/update-headcount-proyecto.dto';
import { ChangeEstadoProyectoDto, EstadoProyecto } from './dto/change-estado-proyecto.dto';
import {
  ProyectoResponseDto,
  ProyectoListItemDto,
  ProyectoCompletadoListItemDto,
} from './dto/proyecto-response.dto';

import * as schema from '../../db/schema';
import {
  proyectos,
  clientes,
  sedesMineras,
  sedesConfigMensual,
  proyectosHistorial,
  proyectoPersonal,
  agentesMonitoreo,
  proyectoMetasMonitoreo,
  cronogramaBloques,
  cronogramaDias,
  programas,
  contadoresCodigoProyecto,
} from '../../db/schema/proyectos';
import { RegistrarMetasDto } from './dto/registrar-metas.dto';
import { personal, usuarios } from '../../db/schema/auth';
import { esUsuarioPlaceholder } from '../../common/usuario-sistema';
import { emos } from '../../db/schema/emos';
import { ausencias, jornadasCampo } from '../../db/schema/personal';
import { proyectoEquipos } from '../../db/schema/equipos';
import { DB } from '../../db/tokens';
import { agenteDelPrograma } from '../../common/agentes-catalogo';
import {
  codigoProgramaEfectivo,
  filtroPrograma,
  programaActual,
  programaIdParaNuevo,
} from '../../common/programa-contexto';
import { CronogramaService } from '../cronograma/cronograma.service';
import { esCodigoProyectoValido, renderizarCodigoProyecto } from '../../common/codigo-proyecto';

// ── Tipos de respuesta HU-14 ──────────────────────────────────────────────────

export interface PersonalAsignadoItem {
  asignacionId: string;
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  rolEnProyecto: string | null;
  fechaAsignacion: string;
  esEncargado: boolean;
}

export interface PersonalElegibilidadItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  disponibilidad: string;
  elegible: boolean;
  motivoBloqueo: string | null;
  estadoEmo: string | null;
  proyectoConflicto: string | null;
  advertenciaAusencia: string | null;
}

export interface AgenteMonitoreoItem {
  id: string;
  nombre: string;
  descripcion: string | null;
  metaPuntosPorDia: string;
  tipoReferencia: 'puesto' | 'area' | 'fuente';
}

export interface MetaMonitoreoItem {
  id: string;
  proyectoId: string;
  agenteId: string;
  agenteNombre: string;
  /** Columna BD: puntos_requeridos (spec: puntos_asignados) */
  puntosRequeridos: number;
  puntosAsignados: number;
  metaPuntosPorDia: string | null;
  diasCampoEstimados: string | null;
}

export interface ResumenMetasMonitoreo {
  puntosTotalesProyecto: number | null;
  puntosAsignados: number;
  puntosPendientes: number | null;
  agentesConMeta: number;
  excedeTotal: boolean;
}

@Injectable()
export class ProyectosService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly cronogramaService: CronogramaService,
  ) {}

  // ─── HU-12: Crear nuevo proyecto ─────────────────────────────────────────

  async crear(
    dto: CreateProyectoDto,
    usuarioId: string | null,
  ): Promise<ProyectoResponseDto> {
    // 1. Validar fechas
    if (dto.fechaFin < dto.fechaInicio) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    // 2. Cliente: existente por id, o creado/resuelto por nombre desde el
    //    propio formulario (sin pasar por Admin Clientes/Sedes).
    let cliente: typeof clientes.$inferSelect;
    if (dto.clienteNombre?.trim()) {
      cliente = await this._resolverOCrearClientePorNombre(dto.clienteNombre);
    } else {
      if (!dto.clienteId) throw new BadRequestException('Indica el cliente del proyecto.');
      const [encontrado] = await this.db
        .select()
        .from(clientes)
        .where(
          and(
            eq(clientes.id, dto.clienteId),
            eq(clientes.activo, true),
            filtroPrograma(clientes.programaId),
          ),
        )
        .limit(1);
      if (!encontrado) {
        throw new NotFoundException(
          `Cliente con ID ${dto.clienteId} no encontrado o inactivo.`,
        );
      }
      cliente = encontrado;
    }

    // 3. Sede: existente por id, o creada/resuelta por nombre.
    let sede: typeof sedesMineras.$inferSelect;
    if (dto.sedeNombre?.trim()) {
      sede = await this._resolverOCrearSedePorNombre(dto.sedeNombre);
    } else {
      if (!dto.sedeMineraId) throw new BadRequestException('Indica la sede del proyecto.');
      const [encontrada] = await this.db
        .select()
        .from(sedesMineras)
        .where(
          and(
            eq(sedesMineras.id, dto.sedeMineraId),
            eq(sedesMineras.activa, true),
            filtroPrograma(sedesMineras.programaId),
          ),
        )
        .limit(1);
      if (!encontrada) {
        throw new NotFoundException(
          `Sede minera con ID ${dto.sedeMineraId} no encontrada o inactiva.`,
        );
      }
      sede = encontrada;
    }

    // 4. Código con la plantilla del programa de la petición (0099).
    const ctx = programaActual();
    if (!ctx) {
      throw new UnprocessableEntityException(
        'No se pudo resolver el programa de la petición: el subproyecto no tendría código. Entra desde un espacio.',
      );
    }
    const codigo = await this._generarCodigo(ctx.id);

    // 5. Calcular alerta de facturación (si fecha_fin > 7 dic del mismo año)
    const fechaFin = new Date(dto.fechaFin);
    const corteFacturacion = new Date(fechaFin.getFullYear(), 11, 7);
    const alertaFacturacion = fechaFin > corteFacturacion;

    const creadorId = await this._resolverUsuarioId(usuarioId);
    const anioMes = dto.fechaInicio.substring(0, 7);
    const configSede = await this._resolverConfigSedeMes(sede.id, anioMes);

    // 6. Insertar proyecto
    const [nuevoProyecto] = await this.db
      .insert(proyectos)
      .values({
        codigo,
        nombre: dto.nombre,
        // Dentro de un demo el subproyecto nace en su isla; fuera, se mantiene
        // el comportamiento histórico de San Martín (sin programa explícito).
        programaId: programaIdParaNuevo(),
        clienteId: cliente.id,
        sedeMineraId: sede.id,
        tipoServicio: dto.tipoServicio ?? null,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        headcount: configSede.headcount,
        diasTraslado: configSede.dias_traslado,
        diasInduccion: configSede.dias_induccion,
        estado: 'en_planificacion',
        alertaFacturacion,
        creadoPor: creadorId,
      })
      .returning();

    // 7. Registrar en historial
    await this.db.insert(proyectosHistorial).values({
      proyectoId: nuevoProyecto.id,
      tipoCambio: 'edicion_basica',
      campoModificado: 'creacion',
      valorNuevo: JSON.stringify({
        nombre: dto.nombre,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        estado: 'en_planificacion',
      }),
      estadoNuevo: 'en_planificacion',
      registradoPor: creadorId,
    });

    return this._mapearProyectoCompleto(nuevoProyecto, cliente, sede);
  }

  // ─── Módulo "Crear proyectos para comenzar a modelar" (por programa) ──────
  // Creación/edición simplificada de proyectos asociados a un programa
  // (p. ej. Cerro Verde) desde el dashboard del programa. Solo pide
  // nombre, sede, fecha de inicio y fecha de cierre; el cliente se resuelve
  // automáticamente a partir del programa para respetar la FK obligatoria.

  private async _resolverProgramaPorCodigo(
    codigo: string,
  ): Promise<typeof programas.$inferSelect> {
    const [programa] = await this.db
      .select()
      .from(programas)
      .where(eq(programas.codigo, codigoProgramaEfectivo(codigo)))
      .limit(1);

    if (!programa) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }
    return programa;
  }

  private async _resolverClientePrograma(programa: {
    id: string;
    nombre: string;
  }) {
    const razonSocial = `Programa ${programa.nombre}`;

    const [existente] = await this.db
      .select()
      .from(clientes)
      .where(and(eq(clientes.razonSocial, razonSocial), filtroPrograma(clientes.programaId)))
      .limit(1);

    if (existente) return existente;

    const [nuevo] = await this.db
      .insert(clientes)
      .values({ razonSocial, activo: true, programaId: programaIdParaNuevo() })
      .returning();
    return nuevo;
  }

  /** Lista los proyectos de un programa para el módulo de creación rápida. */
  async listarPorPrograma(codigoPrograma: string) {
    const programa = await this._resolverProgramaPorCodigo(codigoPrograma);

    return this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        clienteRazonSocial: clientes.razonSocial,
        sedeMineraId: proyectos.sedeMineraId,
        sedeNombre: sedesMineras.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .where(and(eq(proyectos.programaId, programa.id), eq(proyectos.activo, true)))
      .orderBy(proyectos.nombre);
  }

  /** Crea un proyecto asociado a un programa (nombre, sede, fechas). */
  async crearParaPrograma(
    codigoPrograma: string,
    dto: CrearProyectoProgramaDto,
    usuarioId: string | null,
  ): Promise<ProyectoResponseDto> {
    if (dto.fechaFin < dto.fechaInicio) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    const programa = await this._resolverProgramaPorCodigo(codigoPrograma);

    let sede: typeof sedesMineras.$inferSelect;
    if (dto.sedeNombre?.trim()) {
      sede = await this._resolverOCrearSedePorNombre(dto.sedeNombre);
    } else if (dto.sedeMineraId) {
      const [encontrada] = await this.db
        .select()
        .from(sedesMineras)
        .where(
          and(
            eq(sedesMineras.id, dto.sedeMineraId),
            eq(sedesMineras.activa, true),
          ),
        )
        .limit(1);

      if (!encontrada) {
        throw new NotFoundException(
          `Sede minera con ID ${dto.sedeMineraId} no encontrada o inactiva.`,
        );
      }
      sede = encontrada;
    } else {
      throw new BadRequestException('Indica la sede del proyecto.');
    }

    const cliente = await this._resolverClientePrograma(programa);

    const fechaFin = new Date(dto.fechaFin);
    const corteFacturacion = new Date(fechaFin.getFullYear(), 11, 7);
    const alertaFacturacion = fechaFin > corteFacturacion;

    const creadorId = await this._resolverUsuarioId(usuarioId);
    const anioMes = dto.fechaInicio.substring(0, 7);
    const configSede = await this._resolverConfigSedeMes(sede.id, anioMes);

    const codigo = await this._generarCodigo(programa.id);

    const [nuevoProyecto] = await this.db
      .insert(proyectos)
      .values({
        codigo,
        nombre: dto.nombre,
        clienteId: cliente.id,
        sedeMineraId: sede.id,
        programaId: programa.id,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        headcount: configSede.headcount,
        diasTraslado: configSede.dias_traslado,
        diasInduccion: configSede.dias_induccion,
        estado: 'en_planificacion',
        alertaFacturacion,
        creadoPor: creadorId,
      })
      .returning();

    await this.db.insert(proyectosHistorial).values({
      proyectoId: nuevoProyecto.id,
      tipoCambio: 'edicion_basica',
      campoModificado: 'creacion',
      valorNuevo: JSON.stringify({
        nombre: dto.nombre,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        estado: 'en_planificacion',
      }),
      estadoNuevo: 'en_planificacion',
      registradoPor: creadorId,
    });

    return this._mapearProyectoCompleto(nuevoProyecto, cliente, sede);
  }

  /**
   * HU-12: resuelve el estado final de los campos básicos a partir del proyecto
   * actual y el DTO, validando reglas de negocio comunes a preview y guardado.
   */
  private async _resolverEdicionBasica(
    proyectoId: string,
    dto: ActualizarProyectoBasicoDto,
  ) {
    const [proyecto] = await this.db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    // No se puede editar un proyecto ya completado o cerrado.
    if (['completado', 'cerrado'].includes(proyecto.estado)) {
      throw new BadRequestException(
        'No se puede editar un proyecto completado o cerrado.',
      );
    }

    const nuevaFechaInicio = dto.fechaInicio ?? proyecto.fechaInicio;
    const nuevaFechaFin = dto.fechaFin ?? proyecto.fechaFin;
    if (nuevaFechaFin < nuevaFechaInicio) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    let sedeNueva: typeof sedesMineras.$inferSelect | undefined;
    if (dto.sedeNombre?.trim()) {
      const sedeResuelta = await this._resolverOCrearSedePorNombre(dto.sedeNombre);
      if (sedeResuelta.id !== proyecto.sedeMineraId) {
        sedeNueva = sedeResuelta;
      }
    } else if (dto.sedeMineraId && dto.sedeMineraId !== proyecto.sedeMineraId) {
      [sedeNueva] = await this.db
        .select()
        .from(sedesMineras)
        .where(
          and(
            eq(sedesMineras.id, dto.sedeMineraId),
            eq(sedesMineras.activa, true),
          ),
        )
        .limit(1);

      if (!sedeNueva) {
        throw new NotFoundException(
          `Sede minera con ID ${dto.sedeMineraId} no encontrada o inactiva.`,
        );
      }
    }

    let clienteNuevo: typeof clientes.$inferSelect | undefined;
    if (dto.clienteNombre?.trim()) {
      const clienteResuelto = await this._resolverOCrearClientePorNombre(
        dto.clienteNombre,
      );
      if (clienteResuelto.id !== proyecto.clienteId) {
        clienteNuevo = clienteResuelto;
      }
    } else if (dto.clienteId && dto.clienteId !== proyecto.clienteId) {
      [clienteNuevo] = await this.db
        .select()
        .from(clientes)
        .where(and(eq(clientes.id, dto.clienteId), eq(clientes.activo, true)))
        .limit(1);

      if (!clienteNuevo) {
        throw new NotFoundException(
          `Cliente con ID ${dto.clienteId} no encontrado o inactivo.`,
        );
      }
    }

    const tipoServicioNuevo =
      dto.tipoServicio === undefined
        ? proyecto.tipoServicio
        : dto.tipoServicio.trim() || null;

    return {
      proyecto,
      sedeNueva,
      clienteNuevo,
      nuevaFechaInicio,
      nuevaFechaFin,
      tipoServicioNuevo,
      fechasCambian:
        nuevaFechaInicio !== proyecto.fechaInicio ||
        nuevaFechaFin !== proyecto.fechaFin,
    };
  }

  /**
   * HU-12: calcula las advertencias (no bloqueantes) de una edición básica:
   * recursos asignados que podrían quedar en conflicto con las nuevas fechas y
   * días ya registrados que quedarían fuera del nuevo rango.
   */
  private async _calcularAdvertenciasEdicion(
    proyectoId: string,
    fechaInicio: string,
    fechaFin: string,
    fechasCambian: boolean,
  ) {
    const sinAdvertencias = {
      fechasCambian,
      conflictosRecursos: {
        personales: [] as unknown[],
        equipos: [] as unknown[],
        ausencias: [] as unknown[],
        tieneConflictos: false,
      },
      recursosAsignados: { personal: 0, equipos: 0 },
      diasFueraDeRango: {
        total: 0,
        porTipo: [] as { tipoDia: string; cantidad: number; fechas: string[] }[],
      },
      bloquesFueraDeRango: [] as {
        tipoBloque: string;
        fechaInicio: string;
        fechaFin: string;
      }[],
      cronogramaActivado: false,
      tieneAdvertencias: false,
    };

    if (!fechasCambian) return sinAdvertencias;

    // Recursos actualmente asignados al proyecto (solo si hay alguno tiene
    // sentido advertir sobre conflictos de disponibilidad).
    const [personalAsignado, equiposAsignados] = await Promise.all([
      this.db
        .select({ id: proyectoPersonal.id })
        .from(proyectoPersonal)
        .where(
          and(
            eq(proyectoPersonal.proyectoId, proyectoId),
            isNull(proyectoPersonal.fechaDesasignacion),
          ),
        ),
      this.db
        .select({ id: proyectoEquipos.id })
        .from(proyectoEquipos)
        .where(
          and(
            eq(proyectoEquipos.proyectoId, proyectoId),
            isNull(proyectoEquipos.fechaDevolucion),
          ),
        ),
    ]);

    const recursosAsignados = {
      personal: personalAsignado.length,
      equipos: equiposAsignados.length,
    };

    // Recalcula conflictos de disponibilidad con las nuevas fechas (reutiliza
    // la detección de HU-49: personal/equipos solapados y ausencias vigentes).
    const conflictosRecursos =
      recursosAsignados.personal > 0 || recursosAsignados.equipos > 0
        ? await this.cronogramaService.detectarConflictosCronograma(
            proyectoId,
            fechaInicio,
            fechaFin,
          )
        : sinAdvertencias.conflictosRecursos;

    // Días ya registrados que quedarían fuera del nuevo rango.
    const diasFuera = await this.db
      .select({ fecha: cronogramaDias.fecha, tipoDia: cronogramaDias.tipoDia })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          sql`(${cronogramaDias.fecha} < ${fechaInicio} OR ${cronogramaDias.fecha} > ${fechaFin})`,
        ),
      )
      .orderBy(cronogramaDias.fecha);

    const porTipoMap = new Map<string, string[]>();
    for (const d of diasFuera) {
      const lista = porTipoMap.get(d.tipoDia) ?? [];
      lista.push(d.fecha);
      porTipoMap.set(d.tipoDia, lista);
    }

    // Bloques del cronograma que quedarían fuera del nuevo rango: la edición
    // básica no los recalcula, así que hay que avisar para que se reprograme.
    const bloques = await this.db
      .select({
        tipoBloque: cronogramaBloques.tipoBloque,
        fechaInicio: cronogramaBloques.fechaInicio,
        fechaFin: cronogramaBloques.fechaFin,
      })
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .orderBy(cronogramaBloques.orden);

    const bloquesFueraDeRango = bloques.filter(
      (b) => b.fechaInicio < fechaInicio || b.fechaFin > fechaFin,
    );

    return {
      fechasCambian,
      conflictosRecursos,
      recursosAsignados,
      diasFueraDeRango: {
        total: diasFuera.length,
        porTipo: [...porTipoMap.entries()].map(([tipoDia, fechas]) => ({
          tipoDia,
          cantidad: fechas.length,
          fechas,
        })),
      },
      bloquesFueraDeRango,
      cronogramaActivado: bloques.length > 0,
      tieneAdvertencias:
        conflictosRecursos.tieneConflictos ||
        diasFuera.length > 0 ||
        bloquesFueraDeRango.length > 0,
    };
  }

  /**
   * HU-12: previsualiza una edición básica sin guardar nada. Devuelve las
   * advertencias para que la Líder decida si continúa o revisa los recursos.
   */
  async previewEdicionBasica(
    proyectoId: string,
    dto: ActualizarProyectoBasicoDto,
  ) {
    const resuelto = await this._resolverEdicionBasica(proyectoId, dto);

    const advertencias = await this._calcularAdvertenciasEdicion(
      proyectoId,
      resuelto.nuevaFechaInicio,
      resuelto.nuevaFechaFin,
      resuelto.fechasCambian,
    );

    return {
      cambios: this._diffEdicionBasica(resuelto),
      advertencias,
    };
  }

  /** HU-12: lista de campos que realmente cambian, para historial y UI. */
  private _diffEdicionBasica(
    resuelto: Awaited<ReturnType<ProyectosService['_resolverEdicionBasica']>>,
  ) {
    const { proyecto, sedeNueva, clienteNuevo, tipoServicioNuevo } = resuelto;
    const cambios: { campo: string; anterior: unknown; nuevo: unknown }[] = [];

    if (
      resuelto.nuevaFechaInicio !== proyecto.fechaInicio ||
      resuelto.nuevaFechaFin !== proyecto.fechaFin
    ) {
      if (resuelto.nuevaFechaInicio !== proyecto.fechaInicio) {
        cambios.push({
          campo: 'fechaInicio',
          anterior: proyecto.fechaInicio,
          nuevo: resuelto.nuevaFechaInicio,
        });
      }
      if (resuelto.nuevaFechaFin !== proyecto.fechaFin) {
        cambios.push({
          campo: 'fechaFin',
          anterior: proyecto.fechaFin,
          nuevo: resuelto.nuevaFechaFin,
        });
      }
    }
    if (sedeNueva) {
      cambios.push({
        campo: 'sedeMinera',
        anterior: proyecto.sedeMineraId,
        nuevo: sedeNueva.nombre,
      });
    }
    if (clienteNuevo) {
      cambios.push({
        campo: 'cliente',
        anterior: proyecto.clienteId,
        nuevo: clienteNuevo.razonSocial,
      });
    }
    if (tipoServicioNuevo !== proyecto.tipoServicio) {
      cambios.push({
        campo: 'tipoServicio',
        anterior: proyecto.tipoServicio,
        nuevo: tipoServicioNuevo,
      });
    }

    return cambios;
  }

  /**
   * Edita los datos básicos de un proyecto: nombre, cliente, sede, fechas y
   * tipo de servicio. Registra en el historial qué campos cambiaron, cuándo y
   * por quién (HU-12). Si las nuevas fechas generan advertencias y la Líder no
   * las confirmó, responde 409 con el detalle en vez de guardar.
   */
  async actualizarBasico(
    proyectoId: string,
    dto: ActualizarProyectoBasicoDto,
    usuarioId: string | null,
  ): Promise<ProyectoResponseDto> {
    const resuelto = await this._resolverEdicionBasica(proyectoId, dto);
    const { proyecto, sedeNueva, clienteNuevo, tipoServicioNuevo } = resuelto;

    const cambios = this._diffEdicionBasica(resuelto);
    const nombreCambia =
      dto.nombre !== undefined && dto.nombre !== proyecto.nombre;
    if (nombreCambia) {
      cambios.unshift({
        campo: 'nombre',
        anterior: proyecto.nombre,
        nuevo: dto.nombre,
      });
    }

    if (cambios.length === 0) {
      // Nada que guardar: se devuelve el proyecto tal cual, sin ensuciar el
      // historial con una entrada vacía.
      return this.obtenerPorId(proyectoId);
    }

    const advertencias = await this._calcularAdvertenciasEdicion(
      proyectoId,
      resuelto.nuevaFechaInicio,
      resuelto.nuevaFechaFin,
      resuelto.fechasCambian,
    );

    if (advertencias.tieneAdvertencias && !dto.confirmarAdvertencias) {
      throw new ConflictException({
        statusCode: 409,
        message:
          'Las nuevas fechas afectan a recursos asignados o a días ya registrados. ' +
          'Revisa las advertencias antes de guardar.',
        advertencias,
      });
    }

    const registradoPor = await this._resolverUsuarioId(usuarioId);
    const sedeIdFinal = sedeNueva?.id ?? proyecto.sedeMineraId;
    const configSede = await this._resolverConfigSedeMes(
      sedeIdFinal,
      resuelto.nuevaFechaInicio.substring(0, 7),
    );

    const updateData: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (nombreCambia) updateData.nombre = dto.nombre;
    if (dto.fechaInicio !== undefined) updateData.fechaInicio = dto.fechaInicio;
    if (dto.fechaFin !== undefined) updateData.fechaFin = dto.fechaFin;
    if (tipoServicioNuevo !== proyecto.tipoServicio) {
      updateData.tipoServicio = tipoServicioNuevo;
    }
    if (clienteNuevo) updateData.clienteId = clienteNuevo.id;
    if (sedeNueva) {
      updateData.sedeMineraId = sedeNueva.id;
      updateData.headcount = configSede.headcount;
      updateData.diasTraslado = configSede.dias_traslado;
      updateData.diasInduccion = configSede.dias_induccion;
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(proyectos)
        .set(updateData)
        .where(eq(proyectos.id, proyectoId));

      await tx.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio: 'edicion_basica',
        campoModificado: cambios.map((c) => c.campo).join(', ').slice(0, 100),
        valorAnterior: JSON.stringify(
          Object.fromEntries(cambios.map((c) => [c.campo, c.anterior])),
        ),
        valorNuevo: JSON.stringify(
          Object.fromEntries(cambios.map((c) => [c.campo, c.nuevo])),
        ),
        fechaInicioAnterior: resuelto.fechasCambian ? proyecto.fechaInicio : null,
        fechaFinAnterior: resuelto.fechasCambian ? proyecto.fechaFin : null,
        registradoPor,
      });
    });

    return this.obtenerPorId(proyectoId);
  }

  /** Elimina (soft-delete) un proyecto: no borra fichas/personal/equipos
   *  asociados, solo lo saca de los listados activos (mismo patrón que
   *  equipos.activo / personal.activo). Registra el cambio en el historial. */
  async eliminarProyecto(proyectoId: string, usuarioId: string | null) {
    const [proyecto] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre, activo: proyectos.activo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }
    if (!proyecto.activo) {
      throw new BadRequestException('El proyecto ya está eliminado.');
    }

    const registradoPor = await this._resolverUsuarioId(usuarioId);

    await this.db.transaction(async (tx) => {
      await tx
        .update(proyectos)
        .set({ activo: false, updatedAt: new Date().toISOString() })
        .where(eq(proyectos.id, proyectoId));

      await tx.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio: 'eliminacion',
        campoModificado: 'activo',
        valorAnterior: 'true',
        valorNuevo: 'false',
        registradoPor,
      });
    });

    return { message: `Proyecto "${proyecto.nombre}" eliminado correctamente.` };
  }

  // ─── Listar proyectos activos ─────────────────────────────────────────────

  async listar(): Promise<ProyectoListItemDto[]> {
    const resultados = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
        alertaFacturacion: proyectos.alertaFacturacion,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(
        and(
          inArray(proyectos.estado, [
            'en_planificacion',
            'activo',
            'reprogramado',
          ]),
          eq(proyectos.activo, true),
          filtroPrograma(proyectos.programaId),
        ),
      )
      .orderBy(desc(proyectos.fechaInicio));

    return resultados.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      clienteRazonSocial: r.clienteRazonSocial,
      sedeNombre: r.sedeNombre,
      fechaInicio: r.fechaInicio,
      fechaFin: r.fechaFin,
      estado: r.estado,
      alertaFacturacion: r.alertaFacturacion,
    }));
  }

  async listarCompletados(): Promise<ProyectoCompletadoListItemDto[]> {
    const resultados = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        tipoServicio: proyectos.tipoServicio,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
        alertaFacturacion: proyectos.alertaFacturacion,
        encargadoPersonalId: proyectos.encargadoPersonalId,
        puntajeLider: proyectos.puntajeLider,
        puntajeLiderComentario: proyectos.puntajeLiderComentario,
        puntajeLiderRegistradoEn: proyectos.puntajeLiderRegistradoEn,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
        liderNombres: personal.nombres,
        liderApellidos: personal.apellidos,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .leftJoin(personal, eq(proyectos.encargadoPersonalId, personal.id))
      .where(
        and(
          inArray(proyectos.estado, ['completado', 'cerrado']),
          eq(proyectos.activo, true),
          filtroPrograma(proyectos.programaId),
        ),
      )
      .orderBy(desc(proyectos.puntajeLiderRegistradoEn), desc(proyectos.fechaFin));

    return resultados.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      clienteRazonSocial: r.clienteRazonSocial,
      sedeNombre: r.sedeNombre,
      sedeUbicacion: r.sedeUbicacion,
      tipoServicio: r.tipoServicio,
      fechaInicio: r.fechaInicio,
      fechaFin: r.fechaFin,
      estado: r.estado,
      alertaFacturacion: r.alertaFacturacion,
      encargadoPersonalId: r.encargadoPersonalId,
      liderNombres: r.liderNombres,
      liderApellidos: r.liderApellidos,
      puntajeLider: r.puntajeLider,
      puntajeLiderComentario: r.puntajeLiderComentario,
      puntajeLiderRegistradoEn: r.puntajeLiderRegistradoEn,
    }));
  }

  // ─── Detalle de un proyecto ───────────────────────────────────────────────

  async obtenerPorId(id: string): Promise<ProyectoResponseDto> {
    const [resultado] = await this.db
      .select()
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, id))
      .limit(1);

    if (!resultado) {
      throw new NotFoundException(`Proyecto con ID ${id} no encontrado.`);
    }

    return this._mapearProyectoCompleto(
      resultado.proyectos,
      resultado.clientes,
      resultado.sedes_mineras,
    );
  }

  // ─── Actualizar sede del proyecto ─────────────────────────────────────────

  async actualizarSede(
    proyectoId: string,
    dto: UpdateSedeProyectoDto,
    usuarioId: string | null,
  ): Promise<ProyectoResponseDto> {
    const [proyecto] = await this.db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    if (['completado', 'cerrado'].includes(proyecto.estado)) {
      throw new BadRequestException(
        'No se puede cambiar la sede de un proyecto completado o cerrado.',
      );
    }

    if (proyecto.sedeMineraId === dto.sedeMineraId) {
      return this.obtenerPorId(proyectoId);
    }

    const [sedeNueva] = await this.db
      .select()
      .from(sedesMineras)
      .where(
        and(
          eq(sedesMineras.id, dto.sedeMineraId),
          eq(sedesMineras.activa, true),
        ),
      )
      .limit(1);

    if (!sedeNueva) {
      throw new NotFoundException(
        `Sede minera con ID ${dto.sedeMineraId} no encontrada o inactiva.`,
      );
    }

    const [sedeAnterior] = await this.db
      .select({ nombre: sedesMineras.nombre })
      .from(sedesMineras)
      .where(eq(sedesMineras.id, proyecto.sedeMineraId))
      .limit(1);

    const registradoPor = await this._resolverUsuarioId(usuarioId);
    const anioMes = proyecto.fechaInicio.substring(0, 7);
    const configSede = await this._resolverConfigSedeMes(sedeNueva.id, anioMes);

    await this.db.transaction(async (tx) => {
      await tx
        .update(proyectos)
        .set({
          sedeMineraId: dto.sedeMineraId,
          headcount: configSede.headcount,
          diasTraslado: configSede.dias_traslado,
          diasInduccion: configSede.dias_induccion,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyectoId));

      await tx.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio: 'edicion_basica',
        campoModificado: 'sede_minera',
        valorAnterior: sedeAnterior?.nombre ?? proyecto.sedeMineraId,
        valorNuevo: sedeNueva.nombre,
        registradoPor,
      });
    });

    const [cliente] = await this.db
      .select()
      .from(clientes)
      .where(eq(clientes.id, proyecto.clienteId))
      .limit(1);

    const [proyectoActualizado] = await this.db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    return this._mapearProyectoCompleto(
      proyectoActualizado,
      cliente,
      sedeNueva,
    );
  }

  async actualizarHeadcount(
    proyectoId: string,
    dto: UpdateHeadcountProyectoDto,
    usuarioId: string | null,
  ): Promise<ProyectoResponseDto> {
    const [proyecto] = await this.db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    if (['completado', 'cerrado'].includes(proyecto.estado)) {
      throw new BadRequestException(
        'No se puede editar el headcount de un proyecto completado o cerrado.',
      );
    }

    const registradoPor = await this._resolverUsuarioId(usuarioId);

    await this.db.transaction(async (tx) => {
      await tx
        .update(proyectos)
        .set({
          headcount: dto.headcount,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyectoId));

      await tx.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio: 'edicion_basica',
        campoModificado: 'headcount',
        valorAnterior: proyecto.headcount != null ? String(proyecto.headcount) : null,
        valorNuevo: String(dto.headcount),
        registradoPor,
      });
    });

    return this.obtenerPorId(proyectoId);
  }

  // ─── HU-48: Catálogo de agentes de monitoreo ─────────────────────────────

  async listarAgentesMonitoreo(): Promise<AgenteMonitoreoItem[]> {
    const filas = await this.db
      .select({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
        descripcion: agentesMonitoreo.descripcion,
        metaPuntosPorDia: agentesMonitoreo.metaPuntosPorDia,
        tipoReferencia: agentesMonitoreo.tipoReferencia,
      })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma())
      .orderBy(agentesMonitoreo.nombre);

    return filas.map((a) => ({
      id: a.id,
      nombre: a.nombre,
      descripcion: a.descripcion,
      metaPuntosPorDia: String(a.metaPuntosPorDia ?? '5'),
      tipoReferencia: a.tipoReferencia as 'puesto' | 'area' | 'fuente',
    }));
  }

  // ─── HU-48: Metas de monitoreo por proyecto ───────────────────────────────

  private async _obtenerPuntosTotalesProyecto(proyectoId: string): Promise<number | null> {
    const [row] = await this.db
      .select({ puntosTotalesMonitoreo: proyectos.puntosTotalesMonitoreo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    return row?.puntosTotalesMonitoreo ?? null;
  }

  private _calcularResumen(
    puntosTotalesProyecto: number | null,
    metas: MetaMonitoreoItem[],
  ): ResumenMetasMonitoreo {
    const puntosAsignados = metas.reduce((acc, m) => acc + m.puntosRequeridos, 0);
    const puntosPendientes =
      puntosTotalesProyecto != null
        ? Math.max(0, puntosTotalesProyecto - puntosAsignados)
        : null;

    return {
      puntosTotalesProyecto,
      puntosAsignados,
      puntosPendientes,
      agentesConMeta: metas.length,
      excedeTotal:
        puntosTotalesProyecto != null && puntosAsignados > puntosTotalesProyecto,
    };
  }

  private _simularAsignacionTrasGuardado(
    metasExistentes: MetaMonitoreoItem[],
    payload: RegistrarMetasDto['metas'],
  ): MetaMonitoreoItem[] {
    const mapa = new Map(
      metasExistentes.map((m) => [m.agenteId, m]),
    );

    for (const meta of payload) {
      const puntos = meta.puntosRequeridos ?? meta.puntosAsignados ?? 0;
      const prev = mapa.get(meta.agenteId);
      mapa.set(meta.agenteId, {
        id: prev?.id ?? '',
        proyectoId: prev?.proyectoId ?? '',
        agenteId: meta.agenteId,
        agenteNombre: prev?.agenteNombre ?? '',
        puntosRequeridos: puntos,
        puntosAsignados: puntos,
        metaPuntosPorDia:
          meta.metaPuntosPorDia != null ? String(meta.metaPuntosPorDia) : prev?.metaPuntosPorDia ?? null,
        diasCampoEstimados:
          meta.diasCampoEstimados != null
            ? String(meta.diasCampoEstimados)
            : prev?.diasCampoEstimados ?? null,
      });
    }

    return [...mapa.values()].filter((m) => m.puntosRequeridos > 0);
  }

  async listarMetas(proyectoId: string): Promise<{
    data: MetaMonitoreoItem[];
    resumen: ResumenMetasMonitoreo;
  }> {
    await this.obtenerPorId(proyectoId);

    const filas = await this.db
      .select({
        id: proyectoMetasMonitoreo.id,
        proyectoId: proyectoMetasMonitoreo.proyectoId,
        agenteId: proyectoMetasMonitoreo.agenteId,
        agenteNombre: agentesMonitoreo.nombre,
        puntosRequeridos: proyectoMetasMonitoreo.puntosRequeridos,
        metaPuntosPorDia: proyectoMetasMonitoreo.metaPuntosPorDia,
        diasCampoEstimados: proyectoMetasMonitoreo.diasCampoEstimados,
      })
      .from(proyectoMetasMonitoreo)
      .innerJoin(agentesMonitoreo, eq(proyectoMetasMonitoreo.agenteId, agentesMonitoreo.id))
      .where(eq(proyectoMetasMonitoreo.proyectoId, proyectoId))
      .orderBy(agentesMonitoreo.nombre);

    const data = filas.map((m) => ({
      id: m.id,
      proyectoId: m.proyectoId,
      agenteId: m.agenteId,
      agenteNombre: m.agenteNombre,
      puntosRequeridos: m.puntosRequeridos,
      puntosAsignados: m.puntosRequeridos,
      metaPuntosPorDia: m.metaPuntosPorDia != null ? String(m.metaPuntosPorDia) : null,
      diasCampoEstimados:
        m.diasCampoEstimados != null ? String(Math.round(Number(m.diasCampoEstimados))) : null,
    }));

    const puntosTotales = await this._obtenerPuntosTotalesProyecto(proyectoId);

    return {
      data,
      resumen: this._calcularResumen(puntosTotales, data),
    };
  }

  async registrarMetas(
    proyectoId: string,
    dto: RegistrarMetasDto,
  ): Promise<{ data: MetaMonitoreoItem[]; resumen: ResumenMetasMonitoreo; message: string }> {
    await this.obtenerPorId(proyectoId);

    const metasExistentes = (await this.listarMetas(proyectoId)).data;
    const simulacion = this._simularAsignacionTrasGuardado(metasExistentes, dto.metas);
    const resumenPrevio = this._calcularResumen(dto.puntosTotalesProyecto, simulacion);

    if (resumenPrevio.excedeTotal) {
      throw new BadRequestException({
        message: `Los puntos asignados (${resumenPrevio.puntosAsignados}) superan el total del proyecto (${dto.puntosTotalesProyecto}).`,
        resumen: resumenPrevio,
      });
    }

    await this.db
      .update(proyectos)
      .set({
        puntosTotalesMonitoreo: dto.puntosTotalesProyecto,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(proyectos.id, proyectoId));

    const agenteIds = [...new Set(dto.metas.map((m) => m.agenteId))];
    if (agenteIds.length !== dto.metas.length) {
      throw new BadRequestException('No se puede repetir el mismo agente en la misma solicitud.');
    }

    const agentesEncontrados = await this.db
      .select({ id: agentesMonitoreo.id })
      .from(agentesMonitoreo)
      .where(
        and(
          inArray(agentesMonitoreo.id, agenteIds),
          eq(agentesMonitoreo.activo, true),
        ),
      );

    if (agentesEncontrados.length !== agenteIds.length) {
      throw new NotFoundException('Uno o más agentes de monitoreo no existen o están inactivos.');
    }

    const now = new Date().toISOString();

    for (const meta of dto.metas) {
      const puntosAsignados = meta.puntosRequeridos ?? meta.puntosAsignados ?? 0;
      await this.db
        .insert(proyectoMetasMonitoreo)
        .values({
          proyectoId,
          agenteId: meta.agenteId,
          puntosRequeridos: puntosAsignados,
          metaPuntosPorDia: meta.metaPuntosPorDia != null ? String(meta.metaPuntosPorDia) : null,
          diasCampoEstimados:
            meta.diasCampoEstimados != null ? String(Math.round(meta.diasCampoEstimados)) : null,
        })
        .onConflictDoUpdate({
          target: [proyectoMetasMonitoreo.proyectoId, proyectoMetasMonitoreo.agenteId],
          set: {
            puntosRequeridos: puntosAsignados,
            metaPuntosPorDia: meta.metaPuntosPorDia != null ? String(meta.metaPuntosPorDia) : null,
            diasCampoEstimados:
              meta.diasCampoEstimados != null ? String(Math.round(meta.diasCampoEstimados)) : null,
            updatedAt: now,
          },
        });
    }

    const { data, resumen } = await this.listarMetas(proyectoId);

    return {
      data,
      resumen,
      message: `Metas guardadas: ${dto.metas.length} agente${dto.metas.length > 1 ? 's' : ''}. ${resumen.puntosAsignados}/${resumen.puntosTotalesProyecto} puntos asignados (${resumen.puntosPendientes} pendientes).`,
    };
  }

  // ─── Helpers privados ─────────────────────────────────────────────────────

  /**
   * Resuelve un usuario válido para FKs (creado_por, asignado_por, etc.).
   * Si el ID es placeholder o no existe, usa el primer usuario activo o null.
   */
  private async _resolverUsuarioId(
    usuarioId?: string | null,
  ): Promise<string | null> {
    if (usuarioId && !esUsuarioPlaceholder(usuarioId)) {
      const [existente] = await this.db
        .select({ id: usuarios.id })
        .from(usuarios)
        .where(and(eq(usuarios.id, usuarioId), eq(usuarios.activo, true)))
        .limit(1);
      if (existente) return existente.id;
    }

    const [fallback] = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.activo, true))
      .limit(1);

    return fallback?.id ?? null;
  }

  /**
   * Siguiente código de subproyecto del programa, con su plantilla
   * (`programas.formato_codigo_proyecto`) y su contador
   * (`contadores_codigo_proyecto`), ambos de 0099. El contador se incrementa
   * con un UPSERT atómico: dos altas a la vez no reciben el mismo número.
   *
   * `proyectos.codigo` es UNIQUE global. Si el número ya está ocupado (un
   * código escrito a mano o heredado), se salta al siguiente.
   */
  private async _generarCodigo(programaId: string): Promise<string> {
    const [programa] = await this.db
      .select({ codigo: programas.codigo, formato: programas.formatoCodigoProyecto })
      .from(programas)
      .where(eq(programas.id, programaId))
      .limit(1);
    if (!programa) throw new NotFoundException('Programa del subproyecto no encontrado.');

    for (let intento = 0; intento < 20; intento++) {
      const [{ ultimo }] = await this.db
        .insert(contadoresCodigoProyecto)
        .values({ programaId, ultimo: 1 })
        .onConflictDoUpdate({
          target: contadoresCodigoProyecto.programaId,
          set: { ultimo: sql`${contadoresCodigoProyecto.ultimo} + 1`, updatedAt: sql`now()` },
        })
        .returning({ ultimo: contadoresCodigoProyecto.ultimo });

      let codigo: string;
      try {
        codigo = renderizarCodigoProyecto(programa.formato, programa.codigo, ultimo);
      } catch (e) {
        throw new UnprocessableEntityException((e as Error).message);
      }
      // Validación en el backend, no en la BD (la BD ya no tiene CHECK de formato).
      if (!esCodigoProyectoValido(codigo, programa.formato, programa.codigo)) {
        throw new UnprocessableEntityException(
          `El código generado (${codigo}) no encaja con la plantilla ${programa.formato}.`,
        );
      }

      const [ocupado] = await this.db
        .select({ id: proyectos.id })
        .from(proyectos)
        .where(eq(proyectos.codigo, codigo))
        .limit(1);
      if (!ocupado) return codigo;
    }
    throw new ConflictException('No se encontró un código de subproyecto libre. Revisa el contador del programa.');
  }

  // ─── HU-14: Obtener personal elegible para un proyecto ───────────────────────

  async obtenerPersonalElegible(proyectoId: string): Promise<PersonalElegibilidadItem[]> {
    const proyecto = await this._obtenerProyectoPorId(proyectoId);

    // Personal activo
    const personalList = await this.db
      .select({
        id: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
      })
      .from(personal)
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);

    // Últimos EMOs (uno por personal)
    const ultimosEmos = await this.db
      .select({
        personalId: emos.personalId,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        vigente: emos.vigente,
      })
      .from(emos)
      .orderBy(emos.personalId, desc(emos.fechaVencimiento));

    const emoMap = new Map<string, typeof ultimosEmos[0]>();
    for (const e of ultimosEmos) {
      if (!emoMap.has(e.personalId)) emoMap.set(e.personalId, e);
    }

    // Asignaciones activas a OTROS proyectos con fechas solapadas
    const asignacionesConflicto = await this.db
      .select({
        personalId: proyectoPersonal.personalId,
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          isNull(proyectoPersonal.fechaDesasignacion),
          ne(proyectoPersonal.proyectoId, proyectoId),
          lte(proyectos.fechaInicio, proyecto.fechaFin),
          gte(proyectos.fechaFin, proyecto.fechaInicio),
        ),
      );

    const conflictoMap = new Map<string, string>();
    for (const a of asignacionesConflicto) {
      conflictoMap.set(a.personalId, a.proyectoNombre);
    }

    const asignadosEsteProyecto = await this.db
      .select({ personalId: proyectoPersonal.personalId })
      .from(proyectoPersonal)
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      );

    const yaAsignadosSet = new Set(asignadosEsteProyecto.map((a) => a.personalId));

    // Ausencias que BLOQUEAN: aprobada + aprobado_lider (fechas solapadas)
    const ausenciasBloqueo = await this.db
      .select({
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
      })
      .from(ausencias)
      .where(
        and(
          sql`${ausencias.estado} IN ('aprobada', 'aprobado_lider')`,
          lte(ausencias.fechaInicio, proyecto.fechaFin),
          gte(ausencias.fechaFin, proyecto.fechaInicio),
        ),
      );

    const ausenciaBloqueoMap = new Map<string, string>();
    for (const a of ausenciasBloqueo) {
      const label = a.tipo === 'vacaciones' ? 'Vacaciones'
        : a.tipo === 'permiso' ? 'Permiso'
        : a.tipo === 'enfermedad' ? 'Enfermedad'
        : a.tipo === 'emergencia' ? 'Emergencia'
        : 'Ausencia';
      ausenciaBloqueoMap.set(a.personalId, `${label}${a.motivo ? ': ' + a.motivo : ''}`);
    }

    // Ausencias que ADVIERTEN: pendiente + pendiente_rrhh (fechas solapadas)
    const ausenciasAdvertencia = await this.db
      .select({
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        estado: ausencias.estado,
      })
      .from(ausencias)
      .where(
        and(
          sql`${ausencias.estado} IN ('pendiente', 'pendiente_rrhh')`,
          lte(ausencias.fechaInicio, proyecto.fechaFin),
          gte(ausencias.fechaFin, proyecto.fechaInicio),
        ),
      );

    const ausenciaAdvertenciaMap = new Map<string, string>();
    for (const a of ausenciasAdvertencia) {
      const label = a.tipo === 'vacaciones' ? 'Vacaciones'
        : a.tipo === 'permiso' ? 'Permiso'
        : a.tipo === 'enfermedad' ? 'Enfermedad'
        : a.tipo === 'emergencia' ? 'Emergencia'
        : 'Ausencia';
      ausenciaAdvertenciaMap.set(a.personalId, `${label} (${a.estado === 'pendiente' ? 'pendiente' : 'pendiente RRHH'})`);
    }

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    return personalList.map((p) => {
      const emo = emoMap.get(p.id);
      const conflicto = conflictoMap.get(p.id);
      const ausenciaBloqueo = ausenciaBloqueoMap.get(p.id);
      const ausenciaAdvertencia = ausenciaAdvertenciaMap.get(p.id);

      // Verificar EMO
      let emoValido = false;
      let estadoEmoLabel: string | null = null;
      if (emo) {
        if (!emo.fechaVencimiento) {
          estadoEmoLabel = 'Sin fecha de vencimiento';
        } else {
          const venc = new Date(emo.fechaVencimiento + 'T00:00:00');
          const diffDias = Math.ceil((venc.getTime() - hoy.getTime()) / 86400000);
          if (diffDias < 0) {
            estadoEmoLabel = `EMO vencido (${emo.fechaVencimiento})`;
          } else if (diffDias <= 30) {
            estadoEmoLabel = `EMO por vencer (${diffDias} días)`;
            emoValido = emo.vigente &&
              (emo.estadoAptitud === 'apto' || emo.estadoAptitud === 'apto_con_restricciones');
          } else {
            estadoEmoLabel = `EMO vigente`;
            emoValido = emo.vigente &&
              (emo.estadoAptitud === 'apto' || emo.estadoAptitud === 'apto_con_restricciones');
          }
        }
      } else {
        estadoEmoLabel = 'Sin EMO registrado';
      }

      // Verificar descanso por régimen
      const enDescanso = p.disponibilidad === 'descanso';

      // Determinar elegibilidad y motivo
      let elegible = true;
      let motivoBloqueo: string | null = null;
      let proyectoConflicto: string | null = null;

      let advertenciaAusencia: string | null = null;

      if (yaAsignadosSet.has(p.id)) {
        elegible = false;
        motivoBloqueo = 'Ya asignado a este proyecto';
      } else if (!emoValido) {
        elegible = false;
        motivoBloqueo = estadoEmoLabel ?? 'Sin EMO vigente';
      } else if (ausenciaBloqueo) {
        elegible = false;
        motivoBloqueo = ausenciaBloqueo;
      } else if (conflicto) {
        elegible = false;
        motivoBloqueo = `Asignado al proyecto: ${conflicto}`;
        proyectoConflicto = conflicto;
      } else if (ausenciaAdvertencia) {
        // Advertencia sin bloquear
        advertenciaAusencia = `Tiene una ausencia en trámite: ${ausenciaAdvertencia}`;
      } else if (enDescanso) {
        // Advertencia, no bloqueo duro — se marca elegible pero con nota
        estadoEmoLabel = estadoEmoLabel ?? 'EMO vigente';
      }

      return {
        personalId: p.id,
        nombres: p.nombres,
        apellidos: p.apellidos,
        dni: p.dni,
        cargo: p.cargo,
        disponibilidad: p.disponibilidad,
        elegible,
        motivoBloqueo,
        estadoEmo: estadoEmoLabel,
        proyectoConflicto,
        advertenciaAusencia,
        enDescansoRegimen: enDescanso,
        diasDescansoAcumulados: p.diasDescansoAcumulados,
      } as PersonalElegibilidadItem;
    });
  }

  // ─── HU-14: Asignar personal a un proyecto ───────────────────────────────────

  // ── Tipo para advertencias estructuradas (HU-09 SM-144) ──────────────────

  private async _calcularPeriodoDescanso(
    pid: string,
    diasDescanso: number,
  ): Promise<{ fechaInicio: string; fechaFin: string } | null> {
    if (diasDescanso <= 0) return null;

    const [row] = await this.db
      .select({ maxFecha: max(jornadasCampo.fecha) })
      .from(jornadasCampo)
      .where(eq(jornadasCampo.personalId, pid));

    if (!row.maxFecha) return null;

    const fechaUltima = new Date(row.maxFecha + 'T00:00:00');
    const fechaInicio = new Date(fechaUltima);
    fechaInicio.setDate(fechaInicio.getDate() + 1);

    const fechaFin = new Date(fechaInicio);
    fechaFin.setDate(fechaFin.getDate() + Math.floor(diasDescanso));

    const toISO = (d: Date) => d.toISOString().split('T')[0];
    return { fechaInicio: toISO(fechaInicio), fechaFin: toISO(fechaFin) };
  }

  async asignarPersonal(
    proyectoId: string,
    dto: AsignarPersonalDto,
    usuarioId: string | null,
  ): Promise<{ asignados: number; advertencias: Array<{ tipo: string; mensaje: string; periodoDescanso?: { fechaInicio: string; fechaFin: string } }> }> {
    const proyecto = await this._obtenerProyectoPorId(proyectoId);
    const fechaAsignacion = dto.fechaAsignacion ?? proyecto.fechaInicio;
    const advertencias: Array<{ tipo: string; mensaje: string; periodoDescanso?: { fechaInicio: string; fechaFin: string } }> = [];
    const rol = dto.rolEnProyecto ?? 'Monitorista de campo';

    for (const pid of dto.personalIds) {
      // 1. Verificar que el personal existe y está activo
      const [trabajador] = await this.db
        .select({ id: personal.id, nombres: personal.nombres, apellidos: personal.apellidos, disponibilidad: personal.disponibilidad, diasDescansoAcumulados: personal.diasDescansoAcumulados })
        .from(personal)
        .where(and(eq(personal.id, pid), eq(personal.activo, true)))
        .limit(1);

      if (!trabajador) {
        throw new NotFoundException(`Trabajador con ID ${pid} no encontrado o inactivo.`);
      }

      const nombreCompleto = `${trabajador.nombres} ${trabajador.apellidos}`;

      // 2. SM119: Verificar EMO vigente
      const [ultimoEmo] = await this.db
        .select({ fechaVencimiento: emos.fechaVencimiento, estadoAptitud: emos.estadoAptitud, vigente: emos.vigente })
        .from(emos)
        .where(eq(emos.personalId, pid))
        .orderBy(desc(emos.fechaVencimiento))
        .limit(1);

      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      let emoValido = false;

      if (ultimoEmo?.fechaVencimiento) {
        const venc = new Date(ultimoEmo.fechaVencimiento + 'T00:00:00');
        emoValido = venc >= hoy &&
          ultimoEmo.vigente &&
          (ultimoEmo.estadoAptitud === 'apto' || ultimoEmo.estadoAptitud === 'apto_con_restricciones');
      }

      if (!emoValido) {
        const motivo = !ultimoEmo ? 'sin EMO registrado'
          : !ultimoEmo.vigente ? 'EMO no vigente'
          : (ultimoEmo.estadoAptitud === 'no_apto') ? 'declarado no apto'
          : `EMO vencido (${ultimoEmo.fechaVencimiento})`;
        throw new BadRequestException(
          `${nombreCompleto} no puede ser asignado: ${motivo}.`,
        );
      }

      // 3. SM119: Verificar conflicto de asignación con otro proyecto en fechas solapadas
      const [conflicto] = await this.db
        .select({ proyectoNombre: proyectos.nombre })
        .from(proyectoPersonal)
        .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
        .where(
          and(
            eq(proyectoPersonal.personalId, pid),
            isNull(proyectoPersonal.fechaDesasignacion),
            ne(proyectoPersonal.proyectoId, proyectoId),
            lte(proyectos.fechaInicio, proyecto.fechaFin),
            gte(proyectos.fechaFin, proyecto.fechaInicio),
          ),
        )
        .limit(1);

      if (conflicto) {
        throw new ConflictException(
          `${nombreCompleto} ya está asignado al proyecto "${conflicto.proyectoNombre}" en esas fechas.`,
        );
      }

      // 4. Verificar ausencias BLOQUEANTES (aprobada + aprobado_lider) en el período
      const [ausenciaBloqueo] = await this.db
        .select({ tipo: ausencias.tipo, motivo: ausencias.motivo, estado: ausencias.estado })
        .from(ausencias)
        .where(
          and(
            eq(ausencias.personalId, pid),
            sql`${ausencias.estado} IN ('aprobada', 'aprobado_lider')`,
            lte(ausencias.fechaInicio, proyecto.fechaFin),
            gte(ausencias.fechaFin, proyecto.fechaInicio),
          ),
        )
        .limit(1);

      if (ausenciaBloqueo) {
        const tipoLabel = ausenciaBloqueo.tipo === 'vacaciones' ? 'Vacaciones'
          : ausenciaBloqueo.tipo === 'permiso' ? 'Permiso'
          : ausenciaBloqueo.tipo === 'enfermedad' ? 'Enfermedad'
          : ausenciaBloqueo.tipo === 'emergencia' ? 'Emergencia'
          : 'Ausencia';
        throw new BadRequestException(
          `${nombreCompleto} tiene una ausencia registrada que coincide con las fechas del proyecto: ${tipoLabel}${ausenciaBloqueo.motivo ? ' - ' + ausenciaBloqueo.motivo : ''}.`,
        );
      }

      // 4b. Verificar ausencias en trámite (pendiente + pendiente_rrhh) → advertencia sin bloquear
      const [ausenciaPendiente] = await this.db
        .select({ tipo: ausencias.tipo, estado: ausencias.estado })
        .from(ausencias)
        .where(
          and(
            eq(ausencias.personalId, pid),
            sql`${ausencias.estado} IN ('pendiente', 'pendiente_rrhh')`,
            lte(ausencias.fechaInicio, proyecto.fechaFin),
            gte(ausencias.fechaFin, proyecto.fechaInicio),
          ),
        )
        .limit(1);

      if (ausenciaPendiente) {
        const tipoLabel = ausenciaPendiente.tipo === 'vacaciones' ? 'Vacaciones'
          : ausenciaPendiente.tipo === 'permiso' ? 'Permiso'
          : ausenciaPendiente.tipo === 'enfermedad' ? 'Enfermedad'
          : ausenciaPendiente.tipo === 'emergencia' ? 'Emergencia'
          : 'Ausencia';
        advertencias.push({
          tipo: 'ausencia_pendiente',
          mensaje: `${nombreCompleto} tiene ${tipoLabel.toLowerCase()} en estado ${ausenciaPendiente.estado === 'pendiente' ? 'pendiente' : 'pendiente de RRHH'} en el rango de fechas del proyecto.`,
        });
      }

      // 5. Advertencia por descanso de régimen: calcular período real (HU-09 SM-144, no bloquea)
      const diasDescanso = parseFloat(String(trabajador.diasDescansoAcumulados ?? '0'));
      const periodoDescanso = await this._calcularPeriodoDescanso(pid, diasDescanso);
      if (periodoDescanso) {
        const solapa =
          proyecto.fechaInicio <= periodoDescanso.fechaFin &&
          proyecto.fechaFin >= periodoDescanso.fechaInicio;
        if (solapa) {
          advertencias.push({
            tipo: 'descanso_regimen',
            mensaje: `Personal en período de descanso por régimen. Días de descanso calculados: ${periodoDescanso.fechaInicio} – ${periodoDescanso.fechaFin}`,
            periodoDescanso,
          });
        }
      }

      // 6. Evitar duplicado en el mismo proyecto (ya asignado sin desasignar)
      const [yaAsignado] = await this.db
        .select({ id: proyectoPersonal.id })
        .from(proyectoPersonal)
        .where(
          and(
            eq(proyectoPersonal.proyectoId, proyectoId),
            eq(proyectoPersonal.personalId, pid),
            isNull(proyectoPersonal.fechaDesasignacion),
          ),
        )
        .limit(1);

      if (yaAsignado) continue; // ya estaba, lo salteamos silenciosamente

      // 7. Insertar asignación
      await this.db.insert(proyectoPersonal).values({
        proyectoId,
        personalId: pid,
        rolEnProyecto: rol,
        fechaAsignacion,
        asignadoPor: usuarioId,
      });

      // 8. Actualizar disponibilidad del trabajador a 'asignado'
      await this.db
        .update(personal)
        .set({ disponibilidad: 'asignado', updatedAt: new Date().toISOString() })
        .where(eq(personal.id, pid));
    }

    return { asignados: dto.personalIds.length, advertencias };
  }

  // ─── HU-14: Listar personal asignado a un proyecto ───────────────────────────

  async obtenerPersonalAsignado(proyectoId: string): Promise<{
    data: PersonalAsignadoItem[];
    encargadoPersonalId: string | null;
  }> {
    const [proy] = await this.db
      .select({
        id: proyectos.id,
        encargadoPersonalId: proyectos.encargadoPersonalId,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    const resultados = await this.db
      .select({
        asignacionId: proyectoPersonal.id,
        personalId: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
        fechaAsignacion: proyectoPersonal.fechaAsignacion,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .orderBy(personal.apellidos, personal.nombres);

    const data = resultados.map((r) => ({
      ...r,
      esEncargado: r.personalId === proy.encargadoPersonalId,
    }));

    data.sort((a, b) => {
      if (a.esEncargado === b.esEncargado) return 0;
      return a.esEncargado ? -1 : 1;
    });

    return { data, encargadoPersonalId: proy.encargadoPersonalId ?? null };
  }

  // ─── Designar encargado del proyecto (entre personal ya asignado) ─────────────

  async designarEncargado(
    proyectoId: string,
    personalId: string | null | undefined,
    usuarioId: string | null,
  ): Promise<{ data: PersonalAsignadoItem[]; encargadoPersonalId: string | null }> {
    const [proy] = await this.db
      .select({ id: proyectos.id, encargadoPersonalId: proyectos.encargadoPersonalId })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    if (!personalId) {
      await this.db
        .update(proyectos)
        .set({ encargadoPersonalId: null, updatedAt: new Date().toISOString() })
        .where(eq(proyectos.id, proyectoId));
      return this.obtenerPersonalAsignado(proyectoId);
    }

    const [asignacion] = await this.db
      .select({
        personalId: proyectoPersonal.personalId,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .limit(1);

    if (!asignacion) {
      throw new BadRequestException(
        'Solo puedes designar encargado a personal que ya esté asignado al proyecto.',
      );
    }

    await this.db
      .update(proyectos)
      .set({ encargadoPersonalId: personalId, updatedAt: new Date().toISOString() })
      .where(eq(proyectos.id, proyectoId));

    if (proy.encargadoPersonalId && proy.encargadoPersonalId !== personalId) {
      await this.db.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio: 'edicion_basica',
        campoModificado: 'encargado_personal',
        valorAnterior: proy.encargadoPersonalId,
        valorNuevo: personalId,
        registradoPor: usuarioId,
      });
    }

    return this.obtenerPersonalAsignado(proyectoId);
  }

  // ─── HU-12 + Req #15: Cierre del proyecto y puntaje de liderazgo ────────────

  private async _validarPuntajeLiderPrecondiciones(proyectoId: string) {
    const [proy] = await this.db
      .select({
        id: proyectos.id,
        estado: proyectos.estado,
        encargadoPersonalId: proyectos.encargadoPersonalId,
        puntajeLider: proyectos.puntajeLider,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) throw new NotFoundException('Proyecto no encontrado.');
    return proy;
  }

  async cerrarProyecto(
    proyectoId: string,
    puntaje: number,
    comentario: string | null,
    usuarioId: string,
  ) {
    if (puntaje < 0 || puntaje > 5) {
      throw new BadRequestException('El puntaje debe estar entre 0 y 5.');
    }

    const proy = await this._validarPuntajeLiderPrecondiciones(proyectoId);

    if (['completado', 'cerrado'].includes(proy.estado)) {
      throw new BadRequestException('El proyecto ya está cerrado.');
    }

    if (!proy.encargadoPersonalId) {
      throw new BadRequestException(
        'Designe un encargado/líder del proyecto antes de cerrarlo.',
      );
    }

    const ahora = new Date().toISOString();

    await this.db
      .update(proyectos)
      .set({
        estado: 'completado',
        puntajeLider: puntaje,
        puntajeLiderComentario: comentario ?? null,
        puntajeLiderRegistradoEn: ahora,
        puntajeLiderRegistradoPor: usuarioId,
        updatedAt: ahora,
      })
      .where(eq(proyectos.id, proyectoId));

    return this.obtenerPorId(proyectoId);
  }

  async registrarPuntajeLider(
    proyectoId: string,
    puntaje: number,
    comentario: string | null,
    usuarioId: string,
  ) {
    if (puntaje < 0 || puntaje > 5) {
      throw new BadRequestException('El puntaje debe estar entre 0 y 5.');
    }

    const proy = await this._validarPuntajeLiderPrecondiciones(proyectoId);

    if (!['completado', 'cerrado'].includes(proy.estado)) {
      throw new BadRequestException(
        'Solo se puede registrar el puntaje cuando el proyecto está completado o cerrado.',
      );
    }

    if (!proy.encargadoPersonalId) {
      throw new BadRequestException('El proyecto no tiene líder designado.');
    }

    if (proy.puntajeLider !== null) {
      throw new BadRequestException('El puntaje de liderazgo ya fue registrado.');
    }

    const ahora = new Date().toISOString();

    await this.db
      .update(proyectos)
      .set({
        puntajeLider: puntaje,
        puntajeLiderComentario: comentario ?? null,
        puntajeLiderRegistradoEn: ahora,
        puntajeLiderRegistradoPor: usuarioId,
        updatedAt: ahora,
      })
      .where(eq(proyectos.id, proyectoId));

    return this.obtenerPorId(proyectoId);
  }

  // ─── Helper: obtener proyecto o lanzar 404 ────────────────────────────────────

  private async _obtenerProyectoPorId(id: string) {
    const [proy] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre, fechaInicio: proyectos.fechaInicio, fechaFin: proyectos.fechaFin })
      .from(proyectos)
      .where(eq(proyectos.id, id))
      .limit(1);
    if (!proy) throw new NotFoundException(`Proyecto con ID ${id} no encontrado.`);
    return proy;
  }

  /**
   * Busca una sede por nombre (sin distinguir mayúsculas) o la crea si no
   * existe. Si existe pero está inactiva, la reactiva. Usado por el módulo de
   * creación de proyectos por programa, donde la sede se escribe como texto.
   */
  private async _resolverOCrearSedePorNombre(
    nombre: string,
  ): Promise<typeof sedesMineras.$inferSelect> {
    const nombreLimpio = nombre.trim();

    const [existente] = await this.db
      .select()
      .from(sedesMineras)
      .where(
        and(
          sql`lower(${sedesMineras.nombre}) = ${nombreLimpio.toLowerCase()}`,
          filtroPrograma(sedesMineras.programaId),
        ),
      )
      .limit(1);

    if (existente) {
      if (!existente.activa) {
        const [reactivada] = await this.db
          .update(sedesMineras)
          .set({ activa: true, updatedAt: new Date().toISOString() })
          .where(eq(sedesMineras.id, existente.id))
          .returning();
        return reactivada;
      }
      return existente;
    }

    const [nueva] = await this.db
      .insert(sedesMineras)
      .values({ nombre: nombreLimpio.toUpperCase(), programaId: programaIdParaNuevo() })
      .returning();
    return nueva;
  }

  /**
   * HU-12: busca un cliente por razón social (sin distinguir mayúsculas) y lo
   * crea si no existe. Permite que el campo "cliente" del formulario de edición
   * funcione como desplegable con texto libre, igual que la sede.
   */
  private async _resolverOCrearClientePorNombre(
    razonSocial: string,
  ): Promise<typeof clientes.$inferSelect> {
    const nombreLimpio = razonSocial.trim();

    const [existente] = await this.db
      .select()
      .from(clientes)
      .where(
        and(
          sql`lower(${clientes.razonSocial}) = ${nombreLimpio.toLowerCase()}`,
          filtroPrograma(clientes.programaId),
        ),
      )
      .limit(1);

    if (existente) {
      if (!existente.activo) {
        const [reactivado] = await this.db
          .update(clientes)
          .set({ activo: true, updatedAt: new Date().toISOString() })
          .where(eq(clientes.id, existente.id))
          .returning();
        return reactivado;
      }
      return existente;
    }

    const [nuevo] = await this.db
      .insert(clientes)
      .values({ razonSocial: nombreLimpio, activo: true, programaId: programaIdParaNuevo() })
      .returning();
    return nuevo;
  }

  private async _resolverConfigSedeMes(sedeId: string, anioMes: string) {
    const [sede] = await this.db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, sedeId))
      .limit(1);

    if (!sede) {
      throw new NotFoundException(`Sede con id ${sedeId} no encontrada.`);
    }

    const [cfg] = await this.db
      .select()
      .from(sedesConfigMensual)
      .where(
        and(
          eq(sedesConfigMensual.sedeMineraId, sedeId),
          eq(sedesConfigMensual.anioMes, anioMes),
        ),
      )
      .limit(1);

    if (cfg) {
      return {
        headcount: cfg.headcount,
        dias_traslado: cfg.diasTraslado,
        dias_induccion: cfg.diasInduccion,
        fuente: 'mensual' as const,
      };
    }

    return {
      headcount: sede.headcount,
      dias_traslado: sede.diasTraslado,
      dias_induccion: sede.diasInduccion,
      fuente: 'base' as const,
    };
  }

  private _mapearProyectoCompleto(
    proyecto: typeof proyectos.$inferSelect,
    cliente: typeof clientes.$inferSelect,
    sede: typeof sedesMineras.$inferSelect | null,
  ): ProyectoResponseDto {
    return {
      id: proyecto.id,
      codigo: proyecto.codigo,
      nombre: proyecto.nombre,
      sedeMineraId: sede?.id ?? proyecto.sedeMineraId ?? '',
      cliente: {
        id: cliente.id,
        razonSocial: cliente.razonSocial,
        ruc: cliente.ruc,
      },
      headcount: proyecto.headcount ?? sede?.headcount ?? 0,
      sede: sede
        ? {
            id: sede.id,
            nombre: sede.nombre,
            ubicacion: sede.ubicacion,
            headcount: sede.headcount,
            diasTraslado: proyecto.diasTraslado ?? sede.diasTraslado,
            diasInduccion: proyecto.diasInduccion ?? sede.diasInduccion,
          }
        : null,
      tipoServicio: proyecto.tipoServicio,
      fechaInicio: proyecto.fechaInicio,
      fechaFin: proyecto.fechaFin,
      estado: proyecto.estado,
      alertaFacturacion: proyecto.alertaFacturacion,
      sustentoDocUrl: proyecto.sustentoDocUrl,
      sustentoDocNombre: proyecto.sustentoDocNombre,
      encargadoPersonalId: proyecto.encargadoPersonalId,
      puntajeLider: proyecto.puntajeLider,
      puntajeLiderRegistradoEn: proyecto.puntajeLiderRegistradoEn,
      puntajeLiderComentario: proyecto.puntajeLiderComentario,
      puntajeLiderRegistradoPor: proyecto.puntajeLiderRegistradoPor,
      creadoPor: proyecto.creadoPor,
      createdAt: proyecto.createdAt,
      updatedAt: proyecto.updatedAt,
    };
  }

  // ─── HU-49: Cambio manual de estado con motivo ─────────────────────────────

  /**
   * Matriz de transiciones permitidas:
   *  - en_planificacion → activo
   *  - activo → reprogramado
   *  - activo | reprogramado → completado (cerrar con puntaje va por endpoint propio)
   *  - completado → cerrado (cierre definitivo)
   *  - completado → activo (reactivación, requiere motivo y reset de puntaje líder)
   */
  private static readonly TRANSICIONES_PERMITIDAS: Record<EstadoProyecto, EstadoProyecto[]> = {
    en_planificacion: ['activo'],
    activo: ['reprogramado', 'completado'],
    reprogramado: ['completado', 'activo'],
    completado: ['cerrado', 'activo'],
    cerrado: [],
  };

  async cambiarEstadoProyecto(
    proyectoId: string,
    dto: ChangeEstadoProyectoDto,
    usuarioId: string | null,
  ): Promise<ProyectoResponseDto> {
    const [proyecto] = await this.db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    const estadoActual = proyecto.estado as EstadoProyecto;
    const estadoNuevo = dto.estado;

    if (estadoActual === estadoNuevo) {
      throw new BadRequestException(
        `El proyecto ya se encuentra en estado "${estadoActual}".`,
      );
    }

    const transiciones = ProyectosService.TRANSICIONES_PERMITIDAS[estadoActual] ?? [];
    if (!transiciones.includes(estadoNuevo)) {
      throw new BadRequestException(
        `Transición no permitida: ${estadoActual} → ${estadoNuevo}. ` +
        `Transiciones válidas desde "${estadoActual}": ${transiciones.join(', ') || 'ninguna'}.`,
      );
    }

    // Reactivación: requiere resetear puntaje líder
    const esReactivacion =
      estadoActual === 'completado' && estadoNuevo === 'activo';

    if (esReactivacion) {
      if (proyecto.puntajeLider !== null) {
        throw new BadRequestException(
          'No se puede reactivar un proyecto con puntaje de líder ya registrado. ' +
          'Crea un nuevo proyecto o registra un nuevo ciclo.',
        );
      }
    }

    // Para activar/reactivar, se requiere cronograma activo o configuración
    if ((estadoNuevo === 'activo') && proyecto.fechaInicio && proyecto.fechaFin) {
      const okRango =
        new Date(proyecto.fechaFin).getTime() >= new Date(proyecto.fechaInicio).getTime();
      if (!okRango) {
        throw new BadRequestException(
          'El proyecto tiene un rango de fechas inválido. Corrige las fechas antes de activarlo.',
        );
      }
    }

    const registradoPor = await this._resolverUsuarioId(usuarioId);
    const ahora = new Date().toISOString();

    // Capturar snapshot del cronograma si el proyecto tenía bloques
    let snapshot: unknown = null;
    if (estadoActual === 'activo' || estadoActual === 'reprogramado') {
      const bloquesSnap = await this.db
        .select()
        .from(cronogramaBloques)
        .where(eq(cronogramaBloques.proyectoId, proyectoId));
      const diasSnap = await this.db
        .select()
        .from(cronogramaDias)
        .where(eq(cronogramaDias.proyectoId, proyectoId));
      snapshot = { bloques: bloquesSnap, dias: diasSnap };
    }

    const tipoCambio: 'cambio_estado' | 'reactivacion' = esReactivacion
      ? 'reactivacion'
      : 'cambio_estado';

    await this.db.transaction(async (tx) => {
      const updateSet: Record<string, unknown> = {
        estado: estadoNuevo,
        updatedAt: ahora,
      };

      if (esReactivacion) {
        updateSet.estado = 'reprogramado';
      }

      await tx.update(proyectos).set(updateSet).where(eq(proyectos.id, proyectoId));

      await tx.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio,
        campoModificado: 'estado',
        valorAnterior: estadoActual,
        valorNuevo: estadoNuevo,
        motivo: dto.motivo,
        estadoAnterior: estadoActual,
        estadoNuevo,
        fechaInicioAnterior: proyecto.fechaInicio,
        fechaFinAnterior: proyecto.fechaFin,
        snapshotOriginal: snapshot as any,
        registradoPor,
      });
    });

    return this.obtenerPorId(proyectoId);
  }

  // ─── HU-49: Historial paginado ──────────────────────────────────────────────

  async getHistorial(proyectoId: string, params: {
    page?: number;
    limit?: number;
    tipoCambio?: string;
    desde?: string;
    hasta?: string;
  }): Promise<{
    items: any[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const offset = (page - 1) * limit;

    // Validar proyecto existe
    const [proy] = await this.db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) {
      throw new NotFoundException(`Proyecto con ID ${proyectoId} no encontrado.`);
    }

    const conditions: any[] = [eq(proyectosHistorial.proyectoId, proyectoId)];
    if (params.tipoCambio) {
      conditions.push(eq(proyectosHistorial.tipoCambio, params.tipoCambio as any));
    }
    if (params.desde) {
      conditions.push(gte(proyectosHistorial.createdAt, params.desde));
    }
    if (params.hasta) {
      conditions.push(lte(proyectosHistorial.createdAt, params.hasta));
    }

    const whereExpr = and(...conditions);

    const [rows, countRow] = await Promise.all([
      this.db
        .select({
          id: proyectosHistorial.id,
          tipoCambio: proyectosHistorial.tipoCambio,
          campoModificado: proyectosHistorial.campoModificado,
          valorAnterior: proyectosHistorial.valorAnterior,
          valorNuevo: proyectosHistorial.valorNuevo,
          motivo: proyectosHistorial.motivo,
          estadoAnterior: proyectosHistorial.estadoAnterior,
          estadoNuevo: proyectosHistorial.estadoNuevo,
          fechaInicioAnterior: proyectosHistorial.fechaInicioAnterior,
          fechaFinAnterior: proyectosHistorial.fechaFinAnterior,
          snapshotOriginal: proyectosHistorial.snapshotOriginal,
          registradoPor: proyectosHistorial.registradoPor,
          createdAt: proyectosHistorial.createdAt,
        })
        .from(proyectosHistorial)
        .where(whereExpr)
        .orderBy(desc(proyectosHistorial.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(proyectosHistorial)
        .where(whereExpr),
    ]);

    const total = countRow[0]?.count ?? 0;

    // Enriquecer con nombre del usuario que registró
    const userIds = [...new Set(rows.map((r) => r.registradoPor).filter(Boolean) as string[])];
    let usuariosMap = new Map<string, { id: string; nombres: string; apellidos: string }>();
    if (userIds.length > 0) {
      const us = await this.db
        .select({ id: usuarios.id, nombres: usuarios.nombres, apellidos: usuarios.apellidos })
        .from(usuarios)
        .where(inArray(usuarios.id, userIds));
      usuariosMap = new Map(us.map((u) => [u.id, u]));
    }

    const items = rows.map((r) => ({
      ...r,
      registradoPorUsuario: r.registradoPor ? usuariosMap.get(r.registradoPor) ?? null : null,
    }));

    return { items, total, page, limit };
  }

  // ─── Resumen por cliente (selector de espacios) ────────────────────────────

  /**
   * Resumen de la tarjeta de un espacio en el selector: sus subproyectos en
   * curso y su catálogo activo de agentes. El selector manda `X-Programa` con
   * el código de la tarjeta, así que el programa es el de la petición: ningún
   * nombre de cliente decide nada.
   *
   * Sin programa en la petición se conserva el camino antiguo: buscar el
   * cliente por razón social.
   */
  async obtenerResumenPorCliente(
    nombreCliente: string,
  ): Promise<{ subproyectos: number; agentesHigiene: number }> {
    const ctx = programaActual();
    if (ctx) {
      const [subRow] = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(proyectos)
        .where(
          and(
            eq(proyectos.programaId, ctx.id),
            eq(proyectos.activo, true),
            inArray(proyectos.estado, ['activo', 'reprogramado', 'en_planificacion']),
          ),
        );
      const [agRow] = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(agentesMonitoreo)
        .where(and(eq(agentesMonitoreo.programaId, ctx.id), eq(agentesMonitoreo.activo, true)));
      return { subproyectos: subRow?.count ?? 0, agentesHigiene: agRow?.count ?? 0 };
    }

    const nombre = nombreCliente.trim();
    if (!nombre) return { subproyectos: 0, agentesHigiene: 0 };

    const [agentesRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma());
    const agentesHigiene = agentesRow?.count ?? 0;

    const [cliente] = await this.db
      .select({ id: clientes.id })
      .from(clientes)
      .where(ilike(clientes.razonSocial, nombre))
      .limit(1);

    if (!cliente) return { subproyectos: 0, agentesHigiene };

    const [subproyectosRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(proyectos)
      .where(and(eq(proyectos.clienteId, cliente.id), eq(proyectos.estado, 'activo')));

    return {
      subproyectos: subproyectosRow?.count ?? 0,
      agentesHigiene,
    };
  }
}