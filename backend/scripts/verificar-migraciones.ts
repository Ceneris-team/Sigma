/**
 * HT-29: falla si dos migraciones de backend/drizzle comparten prefijo, si una
 * no está en la lista ordenada de src/db/migraciones.ts o si la lista se sale
 * del orden alfabético. Lo corre el CI en cada PR.
 *
 *   npm run db:verificar-migraciones
 */
import { readdirSync } from 'fs';
import { join } from 'path';
import {
  CADENA_MIGRACIONES,
  verificarMigraciones,
} from '../src/db/migraciones';

const errores = verificarMigraciones(
  readdirSync(join(__dirname, '..', 'drizzle')),
);

if (errores.length > 0) {
  console.error(`Numeración de migraciones con ${errores.length} problema(s):`);
  for (const e of errores) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(
  `Migraciones OK: ${CADENA_MIGRACIONES.length} archivos, prefijos únicos y en orden.`,
);
