import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import { eq, and, desc, ilike, or } from 'drizzle-orm';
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

@Injectable()
export class EquiposService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ─── Listar equipos con filtros ───────────────────────────────────────────

  async listar(query: EquipoQueryDto) {
    const { estadoCalibracion, estadoOperatividad, tipoEquipoId, busqueda } =
      query;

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
        tipoNombre: tiposEquipo.nombre,
        tipoId: tiposEquipo.id,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(...condiciones))
      .orderBy(tiposEquipo.nombre, equipos.numeroSerie);

    // Filtro por búsqueda en memoria (numero_serie o nombre_modelo)
    const filtrados = busqueda
      ? resultados.filter(
          (e) =>
            e.numeroSerie.toLowerCase().includes(busqueda.toLowerCase()) ||
            e.nombreModelo?.toLowerCase().includes(busqueda.toLowerCase()),
        )
      : resultados;

    // Para cada equipo, traer su certificado vigente
    const ids = filtrados.map((e) => e.id);
    const certs =
      ids.length > 0
        ? await this.db
            .select({
              equipoId: certificadosCalibracion.equipoId,
              id: certificadosCalibracion.id,
              numeroCertificado: certificadosCalibracion.numeroCertificado,
              fechaVencimiento: certificadosCalibracion.fechaVencimiento,
              laboratorio: certificadosCalibracion.laboratorio,
            })
            .from(certificadosCalibracion)
            .where(eq(certificadosCalibracion.vigente, true))
        : [];

    const certsPorEquipo = Object.fromEntries(
      certs.map((c) => [c.equipoId, c]),
    );

    return filtrados.map((e) => ({
      id: e.id,
      numeroSerie: e.numeroSerie,
      nombreModelo: e.nombreModelo,
      marca: e.marca,
      tipo: { id: e.tipoId, nombre: e.tipoNombre },
      estadoCalibracion: e.estadoCalibracion,
      estadoOperatividad: e.estadoOperatividad,
      ubicacion: e.ubicacion,
      fechaProximaCalibracion: e.fechaProximaCalibracion,
      certificadoVigente: certsPorEquipo[e.id] ?? null,
    }));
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
    usuarioId: string,
  ) {
    await this._assertEquipoExiste(equipoId);

    // Validar fechas
    if (new Date(dto.fechaVencimiento) <= new Date(dto.fechaEmision)) {
      throw new BadRequestException(
        'La fecha de vencimiento debe ser posterior a la fecha de emisión.',
      );
    }

    // Guardar PDF en disco
    const archivoPdfUrl = this._guardarArchivo(archivo, equipoId);

    // INSERT con vigente = TRUE
    // El trigger trg_sync_calibracion_equipo se dispara automáticamente:
    //   1. Pone el certificado anterior en vigente = FALSE
    //   2. Actualiza equipos.estado_calibracion
    //   3. Actualiza equipos.fecha_proxima_calibracion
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

    // Registrar en auditoría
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

    // Devolver el equipo actualizado para que el frontend refleje el nuevo estado
    return this.obtenerPorId(equipoId);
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
}