import { Inject, Injectable } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { programas } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import type { ProgramaContexto } from '../../common/programa-contexto';
import { comoPlataforma } from '../../db/contexto-rls';

const CACHE_TTL_MS = 60_000;

/**
 * Resuelve el `ProgramaContexto` de una petición a partir del programa del
 * usuario o del header `X-Programa`. Cachea la tabla `programas` (son pocas
 * filas y cambian casi nunca) para no pegarle a la BD en cada request; los
 * altas/ediciones de programas llaman a `invalidar()`.
 */
@Injectable()
export class ProgramaContextoService {
  private porId = new Map<string, ProgramaContexto>();
  private porCodigo = new Map<string, ProgramaContexto>();
  private cargadoEn = 0;
  private carga: Promise<void> | null = null;

  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  invalidar(): void {
    this.cargadoEn = 0;
  }

  async porProgramaId(id: string | null | undefined): Promise<ProgramaContexto | null> {
    if (!id) return null;
    await this.asegurarCache();
    return this.porId.get(id) ?? null;
  }

  async porCodigoPrograma(codigo: string | null | undefined): Promise<ProgramaContexto | null> {
    const limpio = codigo?.trim().toUpperCase();
    if (!limpio) return null;
    await this.asegurarCache();
    return this.porCodigo.get(limpio) ?? null;
  }

  private async asegurarCache(): Promise<void> {
    if (Date.now() - this.cargadoEn < CACHE_TTL_MS) return;
    if (!this.carga) {
      this.carga = this.recargar().finally(() => {
        this.carga = null;
      });
    }
    await this.carga;
  }

  private async recargar(): Promise<void> {
    // HT-21: se resuelve ANTES de saber el tenant de la petición.
    const filas = await comoPlataforma('resolver el espacio de la petición', () =>
      this.db
        .select({
          id: programas.id,
          codigo: programas.codigo,
          esDemo: programas.esDemo,
          plantillaCodigo: programas.plantillaCodigo,
        })
        .from(programas),
    );

    const porId = new Map<string, ProgramaContexto>();
    const porCodigo = new Map<string, ProgramaContexto>();
    for (const f of filas) {
      const ctx: ProgramaContexto = {
        id: f.id,
        codigo: f.codigo,
        esDemo: f.esDemo,
        plantillaCodigo: f.plantillaCodigo ?? null,
      };
      porId.set(ctx.id, ctx);
      porCodigo.set(ctx.codigo.toUpperCase(), ctx);
    }
    this.porId = porId;
    this.porCodigo = porCodigo;
    this.cargadoEn = Date.now();
  }
}
