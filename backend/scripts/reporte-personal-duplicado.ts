/**
 * Informe SOLO LECTURA de personas repetidas en `personal`.
 *
 * Una misma persona puede estar dos veces: se la volvió a dar de alta con otro
 * DNI (la columna es UNIQUE, así que el duplicado siempre trae un DNI distinto)
 * o con los nombres y apellidos invertidos. Cuando las dos filas quedan
 * asignadas al mismo proyecto, el desglose por monitorista la muestra dos veces
 * y le reparte las fichas.
 *
 * Este script NO escribe nada: agrupa por el conjunto de palabras del nombre
 * completo, muestra qué cuelga de cada fila (cuenta de usuario, fichas,
 * asignaciones) y termina imprimiendo el comando de unificación sugerido para
 * cada grupo. La unificación se hace después, a mano y grupo por grupo, con
 * `npm run db:personal:unificar`.
 *
 * Uso:
 *   npm run db:personal:duplicados
 *   npm run db:personal:duplicados -- --todos   (incluye grupos sin datos colgando)
 */
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

import {
  claveDePersona,
  contarReferencias,
  descubrirReferenciasAPersonal,
  type ConteoReferencias,
  type FilaPersonal,
} from './personal-duplicado.util';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const incluirVacios = process.argv.includes('--todos');
  const sql = postgres(url, { max: 1 });

  try {
    await sql.begin(async (tx) => {
      const filas = await tx<FilaPersonal[]>`
      SELECT p.id,
             p.nombres,
             p.apellidos,
             p.dni,
             p.activo,
             p.created_at            AS "createdAt",
             u.id                    AS "usuarioId",
             u.email                 AS "usuarioEmail",
             u.activo                AS "usuarioActivo"
        FROM personal p
        LEFT JOIN usuarios u ON u.personal_id = p.id
       ORDER BY p.apellidos, p.nombres
    `;

      const grupos = new Map<string, FilaPersonal[]>();
      for (const fila of filas) {
        const clave =
          claveDePersona(fila.apellidos, fila.nombres) ?? `id:${fila.id}`;
        grupos.set(clave, [...(grupos.get(clave) ?? []), fila]);
      }

      const repetidos = [...grupos.entries()].filter(([, f]) => f.length > 1);
      if (repetidos.length === 0) {
        console.log('Sin personas repetidas en `personal`.');
        return;
      }

      const referencias = await descubrirReferenciasAPersonal(tx);
      console.log(
        `Personas con más de una fila en \`personal\`: ${repetidos.length}\n` +
          `(se comparan las palabras del nombre completo, así que "Curipuri / Israel" e "Israel / Curipuri," caen en el mismo grupo)\n`,
      );

      let mostrados = 0;
      for (const [, filasGrupo] of repetidos) {
        const detalle: Array<{
          fila: FilaPersonal;
          conteos: ConteoReferencias;
        }> = [];
        for (const fila of filasGrupo) {
          const conteos = await contarReferencias(tx, fila.id, referencias);
          detalle.push({ fila, conteos });
        }

        const totalReferencias = detalle.reduce(
          (acc, d) => acc + d.conteos.total,
          0,
        );
        const totalFichas = detalle.reduce(
          (acc, d) => acc + d.conteos.fichas,
          0,
        );
        if (!incluirVacios && totalReferencias === 0) continue;
        mostrados += 1;

        const nombre = `${filasGrupo[0].apellidos}, ${filasGrupo[0].nombres}`;
        console.log(
          `\n■ ${nombre}  —  ${filasGrupo.length} filas, ${totalFichas} fichas en juego`,
        );
        console.table(
          detalle.map((d) => ({
            personal_id: d.fila.id,
            'apellidos / nombres': `${d.fila.apellidos} / ${d.fila.nombres}`,
            dni: d.fila.dni,
            activo: d.fila.activo,
            usuario: d.fila.usuarioEmail ?? '(sin cuenta)',
            fichas: d.conteos.fichas,
            'asign. activas': d.conteos.asignacionesActivas,
            'refs totales': d.conteos.total,
          })),
        );

        // Canónica sugerida: la que tiene cuenta de usuario; si empatan (o si
        // ninguna la tiene), la que más filas arrastra y, en último término, la
        // más antigua. Es solo una sugerencia: el comando se revisa antes de
        // correrlo.
        const orden = [...detalle].sort((a, b) => {
          const cuenta =
            Number(!!b.fila.usuarioId) - Number(!!a.fila.usuarioId);
          if (cuenta !== 0) return cuenta;
          if (b.conteos.total !== a.conteos.total)
            return b.conteos.total - a.conteos.total;
          return String(a.fila.createdAt).localeCompare(
            String(b.fila.createdAt),
          );
        });
        const canonico = orden[0];
        const conCuenta = detalle.filter((d) => d.fila.usuarioId).length;

        for (const duplicado of orden.slice(1)) {
          console.log(
            `  npm run db:personal:unificar -- --canonico ${canonico.fila.id} --duplicado ${duplicado.fila.id}`,
          );
        }
        if (conCuenta > 1) {
          console.log(
            '  ⚠ las dos filas tienen cuenta de usuario: el script pedirá --usuario-sobreviviente para saber con cuál se sigue entrando.',
          );
        }
      }

      if (mostrados === 0) {
        console.log(
          'Todos los grupos repetidos están vacíos (sin fichas ni asignaciones). Usa --todos para verlos.',
        );
      }
    });
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error('Falló el informe:', e instanceof Error ? e.message : e);
  process.exit(1);
});
