// ─── sedes-mineras.service.ts ─────────────────────────────────────────────────
import { Injectable, Inject } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema';
import { sedesMineras } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

@Injectable()
export class SedesMinérasService {
  constructor(
    @Inject(DB)
    private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  /** Lista sedes activas con días de traslado/inducción (útil para HU-47) */
  async listarActivas() {
    return this.db
      .select({
        id: sedesMineras.id,
        nombre: sedesMineras.nombre,
        ubicacion: sedesMineras.ubicacion,
        diasTraslado: sedesMineras.diasTraslado,
        diasInduccion: sedesMineras.diasInduccion,
      })
      .from(sedesMineras)
      .where(eq(sedesMineras.activa, true))
      .orderBy(sedesMineras.nombre);
  }
}