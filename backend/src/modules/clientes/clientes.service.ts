// ─── clientes.service.ts ──────────────────────────────────────────────────────
import { Injectable, Inject } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema';
import { clientes } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

@Injectable()
export class ClientesService {
  constructor(
    @Inject(DB)
    private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  /** Lista clientes activos para el dropdown del formulario de proyecto */
  async listarActivos() {
    return this.db
      .select({
        id: clientes.id,
        razonSocial: clientes.razonSocial,
        ruc: clientes.ruc,
      })
      .from(clientes)
      .where(eq(clientes.activo, true))
      .orderBy(clientes.razonSocial);
  }
}