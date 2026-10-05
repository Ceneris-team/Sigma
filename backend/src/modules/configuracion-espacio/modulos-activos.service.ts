import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { programaModulos } from '../../db/schema/configuracion';
import { DB } from '../../db/tokens';

/** Corto a propósito: si falla una invalidación, un módulo apagado tarda esto en cerrarse. */
const CACHE_TTL_MS = 30_000;

/**
 * Módulos encendidos de cada programa (`programa_modulos.activo`), cacheados
 * en memoria para el `ModuloActivoGuard`, que los consulta en CADA petición
 * a un endpoint con @RequiereModulo. Los cambios del panel (fijarModulos /
 * cambiarModulo) llaman a `invalidar` y se notan en la siguiente petición.
 */
@Injectable()
export class ModulosActivosService {
  private readonly cache = new Map<string, { claves: Set<string>; en: number }>();
  private readonly enCurso = new Map<string, Promise<Set<string>>>();

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  async activos(programaId: string): Promise<Set<string>> {
    const guardado = this.cache.get(programaId);
    if (guardado && Date.now() - guardado.en < CACHE_TTL_MS) return guardado.claves;

    let carga = this.enCurso.get(programaId);
    if (!carga) {
      carga = this.cargar(programaId).finally(() => this.enCurso.delete(programaId));
      this.enCurso.set(programaId, carga);
    }
    return carga;
  }

  invalidar(programaId?: string): void {
    if (programaId) this.cache.delete(programaId);
    else this.cache.clear();
  }

  private async cargar(programaId: string): Promise<Set<string>> {
    const filas = await this.db
      .select({ clave: programaModulos.moduloClave })
      .from(programaModulos)
      .where(and(eq(programaModulos.programaId, programaId), eq(programaModulos.activo, true)));
    const claves = new Set(filas.map((f) => f.clave));
    this.cache.set(programaId, { claves, en: Date.now() });
    return claves;
  }
}
