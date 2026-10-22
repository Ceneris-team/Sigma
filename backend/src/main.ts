import { cargarSecretos } from './config/cargar-secretos';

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
