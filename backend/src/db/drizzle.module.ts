import { Module, Global } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { DB } from './tokens';
import { postgresJsConRls } from './pools-rls';

// Nota: DB es el simbolo de inyeccion. Se define UNA VEZ en db/tokens
// y se importa en cada service que lo necesite.

const drizzleProvider = {
  provide: DB,
  useFactory: () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL no definida en las variables de entorno');
    }
    const sql = postgres(connectionString, {
      max: 10,          // pool de 10 conexiones
      idle_timeout: 30, // cerrar conexiones idle después de 30s
    });
    // HT-21: cada consulta fija app.tenant_id y el rol en su conexión (RLS).
    return drizzle({ client: postgresJsConRls(sql), schema });
  },
};

@Global() // Global = disponible en todos los módulos sin importarlo explícitamente
@Module({
  providers: [drizzleProvider],
  exports: [drizzleProvider],
})
export class DrizzleModule {}
