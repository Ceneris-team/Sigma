// ─── sedes-mineras.service.ts ─────────────────────────────────────────────────
import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { sedesMineras } from '../../db/schema/proyectos';

@Injectable()
export class SedesMinérasService {

  /** Lista sedes activas con días de traslado/inducción (útil para HU-47) */
  async listarActivas() {
    return db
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