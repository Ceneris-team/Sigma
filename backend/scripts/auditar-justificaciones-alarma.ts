/**
 * Inventario de SIG-797. Ejecutar con DATABASE_URL del entorno a revisar.
 * La salida solo incluye identificadores de las justificaciones y programas.
 */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { sqlExisteAlarma } from '../src/modules/analisis-gases/jornadas/analisis-datos-alarmas';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Define DATABASE_URL para el entorno a revisar.');

  const cliente = postgres(url, { max: 1 });
  try {
    const db = drizzle(cliente);
    const existe = sqlExisteAlarma({
      programaId: sql`j.programa_id`,
      equipo: sql`j.equipo`,
      gas: sql`j.gas`,
      nivel: sql`j.nivel`,
      sentido: sql`j.sentido`,
      inicio: sql`date_trunc('second', j.inicio)`,
    });
    await db.transaction(
      async (tx) => {
        const [totales] = await tx.execute<{ revisadas: number }>(sql`
          SELECT count(*)::int AS revisadas FROM gas_alarma_justificaciones
        `);
        const huerfanas = await tx.execute<{
          id: string;
          programa_id: string;
        }>(sql`
          SELECT j.id, j.programa_id
          FROM gas_alarma_justificaciones j
          WHERE NOT ${existe}
          ORDER BY j.programa_id, j.id
        `);
        console.log(
          JSON.stringify({
            revisadas: totales.revisadas,
            sinAlarma: huerfanas.length,
            registros: Array.from(huerfanas),
          }),
        );
      },
      { accessMode: 'read only', isolationLevel: 'repeatable read' },
    );
  } finally {
    await cliente.end();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Error al auditar las justificaciones.',
  );
  process.exitCode = 1;
});
