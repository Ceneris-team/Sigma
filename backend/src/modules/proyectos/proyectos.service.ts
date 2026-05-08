import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import { eq, and, desc, inArray } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { CreateProyectoDto } from './dto/create-proyecto.dto';
import {
  ProyectoResponseDto,
  ProyectoListItemDto,
} from './dto/proyecto-response.dto';

import * as schema from '../../db/schema';
import {
  proyectos,
  clientes,
  sedesMineras,
  proyectosHistorial,
} from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

@Injectable()
export class ProyectosService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // ─── HU-12: Crear nuevo proyecto ─────────────────────────────────────────

  async crear(
    dto: CreateProyectoDto,
    usuarioId: string,
  ): Promise<ProyectoResponseDto> {
    // 1. Validar fechas
    if (dto.fechaFin < dto.fechaInicio) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    // 2. Verificar que cliente existe y está activo
    const [cliente] = await this.db
      .select()
      .from(clientes)
      .where(and(eq(clientes.id, dto.clienteId), eq(clientes.activo, true)))
      .limit(1);

    if (!cliente) {
      throw new NotFoundException(
        `Cliente con ID ${dto.clienteId} no encontrado o inactivo.`,
      );
    }

    // 3. Verificar que la sede existe y está activa
    const [sede] = await this.db
      .select()
      .from(sedesMineras)
      .where(
        and(
          eq(sedesMineras.id, dto.sedeMineraId),
          eq(sedesMineras.activa, true),
        ),
      )
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        `Sede minera con ID ${dto.sedeMineraId} no encontrada o inactiva.`,
      );
    }

    // 4. Generar código automático: PROJ-YYYY-NNNN
    const codigo = await this._generarCodigo();

    // 5. Calcular alerta de facturación (si fecha_fin > 7 dic del mismo año)
    const fechaFin = new Date(dto.fechaFin);
    const corteFacturacion = new Date(fechaFin.getFullYear(), 11, 7);
    const alertaFacturacion = fechaFin > corteFacturacion;

    // 6. Insertar proyecto
    const [nuevoProyecto] = await this.db
      .insert(proyectos)
      .values({
        codigo,
        nombre: dto.nombre,
        clienteId: dto.clienteId,
        sedeMineraId: dto.sedeMineraId,
        tipoServicio: dto.tipoServicio ?? null,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        estado: 'en_planificacion',
        alertaFacturacion,
        creadoPor: usuarioId,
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
      registradoPor: usuarioId,
    });

    return this._mapearProyectoCompleto(nuevoProyecto, cliente, sede);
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
        inArray(proyectos.estado, [
          'en_planificacion',
          'activo',
          'reprogramado',
        ]),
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

  // ─── Detalle de un proyecto ───────────────────────────────────────────────

  async obtenerPorId(id: string): Promise<ProyectoResponseDto> {
    const [resultado] = await this.db
      .select()
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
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

  // ─── Helpers privados ─────────────────────────────────────────────────────

  private async _generarCodigo(): Promise<string> {
    const anio = new Date().getFullYear();
    const prefijo = `PROJ-${anio}-`;

    const existentes = await this.db
      .select({ codigo: proyectos.codigo })
      .from(proyectos);

    const nums = existentes
      .map((p) => p.codigo)
      .filter((c): c is string => c !== null && c.startsWith(prefijo))
      .map((c) => parseInt(c.replace(prefijo, ''), 10))
      .filter((n) => !isNaN(n));

    const siguiente = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return `${prefijo}${String(siguiente).padStart(4, '0')}`;
  }

  private _mapearProyectoCompleto(
    proyecto: typeof proyectos.$inferSelect,
    cliente: typeof clientes.$inferSelect,
    sede: typeof sedesMineras.$inferSelect,
  ): ProyectoResponseDto {
    return {
      id: proyecto.id,
      codigo: proyecto.codigo,
      nombre: proyecto.nombre,
      sedeMineraId: sede.id,
      cliente: {
        id: cliente.id,
        razonSocial: cliente.razonSocial,
        ruc: cliente.ruc,
      },
      sede: {
        id: sede.id,
        nombre: sede.nombre,
        ubicacion: sede.ubicacion,
        diasTraslado: sede.diasTraslado,
        diasInduccion: sede.diasInduccion,
      },
      tipoServicio: proyecto.tipoServicio,
      fechaInicio: proyecto.fechaInicio,
      fechaFin: proyecto.fechaFin,
      estado: proyecto.estado,
      alertaFacturacion: proyecto.alertaFacturacion,
      sustentoDocUrl: proyecto.sustentoDocUrl,
      sustentoDocNombre: proyecto.sustentoDocNombre,
      creadoPor: proyecto.creadoPor,
      createdAt: proyecto.createdAt,
      updatedAt: proyecto.updatedAt,
    };
  }
}