// src/modules/equipos/equipos.service.ts
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
} from '@nestjs/common';

// importaciones necesarias para actualizacion de estado de dispositivo
import { ActualizarEstadoDto } from './dto/actualizar-estado.dto';
import { equiposHistorialEstado } from '../../db/schema/equipos';

import { eq, and, desc, ilike, or, sql, count } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import * as path from 'path';
import * as fs from 'fs';

import * as schema from '../../db/schema';
import {
  equipos,
  tiposEquipo,
  certificadosCalibracion,
} from '../../db/schema/equipos';
import { auditoriaAcciones } from '../../db/schema/auth';
import { DB } from '../../db/tokens';

import { EquipoQueryDto } from './dto/equipo-query.dto';
import { CargarCertificadoDto } from './dto/cargar-certificado.dto';

// ─── Tipos de respuesta ───────────────────────────────────────────────────────
// Se declaran aquí para que el controller y el futuro frontend los usen como
// contrato. Cuando llegue una segunda fuente de datos, estos tipos no cambian;
// solo cambia la implementación interna de cada método.

export interface ResumenCalibracion {
  vigente:        number;
  por_vencer:     number;
  vencida:        number;
  sin_certificado: number;
  total:          number;
}

export interface PaginatedEquipos<T> {
  data:       T[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class EquiposService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ─── HU-01: Resumen de calibración (tarjetas del dashboard) ──────────────
  //
  // Devuelve los 4 contadores que necesita el dashboard:
  //   { vigente, por_vencer, vencida, sin_certificado, total }
  //
  // La query agrupa por estado_calibracion directamente en PostgreSQL usando
  // el campo que ya mantiene el trigger trg_sync_calibracion_equipo.
  // No se calcula nada en el service: el estado ya está correcto en la DB.
  //
  // Preparado para segunda fuente: si mañana hay otra DB, este método
  // permanece igual; solo se reemplaza la implementación de la query.

  async getResumenCalibracion(): Promise<ResumenCalibracion> {
    const filas = await this.db
      .select({
        estado: equipos.estadoCalibracion,
        cantidad: count(equipos.id),
      })
      .from(equipos)
      .where(eq(equipos.activo, true))
      .groupBy(equipos.estadoCalibracion);

    // Inicializar en 0 para que siempre devuelva los 4 estados aunque alguno
    // no tenga equipos (evita que el frontend tenga que manejar claves ausentes)
    const resumen: ResumenCalibracion = {
      vigente:         0,
      por_vencer:      0,
      vencida:         0,
      sin_certificado: 0,
      total:           0,
    };

    for (const fila of filas) {
      const cantidad = Number(fila.cantidad);
      resumen[fila.estado] = cantidad;
      resumen.total += cantidad;
    }

    return resumen;
  }

  // ─── HU-01: Listar equipos con filtros y paginación ──────────────────────
  //
  // Cambios respecto a la versión anterior:
  //   1. La búsqueda por número de serie / modelo ahora se hace en DB con
  //      ilike() en lugar de filtrar en memoria. Esto es necesario para que
  //      la paginación sea correcta (contar sobre el total real, no sobre un
  //      subconjunto ya traído a Node).
  //   2. Se agrega paginación real con limit/offset.
  //   3. Los certificados vigentes se traen en la misma query con leftJoin
  //      en lugar de una segunda query por IDs. Menos round-trips a la DB.

  async listar(query: EquipoQueryDto): Promise<PaginatedEquipos<unknown>> {
    const {
      estadoCalibracion,
      estadoOperatividad,
      tipoEquipoId,
      busqueda,
      page  = 1,
      limit = 20,
    } = query;

    // ── Construir condiciones ──────────────────────────────────────────────
    const condiciones = [eq(equipos.activo, true)];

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
        sql`(${equipos.numeroSerie} ILIKE ${termino} OR ${equipos.nombreModelo} ILIKE ${termino})`,
      );
    }

    const whereClause = and(...condiciones);

    // ── Total para paginación ─────────────────────────────────────────────
    const [{ total }] = await this.db
      .select({ total: count(equipos.id) })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(whereClause);

    const totalNum  = Number(total);
    const offset    = (page - 1) * limit;
    const totalPages = Math.ceil(totalNum / limit);

