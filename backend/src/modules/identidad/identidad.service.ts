import { contextoRlsActual, ROL_PLATAFORMA } from '../../db/contexto-rls';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { programaActual } from '../../common/programa-contexto';
import { IdentidadDto, type Identidad } from './identidad.dto';
import {
  identidadExcel,
  identidadPdf,
  validarIdentidad,
} from './identidad.archivos';

@Injectable()
export class IdentidadService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}
  private exigirAlcance(id: string) {
    const ctx = contextoRlsActual();
    if (ctx.rol !== ROL_PLATAFORMA && (!ctx.tenantId || ctx.tenantId !== id))
      throw new NotFoundException('Organización no encontrada.');
  }
  async obtener(id: string): Promise<Identidad | null> {
    this.exigirAlcance(id);
    const [org] = await this.db
      .select({ configuracion: schema.organizaciones.configuracion })
      .from(schema.organizaciones)
      .where(eq(schema.organizaciones.id, id))
      .limit(1);
    if (!org) throw new NotFoundException('Organización no encontrada.');
    return (org.configuracion.identidadVisual as Identidad | undefined) ?? null;
  }
  async guardar(id: string, dto: IdentidadDto, usuarioId: string) {
    this.exigirAlcance(id);
    const marca = await validarIdentidad(dto);
    await this.db.transaction(async (tx) => {
      const [org] = await tx
        .update(schema.organizaciones)
        .set({
          configuracion: sql`jsonb_set(${schema.organizaciones.configuracion}, '{identidadVisual}', ${JSON.stringify(marca)}::jsonb)`,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.organizaciones.id, id))
        .returning({ id: schema.organizaciones.id });
      if (!org) throw new NotFoundException('Organización no encontrada.');
      // No duplicar los bytes de la imagen en la auditoría.
      await tx.insert(schema.auditoriaAcciones).values({
        usuarioId,
        accion: 'identidad_visual_actualizada',
        tablaAfectada: 'organizaciones',
        registroId: id,
        datosDespues: {
          tenantId: id,
          ...marca,
          logo: marca.logo ? 'PNG validado' : null,
        },
      });
    });
    return marca;
  }
  async aplicar(
    buffer: Buffer,
    nombre: string,
    tenantId = programaActual()?.id,
  ): Promise<Buffer> {
    if (!tenantId || !/\.(pdf|xlsx)$/i.test(nombre)) return buffer;
    const marca = await this.obtener(tenantId);
    if (!marca) return buffer;
    return nombre.toLowerCase().endsWith('.pdf')
      ? identidadPdf(buffer, marca)
      : identidadExcel(buffer, marca);
  }
}
