import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema';
import { catalogoOpciones } from '../../db/schema/catalogos';
import { DB } from '../../db/tokens';
import { filtroPrograma, programaIdParaNuevo } from '../../common/programa-contexto';
import { CrearOpcionCatalogoDto } from './dto/crear-opcion-catalogo.dto';
import { ActualizarOpcionCatalogoDto } from './dto/actualizar-opcion-catalogo.dto';

@Injectable()
export class CatalogosService {
  constructor(
    @Inject(DB)
    private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  async listarPorCampo(campo: string) {
    return this.db
      .select()
      .from(catalogoOpciones)
      .where(
        and(
          eq(catalogoOpciones.campo, campo),
          eq(catalogoOpciones.activo, true),
          filtroPrograma(catalogoOpciones.programaId),
        ),
      )
      .orderBy(asc(catalogoOpciones.orden), asc(catalogoOpciones.valor));
  }

  async listarTodos() {
    return this.db
      .select()
      .from(catalogoOpciones)
      .where(filtroPrograma(catalogoOpciones.programaId))
      .orderBy(asc(catalogoOpciones.campo), asc(catalogoOpciones.orden), asc(catalogoOpciones.valor));
  }

  async crear(campo: string, dto: CrearOpcionCatalogoDto, usuarioId: string | null) {
    const valor = dto.valor.trim();
    const [existente] = await this.db
      .select()
      .from(catalogoOpciones)
      .where(
        and(
          eq(catalogoOpciones.campo, campo),
          eq(catalogoOpciones.valor, valor),
          filtroPrograma(catalogoOpciones.programaId),
        ),
      )
      .limit(1);
    if (existente) {
      throw new BadRequestException('Ya existe esa opción en este catálogo.');
    }
    const [creado] = await this.db
      .insert(catalogoOpciones)
      .values({
        campo,
        valor,
        orden: dto.orden ?? 0,
        creadoPor: usuarioId,
        programaId: programaIdParaNuevo(),
      })
      .returning();
    return creado;
  }

  async actualizar(id: string, dto: ActualizarOpcionCatalogoDto) {
    const existente = await this.obtenerPorId(id);
    if (dto.valor !== undefined) {
      const valor = dto.valor.trim();
      const [duplicado] = await this.db
        .select()
        .from(catalogoOpciones)
        .where(
          and(
            eq(catalogoOpciones.campo, existente.campo),
            eq(catalogoOpciones.valor, valor),
            filtroPrograma(catalogoOpciones.programaId),
          ),
        )
        .limit(1);
      if (duplicado && duplicado.id !== id) {
        throw new BadRequestException('Ya existe esa opción en este catálogo.');
      }
    }
    const [actualizado] = await this.db
      .update(catalogoOpciones)
      .set({
        ...(dto.valor !== undefined ? { valor: dto.valor.trim() } : {}),
        ...(dto.orden !== undefined ? { orden: dto.orden } : {}),
        ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(catalogoOpciones.id, id))
      .returning();
    return actualizado;
  }

  async eliminar(id: string) {
    await this.obtenerPorId(id);
    await this.db.delete(catalogoOpciones).where(eq(catalogoOpciones.id, id));
    return { eliminado: true, id };
  }

  private async obtenerPorId(id: string) {
    const [row] = await this.db.select().from(catalogoOpciones).where(eq(catalogoOpciones.id, id)).limit(1);
    if (!row) {
      throw new NotFoundException('Opción de catálogo no encontrada.');
    }
    return row;
  }
}
