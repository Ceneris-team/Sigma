/**
 * CP-028 · insumo de la prueba de exportación a Excel: vuelca a JSON la serie
 * hora a hora que recibe la pantalla, calculada por el `serie()` de
 * producción contra la base local. Solo lee.
 *
 * Uso: npx ts-node scripts/qa-cp028-serie.ts <codigoPrograma> <equipo> <gas> <dia> <salida.json>
 */
import { writeFileSync } from 'node:fs';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { AnalisisDatosService } from '../src/modules/analisis-gases/analisis-datos.service';

async function main() {
  dotenv.config({ quiet: true });
  // El mismo driver que usa la API (postgres-js): las consultas del servicio
  // esperan sus filas como arreglo.
  const cx = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(cx);
  const [codigo, equipo, gas, dia, salida] = process.argv.slice(2);
  if (!salida)
    throw new Error('Uso: <codigoPrograma> <equipo> <gas> <dia> <salida.json>');
  const [programa] = (await db.execute(
    sql`SELECT id FROM programas WHERE codigo = ${codigo}`,
  )) as unknown as { id: string }[];
  if (!programa) throw new Error(`No existe el programa ${codigo}`);
  // El servicio de producción con la base y el programa fijados a mano: sin
  // petición HTTP no hay contexto de programa del que sacarlo.
  const svc = Object.assign(
    Object.create(AnalisisDatosService.prototype) as object,
    {
      db,
      programaId: () => Promise.resolve(programa.id),
    },
  ) as unknown as AnalisisDatosService;
  const serie = await svc.serie({ equipo, gas, desde: dia, hasta: dia });
  writeFileSync(salida, JSON.stringify(serie));
  console.log(
    `${serie.horas.filter((h) => h.lecturas > 0).length} horas con lecturas → ${salida}`,
  );
  await cx.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
