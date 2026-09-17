// ─── clientes.service.ts ──────────────────────────────────────────────────────
import {
  BadRequestException,
  Injectable,
  Inject,
  NotFoundException,
} from '@nestjs/common';
import { eq, ilike, or, and } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema';
import { clientes, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { filtroPrograma, programaIdParaNuevo } from '../../common/programa-contexto';
import { CreateClienteDto } from './dto/create-cliente.dto';
import { UpdateClienteDto } from './dto/update-cliente.dto';

@Injectable()
export class ClientesService {
  constructor(
    @Inject(DB)
    private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  /** Lista clientes activos (con búsqueda opcional) para dropdowns y admin. */
  async listarActivos(q?: string) {
    const conditions: any[] = [eq(clientes.activo, true), filtroPrograma(clientes.programaId)];
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push(
        or(ilike(clientes.razonSocial, term), ilike(clientes.ruc, term)),
      );
    }
    return this.db
      .select({
        id: clientes.id,
        razonSocial: clientes.razonSocial,
        ruc: clientes.ruc,
        contacto: clientes.contacto,
        email: clientes.email,
        telefono: clientes.telefono,
        activo: clientes.activo,
        createdAt: clientes.createdAt,
        updatedAt: clientes.updatedAt,
      })
      .from(clientes)
      .where(and(...conditions))
      .orderBy(clientes.razonSocial);
  }

  /** Lista TODOS los clientes (incluyendo inactivos) para administración. */
  async listarTodos(q?: string) {
    const conditions: any[] = [filtroPrograma(clientes.programaId)];
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push(
        or(ilike(clientes.razonSocial, term), ilike(clientes.ruc, term)),
      );
    }
    const base = this.db
      .select({
        id: clientes.id,
        razonSocial: clientes.razonSocial,
        ruc: clientes.ruc,
        contacto: clientes.contacto,
        email: clientes.email,
        telefono: clientes.telefono,
        activo: clientes.activo,
        createdAt: clientes.createdAt,
        updatedAt: clientes.updatedAt,
      })
      .from(clientes);
    const rows = conditions.length
      ? await base.where(and(...conditions))
      : await base;
    return rows.sort((a, b) => a.razonSocial.localeCompare(b.razonSocial, 'es'));
  }

  async obtenerPorId(id: string) {
    const [row] = await this.db
      .select()
      .from(clientes)
      .where(eq(clientes.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Cliente con id ${id} no encontrado.`);
    }
    return row;
  }

  async crear(dto: CreateClienteDto) {
    const nombreNormalizado = dto.razonSocial.trim();
    if (!nombreNormalizado) {
      throw new BadRequestException('La razón social no puede estar vacía.');
    }

    // Evitar duplicados por RUC si se proporciona
    if (dto.ruc && dto.ruc.trim()) {
      const [existe] = await this.db
        .select({ id: clientes.id })
        .from(clientes)
        .where(and(eq(clientes.ruc, dto.ruc.trim()), filtroPrograma(clientes.programaId)))
        .limit(1);
      if (existe) {
        throw new BadRequestException(
          `Ya existe un cliente con RUC ${dto.ruc.trim()}.`,
        );
      }
    }

    const [nuevo] = await this.db
      .insert(clientes)
      .values({
        programaId: programaIdParaNuevo(),
        razonSocial: nombreNormalizado,
        ruc: dto.ruc?.trim() || null,
        contacto: dto.contacto?.trim() || null,
        email: dto.email?.trim() || null,
        telefono: dto.telefono?.trim() || null,
        activo: true,
      })
      .returning();
    return nuevo;
  }

  async actualizar(id: string, dto: UpdateClienteDto) {
    await this.obtenerPorId(id);
    const updateData: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (dto.razonSocial !== undefined) updateData.razonSocial = dto.razonSocial.trim();
    if (dto.ruc !== undefined) updateData.ruc = dto.ruc.trim() || null;
    if (dto.contacto !== undefined) updateData.contacto = dto.contacto.trim() || null;
    if (dto.email !== undefined) updateData.email = dto.email.trim() || null;
    if (dto.telefono !== undefined) updateData.telefono = dto.telefono.trim() || null;
    if (dto.activo !== undefined) updateData.activo = dto.activo;

    const [actualizado] = await this.db
      .update(clientes)
      .set(updateData)
      .where(eq(clientes.id, id))
      .returning();
    return actualizado;
  }

  /**
   * Soft-delete: marca activo=false.
   * Si el cliente está vinculado a proyectos, no se puede desactivar
   * (los proyectos tienen cliente_id NOT NULL). El admin debe primero
   * reasignar o cerrar los proyectos antes de eliminar el cliente.
   */
  async eliminar(id: string) {
    await this.obtenerPorId(id);

    const vinculados = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre })
      .from(proyectos)
      .where(eq(proyectos.clienteId, id))
      .limit(1);

    if (vinculados.length > 0) {
      throw new BadRequestException(
        `No se puede eliminar el cliente porque está vinculado a ${vinculados.length === 1 ? 'el proyecto' : 'proyectos'}: ` +
        `${vinculados.map(p => p.nombre).join(', ')}. ` +
        `Reasigna o elimina los proyectos primero.`,
      );
    }

    await this.db
      .update(clientes)
      .set({ activo: false, updatedAt: new Date().toISOString() })
      .where(eq(clientes.id, id));

    return { id, eliminado: true };
  }
}