    // ── Query principal con leftJoin al certificado vigente ───────────────
    // leftJoin porque un equipo puede no tener certificado (sin_certificado).
    // La condición del join filtra directamente vigente = true para traer
    // solo el certificado activo, no todos los históricos.
    const resultados = await this.db
      .select({
        // Equipo
        id:                      equipos.id,
        numeroSerie:             equipos.numeroSerie,
        nombreModelo:            equipos.nombreModelo,
        marca:                   equipos.marca,
        estadoCalibracion:       equipos.estadoCalibracion,
        estadoOperatividad:      equipos.estadoOperatividad,
        ubicacion:               equipos.ubicacion,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
        // Tipo de equipo
        tipoId:     tiposEquipo.id,
        tipoNombre: tiposEquipo.nombre,
        // Certificado vigente (puede ser null si no tiene)
        certId:               certificadosCalibracion.id,
        certNumero:           certificadosCalibracion.numeroCertificado,
        certFechaEmision: certificadosCalibracion.fechaEmision,  // ← debe estar
        certFechaVencimiento: certificadosCalibracion.fechaVencimiento,
        certLaboratorio:      certificadosCalibracion.laboratorio,
        certArchivoUrl:       certificadosCalibracion.archivoPdfUrl,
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

    // ── Mapear a forma limpia ─────────────────────────────────────────────
    const data = resultados.map((r) => ({
      id:                      r.id,
      numeroSerie:             r.numeroSerie,
      nombreModelo:            r.nombreModelo,
      marca:                   r.marca,
      estadoCalibracion:       r.estadoCalibracion,
      estadoOperatividad:      r.estadoOperatividad,
      ubicacion:               r.ubicacion,
      fechaProximaCalibracion: r.fechaProximaCalibracion,
      tipo: {
        id:     r.tipoId,
        nombre: r.tipoNombre,
      },
      // null si no tiene certificado (frontend muestra "Sin certificado")
      certificadoVigente: r.certId
        ? {
            id:              r.certId,
            numeroCertificado: r.certNumero,
            fechaEmision:      r.certFechaEmision,
            fechaVencimiento:  r.certFechaVencimiento,
            laboratorio:       r.certLaboratorio,
            archivoPdfUrl:     r.certArchivoUrl,
          }
        : null,
    }));

    return {
      data,
      total:      totalNum,
      page,
      limit,
      totalPages,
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
      tipo:               resultado.tipos_equipo,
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
        id:                certificadosCalibracion.id,
        numeroCertificado: certificadosCalibracion.numeroCertificado,
        laboratorio:       certificadosCalibracion.laboratorio,
        fechaEmision:      certificadosCalibracion.fechaEmision,
        fechaVencimiento:  certificadosCalibracion.fechaVencimiento,
        archivoPdfNombre:  certificadosCalibracion.archivoPdfNombre,
        archivoPdfUrl:     certificadosCalibracion.archivoPdfUrl,
        vigente:           certificadosCalibracion.vigente,
        createdAt:         certificadosCalibracion.createdAt,
      })
      .from(certificadosCalibracion)
      .where(eq(certificadosCalibracion.equipoId, equipoId))
      .orderBy(desc(certificadosCalibracion.fechaVencimiento));
  }

  // ─── Cargar nuevo certificado ─────────────────────────────────────────────

  async cargarCertificado(
    equipoId:  string,
    dto:       CargarCertificadoDto,
    archivo:   Express.Multer.File,
    usuarioId: string,
  ) {
    await this._assertEquipoExiste(equipoId);

    if (new Date(dto.fechaVencimiento) <= new Date(dto.fechaEmision)) {
      throw new BadRequestException(
        'La fecha de vencimiento debe ser posterior a la fecha de emisión.',
      );
    }

    const archivoPdfUrl = this._guardarArchivo(archivo, equipoId);

    const [nuevoCert] = await this.db
      .insert(certificadosCalibracion)
      .values({
        equipoId,
        numeroCertificado: dto.numeroCertificado,
        laboratorio:       dto.laboratorio,
        fechaEmision:      dto.fechaEmision,
        fechaVencimiento:  dto.fechaVencimiento,
        archivoPdfUrl,
        archivoPdfNombre:  archivo.originalname,
        vigente:           true,
        subidoPor:         usuarioId,
      })
      .returning();

    await this.db.insert(auditoriaAcciones).values({
      usuarioId,
      accion:          'certificado_calibracion.cargar',
      tablaAfectada:   'certificados_calibracion',
      registroId:      nuevoCert.id,
      datosDespues: {
        equipoId,
        numeroCertificado: dto.numeroCertificado,
        fechaVencimiento:  dto.fechaVencimiento,
      },
    });

    return this.obtenerPorId(equipoId);
  }

