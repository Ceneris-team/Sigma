import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from './db/schema';
import { DB } from './db/tokens';

export interface EstadoSalud {
  estado: 'ok' | 'degradado';
  /** `false` si la consulta de sondeo a Postgres falla. */
  baseDatos: boolean;
  /** ISO 8601, para distinguir una respuesta viva de una cacheada. */
  fecha: string;
}

@Injectable()
export class AppService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  getHello(): string {
    return 'Hello World!';
  }

  /**
   * Sondeo para nginx, pm2 y el badge de conexión del frontend. No devuelve
   * ningún dato de negocio, por eso puede ser público: solo dice si el proceso
   * responde y si la base contesta.
   *
   * Nunca lanza. Un fallo de Postgres devuelve 200 con `estado: 'degradado'`,
   * porque el proceso sigue vivo y lo que interesa del sondeo es distinguir
   * "el backend no está" de "el backend está pero la base no contesta". Quien
   * quiera alertar mira el campo, no el código HTTP.
   */
  async getSalud(): Promise<EstadoSalud> {
    let baseDatos = false;
    try {
      await this.db.execute(sql`SELECT 1`);
      baseDatos = true;
    } catch {
      baseDatos = false;
    }
    return {
      estado: baseDatos ? 'ok' : 'degradado',
      baseDatos,
      fecha: new Date().toISOString(),
    };
  }
}
