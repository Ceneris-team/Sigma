import * as dotenv from 'dotenv';
import { cargarSecretos } from './config/cargar-secretos';
import { validarEntorno } from './config/validar-entorno';

/**
 * Punto de entrada. Primero los secretos (AWS Secrets Manager si hay
 * `AWS_SECRET_ID`; si no, el `.env` de siempre) y recién después la app:
 * el import es dinámico a propósito, porque `db/client.ts` lee
 * `DATABASE_URL` al importarse. Ver config/cargar-secretos.ts.
 */
async function main() {
  const cargadas = await cargarSecretos();
  if (cargadas.length) {
    console.log(
      `[SIGMA:secretos] ${cargadas.length} claves cargadas de AWS Secrets Manager (${process.env.AWS_SECRET_ID}): ${cargadas.join(', ')}`,
    );
  }
  // La configuración se valida aquí, antes de cargar Nest (OBS-HT16-05). Si
  // la validación quedara solo en ConfigModule, @nestjs/config v4 reportaría
  // el error por el ExceptionHandler de Nest, con todo el stack. Desde aquí,
  // el catch de abajo imprime únicamente el mensaje. Se lee el mismo .env que
  // db/client.ts y, como dotenv no pisa variables ya definidas, los valores
  // del gestor de secretos tienen prioridad.
  dotenv.config({ quiet: true });
  validarEntorno(process.env);
  const { arrancar } = await import('./arranque.js');
  await arrancar();
}

main().catch((err: unknown) => {
  console.error(
    '[SIGMA] No se pudo arrancar:',
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
});