  async getTiposEquipo() {
    return this.db
      .select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre })
      .from(tiposEquipo)
      .orderBy(tiposEquipo.nombre);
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
    archivo:  Express.Multer.File,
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
  async listarTipos() {
    return this.db
      .select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre })
      .from(tiposEquipo)
      .orderBy(tiposEquipo.nombre);
  }

  async crearEquipo(dto: CrearEquipoDto, usuarioId: string) {
    const [tipo] = await this.db
      .select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre })
      .from(tiposEquipo)
      .where(eq(tiposEquipo.id, dto.tipoEquipoId))
      .limit(1);

    if (!tipo) throw new BadRequestException('Tipo de equipo no encontrado.');

    const [existente] = await this.db
      .select({ id: equipos.id })
      .from(equipos)
      .where(eq(equipos.numeroSerie, dto.numeroSerie))
      .limit(1);

    if (existente) throw new BadRequestException(`Ya existe un equipo con el número de serie "${dto.numeroSerie}".`);

    const [nuevo] = await this.db
      .insert(equipos)
      .values({
        tipoEquipoId:       dto.tipoEquipoId,
        numeroSerie:        dto.numeroSerie,
        nombreModelo:       dto.nombreModelo ?? null,
        marca:              dto.marca ?? null,
        estadoOperatividad: dto.estadoOperatividad ?? 'operativo',
        estadoCalibracion:  'sin_certificado',
        ubicacion:          'en_oficina',
        activo:             true,
      })
      .returning();

    await this.db.insert(auditoriaAcciones).values({
      usuarioId,
      accion:        'equipo.crear',
      tablaAfectada: 'equipos',
      registroId:    nuevo.id,
      datosDespues:  { numeroSerie: dto.numeroSerie, tipoEquipoId: dto.tipoEquipoId },
    });

    return { ...nuevo, tipo: { id: tipo.id, nombre: tipo.nombre }, certificadoVigente: null };
  }
  // ─── HU-03: Actualizar estado de operatividad y ubicación ─────────────────
  async actualizarEstado(
    equipoId: string,
    dto: ActualizarEstadoDto,
    usuarioId: string,
  ) {
    const equipo = await this._assertEquipoExiste(equipoId);

    // Obtener estado actual para el historial
    const [actual] = await this.db
      .select({
        estadoOperatividad: equipos.estadoOperatividad,
        ubicacion:          equipos.ubicacion,
      })
      .from(equipos)
      .where(eq(equipos.id, equipoId))
      .limit(1);

    // Construir los campos a actualizar
    const cambios: Record<string, unknown> = {};
    if (dto.estadoOperatividad) cambios.estadoOperatividad = dto.estadoOperatividad;
    if (dto.ubicacion)          cambios.ubicacion          = dto.ubicacion;
    if (dto.fechaRetornoEstimada !== undefined)
      cambios.fechaRetornoEstimada = dto.fechaRetornoEstimada ?? null;

    if (Object.keys(cambios).length === 0) {
      throw new BadRequestException('Debes enviar al menos un campo para actualizar.');
    }

    // Actualizar equipo
    await this.db
      .update(equipos)
      .set(cambios)
      .where(eq(equipos.id, equipoId));

    // Registrar en historial de estado
    await this.db.insert(equiposHistorialEstado).values({
      equipoId,
      operatividadAnterior: actual.estadoOperatividad,
      operatividadNueva:    dto.estadoOperatividad ?? actual.estadoOperatividad,
      ubicacionAnterior:    actual.ubicacion,
      ubicacionNueva:       dto.ubicacion ?? actual.ubicacion,
      motivo:               dto.motivo ?? null,
      registradoPor:        usuarioId,
    });

    // Auditoría
    await this.db.insert(auditoriaAcciones).values({
      usuarioId,
      accion:        'equipo.actualizar_estado',
      tablaAfectada: 'equipos',
      registroId:    equipoId,
      datosAntes:    { estadoOperatividad: actual.estadoOperatividad, ubicacion: actual.ubicacion },
      datosDespues:  cambios,
    });

    return this.obtenerPorId(equipoId);
  }

  // ─── HU-03: Historial de cambios de estado ────────────────────────────────
  async getHistorialEstado(equipoId: string) {
    await this._assertEquipoExiste(equipoId);

    return this.db
      .select({
        id:                   equiposHistorialEstado.id,
        operatividadAnterior: equiposHistorialEstado.operatividadAnterior,
        operatividadNueva:    equiposHistorialEstado.operatividadNueva,
        ubicacionAnterior:    equiposHistorialEstado.ubicacionAnterior,
        ubicacionNueva:       equiposHistorialEstado.ubicacionNueva,
        motivo:               equiposHistorialEstado.motivo,
        registradoPor:        equiposHistorialEstado.registradoPor,
        createdAt:            equiposHistorialEstado.createdAt,
      })
      .from(equiposHistorialEstado)
      .where(eq(equiposHistorialEstado.equipoId, equipoId))
      .orderBy(desc(equiposHistorialEstado.createdAt));
  }
}