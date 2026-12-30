// src/modules/equipos/equipos.service.ts
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import {
  eq,
  and,
  or,
  desc,
  sql,
  count,
  isNull,
  inArray,
  lte,
  gte,
  ne,
} from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as path from 'path';
import * as fs from 'fs';
import * as ExcelJS from 'exceljs';

import * as schema from '../../db/schema';
import {
  filtroPrograma,
  programaIdParaNuevo,
} from '../../common/programa-contexto';
import {
  equipos,
  tiposEquipo,
  certificadosCalibracion,
  proyectoEquipos,
  equiposHistorialEstado,
} from '../../db/schema/equipos';
import { proyectos, sedesMineras, clientes } from '../../db/schema/proyectos';
import { usuarios, auditoriaAcciones } from '../../db/schema/auth';
import { DB } from '../../db/tokens';

import { CertificadoFilter, EquipoQueryDto } from './dto/equipo-query.dto';
import { CargarCertificadoDto } from './dto/cargar-certificado.dto';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import {
  EstadoDevolucion,
  RegistrarDevolucionDto,
} from './dto/registrar-devolucion.dto';
import { AsignarEquiposDto } from './dto/asignar-equipos.dto';
import { ActualizarEstadoDto } from './dto/actualizar-estado.dto';
import {
  TipoUbicacion,
  TIPOS_UBICACION,
  type TipoUbicacion as TipoUbicacionValor,
} from './dto/tipo-ubicacion.enum';
import { CalibracionAlertService } from './services/calibracion-alert.service';
// ─── Tipos de respuesta ───────────────────────────────────────────────────────

export interface ResumenCalibracion {
  vigente: number;
  por_vencer: number;
  vencida: number;
  sin_certificado: number;
  total: number;
}

export interface PaginatedEquipos<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// HU-13
export interface EquipoDisponibleItem {
  id: string;
  numeroSerie: string;
  nombreModelo: string | null;
  marca: string | null;
  tipoEquipo: string;
  estadoCalibracion: string;
  estadoOperatividad: string;
  ubicacion: TipoUbicacionValor;
  disponible: boolean;
  motivoBloqueo: string | null;
  proyectoConflicto: string | null;
}

export interface EquipoAsignadoItem {
  id: string;
  equipoId: string;
  numeroSerie: string;
  nombreModelo: string | null;
  tipoEquipo: string;
  estadoCalibracion: string;
  estadoOperatividad: string;
  fechaAsignacion: string;
}

// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class EquiposService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly calibracionAlertService: CalibracionAlertService,
  ) {}

  // ─── HU-01: Resumen de calibración ───────────────────────────────────────

  async getResumenCalibracion(): Promise<ResumenCalibracion> {
    const filas = await this.db
      .select({
        estado: equipos.estadoCalibracion,
        cantidad: count(equipos.id),
      })
      .from(equipos)
      .where(and(eq(equipos.activo, true), filtroPrograma(equipos.programaId)))
      .groupBy(equipos.estadoCalibracion);

    const resumen: ResumenCalibracion = {
      vigente: 0,
      por_vencer: 0,
      vencida: 0,
      sin_certificado: 0,
      total: 0,
    };

    for (const fila of filas) {
      const cantidad = Number(fila.cantidad);
      resumen[fila.estado] = cantidad;
      resumen.total += cantidad;
    }

    return resumen;
  }

  // ─── HU-01: Listar equipos con filtros y paginación ──────────────────────

  async listar(
    query: EquipoQueryDto,
    rolNombre?: string,
    usuarioProgramaId?: string | null,
  ): Promise<PaginatedEquipos<unknown>> {
    const {
      estadoCalibracion,
      estadoOperatividad,
      tipoEquipoId,
      busqueda,
      ubicacion,
      certificado,
      page = 1,
      limit = 20,
    } = query;

    // Isla por programa (0073): un demo solo ve su propio inventario y el
    // inventario compartido nunca muestra equipos de un demo.
    const condiciones = [
      eq(equipos.activo, true),
      filtroPrograma(equipos.programaId),
    ];

    // Aislamiento por programa: un usuario de Cerro Verde no debe ver equipos
    // asignados a proyectos de San Martín (y viceversa). El equipo sin
    // proyecto asignado se considera "pool general" y se muestra a todos.
    // administrador (o sin programaId) no tiene restricción.
    if (rolNombre !== 'administrador' && usuarioProgramaId) {
      condiciones.push(
        or(
          isNull(equipos.proyectoAsignadoId),
          inArray(
            equipos.proyectoAsignadoId,
            this.db
              .select({ id: proyectos.id })
              .from(proyectos)
              .where(eq(proyectos.programaId, usuarioProgramaId)),
          ),
        )!,
      );
    }

    if (estadoCalibracion) {
      condiciones.push(eq(equipos.estadoCalibracion, estadoCalibracion));
    }
    if (estadoOperatividad) {
      condiciones.push(eq(equipos.estadoOperatividad, estadoOperatividad));
    }
    if (tipoEquipoId) {
      condiciones.push(eq(equipos.tipoEquipoId, tipoEquipoId));
    }
    if (busqueda) {
      const termino = `%${busqueda}%`;
      condiciones.push(
        sql`(
          ${equipos.numeroSerie} ILIKE ${termino}
          OR ${equipos.nombreModelo} ILIKE ${termino}
          OR ${equipos.marca} ILIKE ${termino}
          OR ${equipos.ubicacion}::text ILIKE ${termino}
        )`,
      );
    }
    if (ubicacion) {
      condiciones.push(eq(equipos.ubicacion, ubicacion));
    }
    if (certificado === CertificadoFilter.CON) {
      condiciones.push(ne(equipos.estadoCalibracion, 'sin_certificado'));
    } else if (certificado === CertificadoFilter.SIN) {
      condiciones.push(eq(equipos.estadoCalibracion, 'sin_certificado'));
    }

    const whereClause = and(...condiciones);

    const [{ total }] = await this.db
      .select({ total: count(equipos.id) })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(whereClause);

    const totalNum = Number(total);
    const offset = (page - 1) * limit;
    const totalPages = Math.ceil(totalNum / limit);

    const resultados = await this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        marca: equipos.marca,
        estadoCalibracion: equipos.estadoCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        ubicacion: equipos.ubicacion,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
        tipoId: tiposEquipo.id,
        tipoNombre: tiposEquipo.nombre,
        certId: certificadosCalibracion.id,
        certNumero: certificadosCalibracion.numeroCertificado,
        certFechaEmision: certificadosCalibracion.fechaEmision,
        certFechaVencimiento: certificadosCalibracion.fechaVencimiento,
        certLaboratorio: certificadosCalibracion.laboratorio,
        certArchivoUrl: certificadosCalibracion.archivoPdfUrl,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .leftJoin(
        certificadosCalibracion,
        and(
          eq(certificadosCalibracion.equipoId, equipos.id),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .where(whereClause)
      .orderBy(tiposEquipo.nombre, equipos.numeroSerie)
      .limit(limit)
      .offset(offset);

    const data = resultados.map((r) => ({
      id: r.id,
      numeroSerie: r.numeroSerie,
      nombreModelo: r.nombreModelo,
      marca: r.marca,
      estadoCalibracion: r.estadoCalibracion,
      estadoOperatividad: r.estadoOperatividad,
      ubicacion: r.ubicacion,
      fechaProximaCalibracion: r.fechaProximaCalibracion,
      tipo: { id: r.tipoId, nombre: r.tipoNombre },
      certificadoVigente: r.certId
        ? {
            id: r.certId,
            numeroCertificado: r.certNumero,
            fechaEmision: r.certFechaEmision,
            fechaVencimiento: r.certFechaVencimiento,
            laboratorio: r.certLaboratorio,
            archivoPdfUrl: r.certArchivoUrl,
          }
        : null,
    }));

    return { data, total: totalNum, page, limit, totalPages };
  }

  // ─── Búsqueda exacta por número de serie (ficha de campo) ─────────────────

  async buscarPorNumeroSerie(serie: string, proyectoId?: string) {
    const normalizado = serie?.trim();
    if (!normalizado) {
      throw new BadRequestException('Número de serie requerido');
    }

    const [row] = await this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        modelo: equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        tipoNombre: tiposEquipo.nombre,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          eq(equipos.activo, true),
          proyectoId ? eq(equipos.estadoOperatividad, 'operativo') : undefined,
          eq(equipos.numeroSerie, normalizado),
          filtroPrograma(equipos.programaId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new NotFoundException(
        `No hay equipo ${proyectoId ? 'operativo' : 'activo'} con serie "${normalizado}"`,
      );
    }

    const [cert] = await this.db
      .select({
        id: certificadosCalibracion.id,
        numeroCertificado: certificadosCalibracion.numeroCertificado,
        laboratorio: certificadosCalibracion.laboratorio,
        fechaEmision: certificadosCalibracion.fechaEmision,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
        vigente: certificadosCalibracion.vigente,
      })
      .from(certificadosCalibracion)
      .where(
        and(
          eq(certificadosCalibracion.equipoId, row.id),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .limit(1);

    const tipoNorm = row.tipoNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let categoria: 'dosimetro' | 'sonometro' | 'calibrador' | 'otro' = 'otro';
    if (tipoNorm.includes('dosimet')) categoria = 'dosimetro';
    else if (tipoNorm.includes('sonomet')) categoria = 'sonometro';
    else if (tipoNorm.includes('calibr')) categoria = 'calibrador';

    let asignadoAlProyecto = true;
    if (proyectoId) {
      const [asig] = await this.db
        .select({ id: proyectoEquipos.id })
        .from(proyectoEquipos)
        .where(
          and(
            eq(proyectoEquipos.proyectoId, proyectoId),
            eq(proyectoEquipos.equipoId, row.id),
            isNull(proyectoEquipos.fechaDevolucion),
          ),
        )
        .limit(1);
      asignadoAlProyecto = !!asig;
    }

    return {
      id: row.id,
      numeroSerie: row.numeroSerie,
      marca: row.marca,
      modelo: row.modelo,
      tipo: row.tipoNombre,
      categoria,
      estadoCalibracion: row.estadoCalibracion,
      fechaProximaCalibracion: row.fechaProximaCalibracion,
      estadoOperatividad: row.estadoOperatividad,
      certificadoVigente: cert ?? null,
      asignadoAlProyecto,
    };
  }

  // ─── Detalle de un equipo ─────────────────────────────────────────────────

  async obtenerPorId(id: string) {
    const [resultado] = await this.db
      .select()
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(eq(equipos.id, id), eq(equipos.activo, true)))
      .limit(1);

    if (!resultado) {
      throw new NotFoundException(`Equipo con ID ${id} no encontrado.`);
    }

    const certVigente = await this.db
      .select()
      .from(certificadosCalibracion)
      .where(
        and(
          eq(certificadosCalibracion.equipoId, id),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .limit(1);

    return {
      ...resultado.equipos,
      tipo: resultado.tipos_equipo,
      certificadoVigente: certVigente[0] ?? null,
    };
  }

  // ─── Certificado vigente ──────────────────────────────────────────────────

  async getCertificadoVigente(equipoId: string) {
    await this._assertEquipoExiste(equipoId);

    const [cert] = await this.db
      .select()
      .from(certificadosCalibracion)
      .where(
        and(
          eq(certificadosCalibracion.equipoId, equipoId),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .limit(1);

    if (!cert) {
      return {
        equipoId,
        mensaje:
          'Este equipo no tiene certificado de calibración registrado. ' +
          'Por favor, cargue el certificado para habilitarlo.',
      };
    }

    return cert;
  }

  // ─── Historial de certificados ────────────────────────────────────────────

  async getHistorialCertificados(equipoId: string) {
    await this._assertEquipoExiste(equipoId);

    return this.db
      .select({
        id: certificadosCalibracion.id,
        numeroCertificado: certificadosCalibracion.numeroCertificado,
        laboratorio: certificadosCalibracion.laboratorio,
        fechaEmision: certificadosCalibracion.fechaEmision,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
        archivoPdfNombre: certificadosCalibracion.archivoPdfNombre,
        archivoPdfUrl: certificadosCalibracion.archivoPdfUrl,
        vigente: certificadosCalibracion.vigente,
        createdAt: certificadosCalibracion.createdAt,
      })
      .from(certificadosCalibracion)
      .where(eq(certificadosCalibracion.equipoId, equipoId))
      .orderBy(desc(certificadosCalibracion.fechaVencimiento));
  }

  // ─── Cargar nuevo certificado ─────────────────────────────────────────────

  async cargarCertificado(
    equipoId: string,
    dto: CargarCertificadoDto,
    archivo: Express.Multer.File,
    usuarioId: string | null,
  ) {
    const logCtx = `[SIGMA:cargarCertificado equipoId=${equipoId}]`;
    try {
      console.log(`${logCtx} Inicio usuario=${usuarioId ?? 'n/a'}`);
      console.log(`${logCtx} DTO:`, JSON.stringify(dto));
      console.log(
        `${logCtx} Archivo presente:`,
        !!archivo,
        archivo
          ? {
              originalname: archivo.originalname,
              size: archivo.size,
              mimetype: archivo.mimetype,
            }
          : null,
      );

      await this._assertEquipoExiste(equipoId);
      console.log(`${logCtx} Equipo existe`);

      if (new Date(dto.fechaVencimiento) <= new Date(dto.fechaEmision)) {
        throw new BadRequestException(
          'La fecha de vencimiento debe ser posterior a la fecha de emisión.',
        );
      }

      if (!archivo || !archivo.buffer) {
        throw new BadRequestException(
          'No se recibió el archivo PDF del certificado.',
        );
      }

      const archivoPdfUrl = this._guardarArchivo(archivo, equipoId);
      console.log(`${logCtx} Archivo guardado en: ${archivoPdfUrl}`);

      const [nuevoCert] = await this.db
        .insert(certificadosCalibracion)
        .values({
          equipoId,
          numeroCertificado: dto.numeroCertificado,
          laboratorio: dto.laboratorio,
          fechaEmision: dto.fechaEmision,
          fechaVencimiento: dto.fechaVencimiento,
          archivoPdfUrl,
          archivoPdfNombre: archivo.originalname,
          vigente: true,
          subidoPor: usuarioId,
        })
        .returning();
      console.log(`${logCtx} Certificado insertado id=${nuevoCert?.id}`);

      if (dto.ubicacion) {
        await this.db
          .update(equipos)
          .set({
            ubicacion: dto.ubicacion,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(equipos.id, equipoId));
        console.log(`${logCtx} Ubicación actualizada`);
      }

      try {
        await this.db.insert(auditoriaAcciones).values({
          usuarioId,
          accion: 'certificado_calibracion.cargar',
          tablaAfectada: 'certificados_calibracion',
          registroId: nuevoCert.id,
          datosDespues: {
            equipoId,
            numeroCertificado: dto.numeroCertificado,
            fechaVencimiento: dto.fechaVencimiento,
          },
        });
      } catch (err) {
        console.warn(`${logCtx} Error auditoría (secundario):`, err);
      }

      await this.calibracionAlertService.alertasCesanConNuevoCertificado(
        equipoId,
      );
      console.log(`${logCtx} Alertas marcadas como leídas`);

      const resultado = await this.obtenerPorId(equipoId);
      console.log(`${logCtx} Finalizado OK`);
      return resultado;
    } catch (err) {
      console.error(`${logCtx} ERROR:`, err);
      throw err;
    }
  }

  // ─── Tipos de equipo ──────────────────────────────────────────────────────

  async getTiposEquipo() {
    return this.db
      .select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre })
      .from(tiposEquipo)
      .where(filtroPrograma(tiposEquipo.programaId))
      .orderBy(tiposEquipo.nombre);
  }

  // Alias para compatibilidad con rutas existentes
  async listarTipos() {
    return this.getTiposEquipo();
  }

  // ─── Buscar equipo por número de serie (para autocompletar ficha) ───────────

  async buscarPorSerial(numeroSerie: string) {
    const [equipo] = await this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        marca: equipos.marca,
        estadoCalibracion: equipos.estadoCalibracion,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        tipoEquipo: tiposEquipo.nombre,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          eq(equipos.numeroSerie, numeroSerie),
          filtroPrograma(equipos.programaId),
        ),
      )
      .limit(1);

    if (!equipo) return null;

    // Traer última calibración si existe
    const [certificado] = await this.db
      .select({
        id: certificadosCalibracion.id,
        numeroCertificado: certificadosCalibracion.numeroCertificado,
        fechaEmision: certificadosCalibracion.fechaEmision,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(certificadosCalibracion)
      .where(eq(certificadosCalibracion.equipoId, equipo.id))
      .orderBy(desc(certificadosCalibracion.fechaEmision))
      .limit(1);

    return { ...equipo, certificado: certificado ?? null };
  }

  // ─── Crear equipo ─────────────────────────────────────────────────────────

  async crearEquipo(dto: CrearEquipoDto, usuarioId: string | null) {
    const [tipo] = await this.db
      .select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre })
      .from(tiposEquipo)
      .where(eq(tiposEquipo.id, dto.tipoEquipoId))
      .limit(1);

    if (!tipo) throw new BadRequestException('Tipo de equipo no encontrado.');

    const [existente] = await this.db
      .select({ id: equipos.id })
      .from(equipos)
      .where(
        and(
          eq(equipos.numeroSerie, dto.numeroSerie),
          filtroPrograma(equipos.programaId),
        ),
      )
      .limit(1);

    if (existente) {
      throw new BadRequestException(
        `Ya existe un equipo con el número de serie "${dto.numeroSerie}".`,
      );
    }

    const [nuevo] = await this.db
      .insert(equipos)
      .values({
        programaId: programaIdParaNuevo(),
        tipoEquipoId: dto.tipoEquipoId,
        numeroSerie: dto.numeroSerie,
        nombreModelo: dto.nombreModelo ?? null,
        marca: dto.marca ?? null,
        estadoOperatividad: dto.estadoOperatividad ?? 'operativo',
        estadoCalibracion: 'sin_certificado',
        ubicacion: dto.ubicacion ?? TipoUbicacion.OFICINA,
        activo: true,
      })
      .returning();

    try {
      await this.db.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'equipo.crear',
        tablaAfectada: 'equipos',
        registroId: nuevo.id,
        datosDespues: {
          numeroSerie: dto.numeroSerie,
          tipoEquipoId: dto.tipoEquipoId,
        },
      });
    } catch {
      // La auditoría es secundaria; no revertir el equipo ya creado.
    }

    return {
      ...nuevo,
      tipo: { id: tipo.id, nombre: tipo.nombre },
      certificadoVigente: null,
    };
  }

  // ─── HU-13: Listar equipos disponibles para un proyecto ──────────────────
  //
  // Un equipo está disponible si cumple SIMULTÁNEAMENTE:
  //   1. estado_operatividad = 'operativo'
  //   2. Sin asignación activa en este proyecto o en otro con fechas solapadas
  // La calibración se informa, pero no bloquea la asignación ni las fichas.
  //
  // Los bloqueados se incluyen con disponible=false para que el frontend
  // los muestre deshabilitados con el motivo visible.

  async listarDisponiblesParaProyecto(
    proyectoId: string,
  ): Promise<{ data: EquipoDisponibleItem[] }> {
    const proyecto = await this.db.query.proyectos.findFirst({
      where: eq(proyectos.id, proyectoId),
      columns: { id: true, nombre: true, fechaInicio: true, fechaFin: true },
    });
    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    // Todos los equipos activos con su tipo
    const todosEquipos = await this.db
      .select({
        equipoId: equipos.id,
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        marca: equipos.marca,
        estadoCalibracion: equipos.estadoCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        ubicacion: equipos.ubicacion,
        tipoEquipoNombre: tiposEquipo.nombre,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(eq(equipos.activo, true), filtroPrograma(equipos.programaId)));

    // Asignaciones activas en OTROS proyectos con solapamiento de fechas
    const asignacionesConflicto = await this.db
      .select({
        equipoId: proyectoEquipos.equipoId,
        proyectoNombre: proyectos.nombre,
      })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
      .where(
        and(
          isNull(proyectoEquipos.fechaDevolucion),
          ne(proyectoEquipos.proyectoId, proyectoId),
          lte(proyectos.fechaInicio, proyecto.fechaFin),
          gte(proyectos.fechaFin, proyecto.fechaInicio),
        ),
      );

    const mapaConflictos = new Map<string, string>(
      asignacionesConflicto.map((a) => [a.equipoId, a.proyectoNombre]),
    );

    const asignadosEsteProyecto = await this.db
      .select({ equipoId: proyectoEquipos.equipoId })
      .from(proyectoEquipos)
      .where(
        and(
          eq(proyectoEquipos.proyectoId, proyectoId),
          isNull(proyectoEquipos.fechaDevolucion),
        ),
      );

    const yaAsignadosSet = new Set(
      asignadosEsteProyecto.map((a) => a.equipoId),
    );

    const resultado: EquipoDisponibleItem[] = todosEquipos.map((e) => {
      let disponible = true;
      let motivoBloqueo: string | null = null;
      let proyectoConflicto: string | null = null;

      // Regla 1: operatividad
      if (e.estadoOperatividad !== 'operativo') {
        disponible = false;
        motivoBloqueo =
          e.estadoOperatividad === 'inoperativo'
            ? 'Inoperativo'
            : e.estadoOperatividad === 'en_mantenimiento'
              ? 'En mantenimiento'
              : 'Pendiente de revisión';
      }

      // Regla 2: ya asignado a este proyecto
      if (disponible && yaAsignadosSet.has(e.equipoId)) {
        disponible = false;
        motivoBloqueo = 'Ya asignado a este proyecto';
      }

      // Regla 3: solapamiento de fechas en otro proyecto
      if (disponible && mapaConflictos.has(e.equipoId)) {
        disponible = false;
        proyectoConflicto = mapaConflictos.get(e.equipoId)!;
        motivoBloqueo = `Asignado a: ${proyectoConflicto}`;
      }

      return {
        id: e.equipoId,
        numeroSerie: e.numeroSerie,
        nombreModelo: e.nombreModelo,
        marca: e.marca,
        tipoEquipo: e.tipoEquipoNombre,
        estadoCalibracion: e.estadoCalibracion,
        estadoOperatividad: e.estadoOperatividad,
        ubicacion: e.ubicacion,
        disponible,
        motivoBloqueo,
        proyectoConflicto,
      };
    });

    // Disponibles primero, luego bloqueados
    resultado.sort((a, b) => {
      if (a.disponible === b.disponible) return 0;
      return a.disponible ? -1 : 1;
    });

    return { data: resultado };
  }

  // ─── HU-13: Asignar equipos a un proyecto ────────────────────────────────
  //
  // Valida operatividad y asignación en el servidor aunque el frontend ya deshabilite
  // visualmente los equipos bloqueados. Rechaza la operación completa si
  // cualquier equipo no pasa — devuelve todos los errores juntos.
  // Actualiza ubicacion física del equipo al asignarlo al proyecto.

  async asignarEquipos(
    proyectoId: string,
    dto: AsignarEquiposDto,
    usuarioId: string | null,
  ): Promise<{
    data: { asignados: number; equipoIds: string[] };
    message: string;
  }> {
    const proyecto = await this.db.query.proyectos.findFirst({
      where: eq(proyectos.id, proyectoId),
      columns: { id: true, nombre: true, fechaInicio: true, fechaFin: true },
    });
    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    // 1. Verificar existencia de todos los equipos
    const equiposEncontrados = await this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        estadoCalibracion: equipos.estadoCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        activo: equipos.activo,
      })
      .from(equipos)
      .where(inArray(equipos.id, dto.equipoIds));

    if (equiposEncontrados.length !== dto.equipoIds.length) {
      const encontradosIds = new Set(equiposEncontrados.map((e) => e.id));
      const noEncontrados = dto.equipoIds.filter(
        (id) => !encontradosIds.has(id),
      );
      throw new NotFoundException(
        `Los siguientes equipos no existen: ${noEncontrados.join(', ')}`,
      );
    }

    // 2. Validar actividad y operatividad por equipo (sin bloquear por calibración)
    const errores: string[] = [];

    for (const equipo of equiposEncontrados) {
      if (!equipo.activo) {
        errores.push(`Equipo ${equipo.numeroSerie}: inactivo en el sistema.`);
        continue;
      }
      if (equipo.estadoOperatividad !== 'operativo') {
        const motivo =
          equipo.estadoOperatividad === 'inoperativo'
            ? 'Inoperativo'
            : equipo.estadoOperatividad === 'en_mantenimiento'
              ? 'En mantenimiento'
              : 'Pendiente de revisión';
        errores.push(`Equipo ${equipo.numeroSerie}: ${motivo}.`);
        continue;
      }
    }

    // 3. Validar regla 3: solapamiento en bloque
    const asignacionesSolapadas = await this.db
      .select({
        equipoId: proyectoEquipos.equipoId,
        proyectoNombre: proyectos.nombre,
      })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
      .where(
        and(
          inArray(proyectoEquipos.equipoId, dto.equipoIds),
          isNull(proyectoEquipos.fechaDevolucion),
          ne(proyectoEquipos.proyectoId, proyectoId),
          lte(proyectos.fechaInicio, proyecto.fechaFin),
          gte(proyectos.fechaFin, proyecto.fechaInicio),
        ),
      );

    for (const conflicto of asignacionesSolapadas) {
      const equipo = equiposEncontrados.find(
        (e) => e.id === conflicto.equipoId,
      );
      errores.push(
        `Equipo ${equipo?.numeroSerie ?? conflicto.equipoId}: conflicto con el proyecto "${conflicto.proyectoNombre}".`,
      );
    }

    if (errores.length > 0) {
      throw new ConflictException({
        message:
          'No se pudo completar la asignación. Revisa los siguientes errores:',
        errores,
      });
    }

    // 4. Evitar duplicados en este mismo proyecto
    const yaAsignados = await this.db
      .select({ equipoId: proyectoEquipos.equipoId })
      .from(proyectoEquipos)
      .where(
        and(
          eq(proyectoEquipos.proyectoId, proyectoId),
          inArray(proyectoEquipos.equipoId, dto.equipoIds),
          isNull(proyectoEquipos.fechaDevolucion),
        ),
      );

    if (yaAsignados.length > 0) {
      const series = yaAsignados
        .map(
          (a) =>
            equiposEncontrados.find((e) => e.id === a.equipoId)?.numeroSerie ??
            a.equipoId,
        )
        .join(', ');
      throw new BadRequestException(
        `Los siguientes equipos ya están asignados a este proyecto: ${series}.`,
      );
    }

    // 5. Insertar asignaciones y actualizar ubicación física
    const ubicacionAsignacion = dto.ubicacion ?? TipoUbicacion.CAMPO;

    const registros = dto.equipoIds.map((equipoId) => ({
      proyectoId,
      equipoId,
      fechaAsignacion: proyecto.fechaInicio,
      asignadoPor: usuarioId,
    }));

    await this.db.insert(proyectoEquipos).values(registros);

    await this.db
      .update(equipos)
      .set({
        ubicacion: ubicacionAsignacion,
        updatedAt: new Date().toISOString(),
      })
      .where(inArray(equipos.id, dto.equipoIds));

    return {
      data: { asignados: dto.equipoIds.length, equipoIds: dto.equipoIds },
      message: `${dto.equipoIds.length} equipo${dto.equipoIds.length > 1 ? 's' : ''} asignado${dto.equipoIds.length > 1 ? 's' : ''} correctamente al proyecto "${proyecto.nombre}".`,
    };
  }

  // ─── HU-13: Equipos asignados a un proyecto ───────────────────────────────

  async listarAsignadosAlProyecto(
    proyectoId: string,
  ): Promise<{ data: EquipoAsignadoItem[] }> {
    const proyecto = await this.db.query.proyectos.findFirst({
      where: eq(proyectos.id, proyectoId),
      columns: { id: true },
    });
    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const asignaciones = await this.db
      .select({
        id: proyectoEquipos.id,
        equipoId: proyectoEquipos.equipoId,
        fechaAsignacion: proyectoEquipos.fechaAsignacion,
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        tipoEquipoNombre: tiposEquipo.nombre,
      })
      .from(proyectoEquipos)
      .innerJoin(equipos, eq(proyectoEquipos.equipoId, equipos.id))
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          eq(proyectoEquipos.proyectoId, proyectoId),
          isNull(proyectoEquipos.fechaDevolucion),
        ),
      );

    return {
      data: asignaciones.map((a) => ({
        id: a.id,
        equipoId: a.equipoId,
        numeroSerie: a.numeroSerie,
        nombreModelo: a.nombreModelo,
        tipoEquipo: a.tipoEquipoNombre,
        estadoCalibracion: a.estadoCalibracion,
        estadoOperatividad: a.estadoOperatividad,
        fechaAsignacion: a.fechaAsignacion,
      })),
    };
  }

  // ─── HU-04: Registrar devolución de equipo ────────────────────────────────

  async registrarDevolucion(
    asignacionId: string,
    dto: RegistrarDevolucionDto,
    usuarioId: string,
  ) {
    if (
      dto.estadoDevolucion === EstadoDevolucion.DEVUELTO_CON_OBSERVACIONES &&
      !dto.observacionDevolucion?.trim()
    ) {
      throw new BadRequestException(
        'La observación es obligatoria cuando el estado es "devuelto_con_observaciones".',
      );
    }
    if (
      dto.estadoDevolucion === EstadoDevolucion.DEVUELTO_OPERATIVO &&
      dto.observacionDevolucion?.trim()
    ) {
      throw new BadRequestException(
        'No debe ingresar observación cuando el estado es "devuelto_operativo".',
      );
    }

    const [asignacion] = await this.db
      .select()
      .from(proyectoEquipos)
      .where(eq(proyectoEquipos.id, asignacionId))
      .limit(1);

    if (!asignacion) {
      throw new NotFoundException(
        `Asignación con ID ${asignacionId} no encontrada.`,
      );
    }

    if (asignacion.fechaDevolucion) {
      throw new ConflictException(
        'Esta asignación ya fue devuelta anteriormente.',
      );
    }

    await this.db
      .update(proyectoEquipos)
      .set({
        fechaDevolucion: new Date().toISOString().split('T')[0],
        estadoDevolucion: dto.estadoDevolucion,
        observacionDevolucion: dto.observacionDevolucion ?? null,
        registradoDevolucionPor: usuarioId,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(proyectoEquipos.id, asignacionId));

    return { message: 'Devolución registrada correctamente.' };
  }

  // ─── HU-04: Último uso de un equipo ────────────────────────────────────────

  async getUltimoUso(equipoId: string) {
    await this._assertEquipoExiste(equipoId);

    const [ultimo] = await this.db
      .select({
        id: proyectoEquipos.id,
        proyectoId: proyectoEquipos.proyectoId,
        fechaAsignacion: proyectoEquipos.fechaAsignacion,
        fechaDevolucion: proyectoEquipos.fechaDevolucion,
        estadoDevolucion: proyectoEquipos.estadoDevolucion,
        observacionDevolucion: proyectoEquipos.observacionDevolucion,
        proyectoNombre: proyectos.nombre,
        usuarioNombres: usuarios.nombres,
        usuarioApellidos: usuarios.apellidos,
      })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
      .leftJoin(
        usuarios,
        eq(proyectoEquipos.registradoDevolucionPor, usuarios.id),
      )
      .where(
        and(
          eq(proyectoEquipos.equipoId, equipoId),
          sql`${proyectoEquipos.fechaDevolucion} IS NOT NULL`,
        ),
      )
      .orderBy(desc(proyectoEquipos.fechaDevolucion))
      .limit(1);

    if (!ultimo) {
      return { mensaje: 'Sin uso previo registrado' };
    }

    return {
      proyecto: ultimo.proyectoNombre,
      usuario: ultimo.usuarioNombres
        ? `${ultimo.usuarioNombres} ${ultimo.usuarioApellidos}`
        : null,
      fechaAsignacion: ultimo.fechaAsignacion,
      fechaDevolucion: ultimo.fechaDevolucion,
      estadoDevolucion: ultimo.estadoDevolucion,
      observacionDevolucion: ultimo.observacionDevolucion,
    };
  }

  // ─── HU-04b: Historial de usos de un equipo ────────────────────────────────

  async getHistorialUsos(
    equipoId: string,
    query: {
      page?: number;
      limit?: number;
      desde?: string;
      hasta?: string;
      proyecto?: string;
    },
  ) {
    await this._assertEquipoExiste(equipoId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const condiciones = [eq(proyectoEquipos.equipoId, equipoId)];

    if (query.desde) {
      condiciones.push(gte(proyectoEquipos.fechaAsignacion, query.desde));
    }
    if (query.hasta) {
      condiciones.push(lte(proyectoEquipos.fechaAsignacion, query.hasta));
    }
    if (query.proyecto) {
      condiciones.push(sql`${proyectos.nombre} ILIKE ${`%${query.proyecto}%`}`);
    }

    const whereClause = and(...condiciones);

    const [{ total }] = await this.db
      .select({ total: count(proyectoEquipos.id) })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
      .where(whereClause);

    const totalNum = Number(total);
    const offset = (page - 1) * limit;
    const totalPages = Math.ceil(totalNum / limit);

    const rows = await this.db
      .select({
        id: proyectoEquipos.id,
        fechaAsignacion: proyectoEquipos.fechaAsignacion,
        fechaDevolucion: proyectoEquipos.fechaDevolucion,
        estadoDevolucion: proyectoEquipos.estadoDevolucion,
        observacionDevolucion: proyectoEquipos.observacionDevolucion,
        proyectoNombre: proyectos.nombre,
        clienteNombre: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectoEquipos.proyectoId, proyectos.id))
      .leftJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(whereClause)
      .orderBy(desc(proyectoEquipos.fechaDevolucion))
      .limit(limit)
      .offset(offset);

    return {
      data: rows,
      total: totalNum,
      page,
      limit,
      totalPages,
    };
  }

  // ─── Actualizar operatividad / ubicacion + registrar historial ────────────

  async actualizarEstado(
    equipoId: string,
    dto: ActualizarEstadoDto,
    usuarioId: string,
  ) {
    const [actual] = await this.db
      .select({
        estadoOperatividad: equipos.estadoOperatividad,
        estadoCalibracion: equipos.estadoCalibracion,
        ubicacion: equipos.ubicacion,
      })
      .from(equipos)
      .where(and(eq(equipos.id, equipoId), eq(equipos.activo, true)))
      .limit(1);

    if (!actual)
      throw new NotFoundException(`Equipo con ID ${equipoId} no encontrado.`);

    const cambios: Record<string, string> = {};
    if (
      dto.estadoOperatividad &&
      dto.estadoOperatividad !== actual.estadoOperatividad
    ) {
      cambios.estadoOperatividad = dto.estadoOperatividad;
    }
    if (
      dto.estadoCalibracion &&
      dto.estadoCalibracion !== actual.estadoCalibracion
    ) {
      cambios.estadoCalibracion = dto.estadoCalibracion;
    }
    if (dto.ubicacion && dto.ubicacion !== actual.ubicacion) {
      cambios.ubicacion = dto.ubicacion;
    }

    if (Object.keys(cambios).length === 0) return this.obtenerPorId(equipoId);

    await this.db
      .update(equipos)
      .set({ ...cambios, updatedAt: new Date().toISOString() })
      .where(eq(equipos.id, equipoId));

    const motivo = dto.motivo ?? null;

    if (cambios.estadoOperatividad) {
      await this.db.insert(equiposHistorialEstado).values({
        equipoId,
        campoModificado: 'estado_operatividad',
        valorAnterior: actual.estadoOperatividad,
        valorNuevo: cambios.estadoOperatividad,
        motivo,
        registradoPor: usuarioId,
      });
    }

    if (cambios.estadoCalibracion) {
      await this.db.insert(equiposHistorialEstado).values({
        equipoId,
        campoModificado: 'estado_calibracion',
        valorAnterior: actual.estadoCalibracion,
        valorNuevo: cambios.estadoCalibracion,
        motivo,
        registradoPor: usuarioId,
      });
    }

    if (cambios.ubicacion) {
      await this.db.insert(equiposHistorialEstado).values({
        equipoId,
        campoModificado: 'ubicacion',
        valorAnterior: actual.ubicacion,
        valorNuevo: cambios.ubicacion,
        motivo,
        registradoPor: usuarioId,
      });
    }

    return this.obtenerPorId(equipoId);
  }

  // ─── Historial de cambios de estado ───────────────────────────────────────

  private mapHistorialEstadoRow(row: {
    id: string;
    campoModificado: string | null;
    valorAnterior: string | null;
    valorNuevo: string | null;
    motivo: string | null;
    createdAt: string;
    registradoPorNombre: string | null;
  }) {
    const base = {
      id: row.id,
      motivo: row.motivo,
      createdAt: row.createdAt,
      registradoPorNombre: row.registradoPorNombre,
      operatividadAnterior: null as string | null,
      operatividadNueva: null as string | null,
      ubicacionAnterior: null as string | null,
      ubicacionNueva: null as string | null,
    };

    const campo = row.campoModificado?.toLowerCase() ?? '';
    if (campo.includes('operatividad') || campo.includes('estado_operat')) {
      return {
        ...base,
        operatividadAnterior: row.valorAnterior,
        operatividadNueva: row.valorNuevo,
      };
    }
    if (campo.includes('ubicacion')) {
      return {
        ...base,
        ubicacionAnterior: row.valorAnterior,
        ubicacionNueva: row.valorNuevo,
      };
    }

    return {
      ...base,
      operatividadAnterior: row.valorAnterior,
      operatividadNueva: row.valorNuevo,
    };
  }

  async getHistorialEstado(equipoId: string) {
    await this._assertEquipoExiste(equipoId);

    const rows = await this.db
      .select({
        id: equiposHistorialEstado.id,
        campoModificado: equiposHistorialEstado.campoModificado,
        valorAnterior: equiposHistorialEstado.valorAnterior,
        valorNuevo: equiposHistorialEstado.valorNuevo,
        motivo: equiposHistorialEstado.motivo,
        createdAt: equiposHistorialEstado.createdAt,
        registradoPorNombre: sql<
          string | null
        >`NULLIF(TRIM(CONCAT(COALESCE(${usuarios.nombres}, ''), ' ', COALESCE(${usuarios.apellidos}, ''))), '')`,
      })
      .from(equiposHistorialEstado)
      .leftJoin(usuarios, eq(equiposHistorialEstado.registradoPor, usuarios.id))
      .where(eq(equiposHistorialEstado.equipoId, equipoId))
      .orderBy(desc(equiposHistorialEstado.createdAt))
      .limit(50);

    return { data: rows.map((row) => this.mapHistorialEstadoRow(row)) };
  }

  // ─── Exportar equipos a Excel ─────────────────────────────────────────────

  /**
   * Exporta el listado de equipos a Excel con su estado de calibración.
   * Respeta los mismos filtros del dashboard (tipo, estado, ubicación, búsqueda)
   * para que el archivo contenga únicamente los equipos visibles.
   */
  async exportarEquipos(filtros: EquipoQueryDto = {}): Promise<Buffer> {
    const {
      estadoCalibracion,
      estadoOperatividad,
      tipoEquipoId,
      busqueda,
      ubicacion,
      certificado,
    } = filtros;

    const condiciones = [
      eq(equipos.activo, true),
      filtroPrograma(equipos.programaId),
    ];
    if (estadoCalibracion) {
      condiciones.push(eq(equipos.estadoCalibracion, estadoCalibracion));
    }
    if (estadoOperatividad) {
      condiciones.push(eq(equipos.estadoOperatividad, estadoOperatividad));
    }
    if (tipoEquipoId) {
      condiciones.push(eq(equipos.tipoEquipoId, tipoEquipoId));
    }
    if (busqueda) {
      const termino = `%${busqueda}%`;
      condiciones.push(
        sql`(
          ${equipos.numeroSerie} ILIKE ${termino}
          OR ${equipos.nombreModelo} ILIKE ${termino}
          OR ${equipos.marca} ILIKE ${termino}
          OR ${equipos.ubicacion}::text ILIKE ${termino}
        )`,
      );
    }
    if (ubicacion) {
      condiciones.push(eq(equipos.ubicacion, ubicacion));
    }
    if (certificado === CertificadoFilter.CON) {
      condiciones.push(ne(equipos.estadoCalibracion, 'sin_certificado'));
    } else if (certificado === CertificadoFilter.SIN) {
      condiciones.push(eq(equipos.estadoCalibracion, 'sin_certificado'));
    }

    const rows = await this.db
      .select({
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        marca: equipos.marca,
        estadoCalibracion: equipos.estadoCalibracion,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
        tipoNombre: tiposEquipo.nombre,
        ultimaCalibracion: certificadosCalibracion.fechaEmision,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .leftJoin(
        certificadosCalibracion,
        and(
          eq(certificadosCalibracion.equipoId, equipos.id),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .where(and(...condiciones))
      .orderBy(tiposEquipo.nombre, equipos.numeroSerie);

    const ESTADO_CALIBRACION_LABEL: Record<string, string> = {
      vigente: 'Vigente',
      por_vencer: 'Por vencer',
      vencida: 'Vencido',
      sin_certificado: 'Sin certificado',
    };

    const fmtFecha = (f: string | null): string => {
      if (!f) return '—';
      const [y, m, d] = f.split('-');
      return d && m && y ? `${d}/${m}/${y}` : f;
    };

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Equipos');

    worksheet.columns = [
      { header: 'Nombre del equipo', key: 'nombre', width: 32 },
      { header: 'Tipo', key: 'tipo', width: 25 },
      { header: 'Numero de serie', key: 'numeroSerie', width: 20 },
      { header: 'Ultima calibracion', key: 'ultimaCalibracion', width: 18 },
      { header: 'Proxima calibracion', key: 'proximaCalibracion', width: 18 },
      { header: 'Estado', key: 'estado', width: 16 },
    ];

    rows.forEach((r) => {
      const nombre =
        [r.marca, r.nombreModelo].filter(Boolean).join(' ') || r.tipoNombre;
      worksheet.addRow({
        nombre,
        tipo: r.tipoNombre,
        numeroSerie: r.numeroSerie,
        ultimaCalibracion: fmtFecha(r.ultimaCalibracion),
        proximaCalibracion: fmtFecha(r.fechaProximaCalibracion),
        estado:
          ESTADO_CALIBRACION_LABEL[r.estadoCalibracion] ?? r.estadoCalibracion,
      });
    });

    worksheet.getRow(1).font = { bold: true };

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer;
  }

  // ─── Importar equipos desde Excel ─────────────────────────────────────────

  async importarEquipos(
    archivo: Express.Multer.File,
    usuarioId: string | null,
  ): Promise<{
    creados: number;
    omitidos: number;
    vacias: number;
    errores: string[];
    detalles: {
      fila: number;
      numeroSerie: string;
      estado:
        | 'creado'
        | 'omitido_bd'
        | 'omitido_duplicado_excel'
        | 'error_tipo'
        | 'error_insertar';
      mensaje?: string;
    }[];
  }> {
    const logCtx = '[SIGMA:importarEquipos]';
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(archivo.buffer as unknown as ArrayBuffer);

    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new BadRequestException('El archivo Excel no tiene hojas.');
    }

    // Buscar la fila de encabezado: primera fila que tenga "serie" y "tipo"
    let headerRowIndex = 1;
    let idx: Record<string, number> = {};
    for (let r = 1; r <= Math.min(worksheet.rowCount, 20); r++) {
      const rowValues = worksheet.getRow(r).values as unknown[];
      const headers = rowValues
        .slice(1)
        .map((h) =>
          this._normalizarHeader(
            String((h ?? '') as string | number | boolean),
          ),
        );
      const candidato = this._detectarColumnas(headers);
      if (candidato.numeroSerie !== undefined && candidato.tipo !== undefined) {
        headerRowIndex = r;
        idx = candidato;
        console.log(
          `${logCtx} Header detectado en fila ${r}:`,
          JSON.stringify(idx),
          'headers raw:',
          JSON.stringify(
            rowValues
              .slice(1)
              .map((h) => String((h ?? '') as string | number | boolean)),
          ),
        );
        break;
      }
    }

    if (idx.numeroSerie === undefined || idx.tipo === undefined) {
      const primeraFilaValues = (worksheet.getRow(1).values ?? []) as unknown[];
      const primeraFila = primeraFilaValues
        .slice(1)
        .map((h) => String((h ?? '') as string | number | boolean))
        .join(' | ');
      throw new BadRequestException(
        `No se encontraron las columnas requeridas. Encabezados detectados en fila 1: ${primeraFila}. Se necesitan "Numero de serie" y "Tipo de equipo".`,
      );
    }

    const programaIdNuevo = programaIdParaNuevo();

    const tiposExistentes = await this.db
      .select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre })
      .from(tiposEquipo)
      .where(filtroPrograma(tiposEquipo.programaId));

    const mapaTipos = new Map(
      tiposExistentes.map((t) => [t.nombre.toLowerCase(), t.id]),
    );

    const todosEquipos = await this.db
      .select({ numeroSerie: equipos.numeroSerie, activo: equipos.activo })
      .from(equipos)
      .where(filtroPrograma(equipos.programaId));
    const seriesExistentes = new Map(
      todosEquipos.map((e) => [e.numeroSerie.toLowerCase(), e.activo]),
    );

    let creados = 0;
    let omitidos = 0;
    let vacias = 0;
    const errores: string[] = [];
    const detalles: {
      fila: number;
      numeroSerie: string;
      estado:
        | 'creado'
        | 'omitido_bd'
        | 'omitido_duplicado_excel'
        | 'error_tipo'
        | 'error_insertar';
      mensaje?: string;
    }[] = [];

    const seriesVistasEnExcel = new Set<string>();

    for (let i = headerRowIndex + 1; i <= worksheet.rowCount; i++) {
      const rowValues = worksheet.getRow(i).values as unknown[];
      const cells = rowValues.slice(1);

      const numeroSerieRaw = this.textoCelda(
        cells[idx.numeroSerie] ?? '',
      ).trim();
      const codigoRaw =
        idx.codigo !== undefined
          ? this.textoCelda(cells[idx.codigo] ?? '').trim()
          : '';
      const detalleRaw =
        idx.detalle !== undefined
          ? this.textoCelda(cells[idx.detalle] ?? '').trim()
          : '';

      const numeroSerieResuelto = this._resolverNumeroSerie(
        numeroSerieRaw,
        codigoRaw,
        detalleRaw,
        i,
      );
      if (!numeroSerieResuelto) {
        vacias++;
        continue;
      }

      const numeroSerie = numeroSerieResuelto;
      const filaLabel = `Fila ${i}`;

      if (seriesVistasEnExcel.has(numeroSerie.toLowerCase())) {
        omitidos++;
        detalles.push({
          fila: i,
          numeroSerie,
          estado: 'omitido_duplicado_excel',
          mensaje: 'Número de serie duplicado dentro del Excel',
        });
        console.log(
          `${logCtx} ${filaLabel} serie=${numeroSerie} omitido_duplicado_excel`,
        );
        continue;
      }
      seriesVistasEnExcel.add(numeroSerie.toLowerCase());

      if (seriesExistentes.has(numeroSerie.toLowerCase())) {
        omitidos++;
        detalles.push({
          fila: i,
          numeroSerie,
          estado: 'omitido_bd',
          mensaje: 'Ya existe en la base de datos',
        });
        console.log(`${logCtx} ${filaLabel} serie=${numeroSerie} omitido_bd`);
        continue;
      }

      const tipoNombreRaw = this.textoCelda(cells[idx.tipo] ?? '').trim();
      if (!tipoNombreRaw) {
        const msg = `${filaLabel}: falta el tipo de equipo.`;
        errores.push(msg);
        detalles.push({
          fila: i,
          numeroSerie,
          estado: 'error_tipo',
          mensaje: msg,
        });
        console.log(`${logCtx} ${msg}`);
        continue;
      }

      let tipoEquipoId = mapaTipos.get(tipoNombreRaw.toLowerCase());
      if (!tipoEquipoId) {
        const [nuevoTipo] = await this.db
          .insert(tiposEquipo)
          .values({
            nombre: tipoNombreRaw,
            activo: true,
            programaId: programaIdNuevo,
          })
          .returning();
        if (!nuevoTipo) {
          const msg = `${filaLabel}: no se pudo crear el tipo de equipo.`;
          errores.push(msg);
          detalles.push({
            fila: i,
            numeroSerie,
            estado: 'error_tipo',
            mensaje: msg,
          });
          console.log(`${logCtx} ${msg}`);
          continue;
        }
        tipoEquipoId = nuevoTipo.id;
        mapaTipos.set(tipoNombreRaw.toLowerCase(), tipoEquipoId);
      }

      if (!tipoEquipoId) {
        const msg = `${filaLabel}: no se pudo resolver el tipo de equipo.`;
        errores.push(msg);
        detalles.push({
          fila: i,
          numeroSerie,
          estado: 'error_tipo',
          mensaje: msg,
        });
        console.log(`${logCtx} ${msg}`);
        continue;
      }

      const tipoEquipoIdFinal: string = tipoEquipoId;
      const numeroSerieFinal: string = numeroSerie;

      const detalle =
        idx.detalle !== undefined
          ? this.textoCelda(cells[idx.detalle] ?? '').trim()
          : '';
      let marca =
        idx.marca !== undefined
          ? this.textoCelda(cells[idx.marca] ?? '').trim()
          : '';
      let modelo =
        idx.modelo !== undefined
          ? this.textoCelda(cells[idx.modelo] ?? '').trim()
          : '';

      // Si no hay marca/modelo, intentar extraer del detalle
      if ((!marca || !modelo) && detalle) {
        const extraidos = this._extraerMarcaModeloDesdeDetalle(detalle);
        if (!marca) marca = extraidos.marca;
        if (!modelo) modelo = extraidos.modelo;
      }

      const estadoCalibracion = this._normalizarEstado(
        idx.estadoCalibracion !== undefined
          ? this.textoCelda(cells[idx.estadoCalibracion] ?? '')
          : '',
        ['vigente', 'por_vencer', 'vencida', 'sin_certificado'],
        'sin_certificado',
      );

      const estadoOperatividad = this._normalizarEstado(
        idx.estadoOperatividad !== undefined
          ? this.textoCelda(cells[idx.estadoOperatividad] ?? '')
          : '',
        ['operativo', 'inoperativo', 'en_mantenimiento', 'pendiente_revision'],
        'operativo',
      );

      const ubicacionRaw =
        idx.ubicacion !== undefined
          ? this.textoCelda(cells[idx.ubicacion] ?? '').trim()
          : '';
      const ubicacion: TipoUbicacionValor = TIPOS_UBICACION.includes(
        ubicacionRaw as TipoUbicacionValor,
      )
        ? (ubicacionRaw as TipoUbicacionValor)
        : TipoUbicacion.OFICINA;

      try {
        const [nuevo] = await this.db
          .insert(equipos)
          .values({
            programaId: programaIdNuevo,
            tipoEquipoId: tipoEquipoIdFinal,
            numeroSerie: numeroSerieFinal,
            nombreModelo: modelo || null,
            marca: marca || null,
            estadoCalibracion,
            estadoOperatividad,
            ubicacion,
            activo: true,
          } as typeof equipos.$inferInsert)
          .returning();

        try {
          await this.db.insert(auditoriaAcciones).values({
            usuarioId,
            accion: 'equipo.importar',
            tablaAfectada: 'equipos',
            registroId: nuevo.id,
            datosDespues: { numeroSerie, tipoEquipoId },
          });
        } catch {
          // auditoría secundaria
        }

        seriesExistentes.set(numeroSerie.toLowerCase(), true);
        creados++;
        detalles.push({
          fila: i,
          numeroSerie,
          estado: 'creado',
          mensaje: `Tipo: ${tipoNombreRaw}`,
        });
        console.log(`${logCtx} ${filaLabel} serie=${numeroSerie} creado`);
      } catch (err) {
        const msg = `${filaLabel}: ${err instanceof Error ? err.message : 'Error al insertar'}`;
        errores.push(msg);
        detalles.push({
          fila: i,
          numeroSerie,
          estado: 'error_insertar',
          mensaje: msg,
        });
        console.log(`${logCtx} ${msg}`);
      }
    }

    console.log(
      `${logCtx} Resumen: filas=${worksheet.rowCount}, creados=${creados}, omitidos=${omitidos}, vacias=${vacias}, errores=${errores.length}`,
    );
    return { creados, omitidos, vacias, errores, detalles };
  }

  // ─── Eliminar equipo (soft delete) ────────────────────────────────────────

  async eliminarEquipo(equipoId: string, usuarioId: string | null) {
    const [equipo] = await this.db
      .select({ id: equipos.id, numeroSerie: equipos.numeroSerie })
      .from(equipos)
      .where(and(eq(equipos.id, equipoId), eq(equipos.activo, true)))
      .limit(1);

    if (!equipo)
      throw new NotFoundException(`Equipo con ID ${equipoId} no encontrado.`);

    await this.db
      .update(equipos)
      .set({ activo: false, updatedAt: new Date().toISOString() })
      .where(eq(equipos.id, equipoId));

    try {
      await this.db.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'equipo.eliminar',
        tablaAfectada: 'equipos',
        registroId: equipoId,
        datosDespues: { numeroSerie: equipo.numeroSerie, activo: false },
      });
    } catch {
      // auditoría secundaria
    }

    return { message: `Equipo ${equipo.numeroSerie} eliminado correctamente.` };
  }

  // ─── Helpers privados ─────────────────────────────────────────────────────

  private async _assertEquipoExiste(id: string) {
    const [existe] = await this.db
      .select({ id: equipos.id })
      .from(equipos)
      .where(and(eq(equipos.id, id), eq(equipos.activo, true)))
      .limit(1);

    if (!existe) {
      throw new NotFoundException(`Equipo con ID ${id} no encontrado.`);
    }
  }

  private _guardarArchivo(
    archivo: Express.Multer.File,
    equipoId: string,
  ): string {
    const uploadDir = path.join(process.cwd(), 'uploads', 'certificados');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const nombreFinal = `${equipoId}_${Date.now()}.pdf`;
    fs.writeFileSync(path.join(uploadDir, nombreFinal), archivo.buffer);
    return `/uploads/certificados/${nombreFinal}`;
  }

  private _normalizarHeader(header: string): string {
    return header
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  private _detectarColumnas(headers: string[]): Record<string, number> {
    const idx: Record<string, number> = {};
    headers.forEach((h, i) => {
      const palabras = h.split(' ');
      const tieneSerie = palabras.some(
        (p) => p === 'serie' || p === 'serieno' || p === 'sn' || p === 's/n',
      );
      const tieneNumero =
        palabras.includes('numero') ||
        palabras.includes('nro') ||
        palabras.includes('no') ||
        palabras.includes('n');

      if (h.includes('codigo')) idx.codigo = i;
      if (h.includes('detalle')) idx.detalle = i;
      if (h === 'marca') idx.marca = i;
      if (h === 'modelo') idx.modelo = i;
      if (
        (tieneSerie && tieneNumero) ||
        h === 'serie' ||
        h === 'sn' ||
        h === 's/n'
      )
        idx.numeroSerie = i;
      if (h.includes('tipo') && (h.includes('equipo') || h === 'tipo'))
        idx.tipo = i;
      if (h.includes('calibracion')) idx.estadoCalibracion = i;
      if (h.includes('operatividad')) idx.estadoOperatividad = i;
      if (h === 'ubicacion') idx.ubicacion = i;
    });
    return idx;
  }

  private textoCelda(valor: unknown): string {
    return String(valor);
  }

  private _normalizarEstado(
    valor: string,
    permitidos: readonly string[],
    defecto: string,
  ): string {
    const normalizado = valor
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '_')
      .replace(/[^a-z_]/g, '');
    if (permitidos.includes(normalizado)) return normalizado;
    // alias comunes
    if (normalizado === 'porescar' || normalizado === 'porvencer')
      return 'por_vencer';
    if (normalizado === 'sincertificado') return 'sin_certificado';
    if (normalizado === 'enmantenimiento') return 'en_mantenimiento';
    if (normalizado === 'pendienterevision') return 'pendiente_revision';
    return defecto;
  }

  private _extraerMarcaModeloDesdeDetalle(detalle: string): {
    marca: string;
    modelo: string;
  } {
    const limpio = detalle.replace(/\s+/g, ' ').trim();

    const marcaMatch = limpio.match(/marca[:\s]+([^,]+)/i);
    const marca = marcaMatch ? marcaMatch[1].trim() : '';

    const modeloPatterns = [
      /mod(?:elo)?[:\s]+([^,]+)/i,
      /modelo[:\s]+([^,]+)/i,
    ];
    let modelo = '';
    for (const pattern of modeloPatterns) {
      const match = limpio.match(pattern);
      if (match) {
        modelo = match[1].trim();
        break;
      }
    }

    return { marca, modelo };
  }

  /**
   * Resuelve el número de serie real a partir del valor del Excel.
   * - Si está vacío o es "-", usa el código como fallback.
   * - Si está en notación científica (p. ej. IMEI redondeado por Excel),
   *   intenta extraer IMEI/SN del detalle.
   */
  private _resolverNumeroSerie(
    numeroSerieRaw: string,
    codigoRaw: string,
    detalleRaw: string,
    fila: number,
  ): string | null {
    const INVALIDOS = ['', '-', 'n/a', 'na', 's/n', 'sn'];
    let serie = numeroSerieRaw.trim();

    if (INVALIDOS.includes(serie.toLowerCase())) {
      serie = codigoRaw.trim();
    }

    // Notación científica: Excel convierte IMEIs largos a "8.63736E+14"
    if (/^[0-9.]+[eE][+-]?[0-9]+$/.test(serie) && detalleRaw) {
      const posibles = [
        detalleRaw.match(/(?:imei|s\/n|sn|serie)[\s:]*(\S+)/i)?.[1],
        detalleRaw.match(/\b\d{14,17}\b/)?.[0],
      ].filter(Boolean);
      if (posibles.length > 0) {
        serie = posibles[0]!;
        console.log(
          `[SIGMA:importarEquipos] Fila ${fila} notación científica resuelta a: ${serie}`,
        );
      }
    }

    return serie || null;
  }
}
