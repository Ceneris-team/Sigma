/**
 * Unifica dos filas de `personal` que son la misma persona, SIN perder fichas.
 *
 * Todo lo que apunta a la fila duplicada (fichas, asignaciones a proyectos,
 * jornadas, ausencias, EMOs, habilitaciones, cuenta de usuario…) pasa a apuntar
 * a la fila canónica; la duplicada se queda en la BD marcada como inactiva, sin
 * nada colgando. Ninguna ficha se borra: cambian de dueño, no desaparecen. El
 * propio script cuenta las fichas de la persona antes y después y revierte todo
 * si el número no coincide.
 *
 * Es un DRY-RUN por defecto: imprime lo que haría y hace ROLLBACK. Solo con
 * `--aplicar` confirma la transacción.
 *
 * Uso:
 *   npm run db:personal:duplicados                       (primero, para elegir los ids)
 *   npm run db:personal:unificar -- --canonico <uuid> --duplicado <uuid>
 *   npm run db:personal:unificar -- --canonico <uuid> --duplicado <uuid> --aplicar
 *
 * Opciones:
 *   --usuario-sobreviviente <uuid>  cuando las dos filas tienen cuenta de usuario:
 *                                   con cuál se sigue entrando al sistema. La otra
 *                                   queda desactivada y sus fichas pasan a esta.
 *   --forzar                        unifica aunque los nombres no se parezcan.
 */
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

import {
  claveDePersona,
  contarFichasDeLaPersona,
  descubrirReferenciasAPersonal,
  leerArg,
  type Referencia,
} from './personal-duplicado.util';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

/** Se lanza al final del dry-run para que la transacción se revierta. */
class AbortoDryRun extends Error {}

interface PersonaFila {
  id: string;
  nombres: string;
  apellidos: string;
  dni: string | null;
  activo: boolean;
  usuarioId: string | null;
  usuarioEmail: string | null;
}

/**
 * Al fusionar dos cuentas de usuario solo se mueve la autoría de lo que produce
 * el monitorista en campo. La bitácora de accesos (`sesiones`, `push_tokens`,
 * `auditoria_acciones`) se queda con la cuenta que se retira: es historia real
 * de esa cuenta y reescribirla no aportaría nada.
 */
const AUTORIA_DE_FICHAS: Referencia[] = [
  { tabla: 'fichas_monitoreo', columna: 'creado_por' },
  { tabla: 'fichas_monitoreo', columna: 'aprobada_informe_por' },
  { tabla: 'ficha_fotos', columna: 'subido_por' },
  { tabla: 'ficha_archivos_equipo', columna: 'subido_por' },
  { tabla: 'historial_ficha', columna: 'usuario_id' },
  { tabla: 'cadenas_custodia', columna: 'generado_por' },
  { tabla: 'cadenas_custodia', columna: 'firmado_por' },
  { tabla: 'jornadas_campo', columna: 'registrado_por' },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const canonicoId = leerArg('canonico');
  const duplicadoId = leerArg('duplicado');
  const usuarioSobreviviente = leerArg('usuario-sobreviviente');
  const aplicar = process.argv.includes('--aplicar');
  const forzar = process.argv.includes('--forzar');

  if (!canonicoId || !duplicadoId) {
    console.error(
      'Faltan ids. Uso: npm run db:personal:unificar -- --canonico <uuid> --duplicado <uuid> [--aplicar]',
    );
    process.exit(1);
  }
  if (canonicoId === duplicadoId) {
    console.error('--canonico y --duplicado son la misma fila.');
    process.exit(1);
  }

  const sql = postgres(url, { max: 1 });
  try {
    await sql.begin(async (tx) => {
      const filas = await tx<PersonaFila[]>`
        SELECT p.id, p.nombres, p.apellidos, p.dni, p.activo,
               u.id AS "usuarioId", u.email AS "usuarioEmail"
          FROM personal p
          LEFT JOIN usuarios u ON u.personal_id = p.id
         WHERE p.id IN (${canonicoId}, ${duplicadoId})
      `;
      const canonico = filas.find((f) => f.id === canonicoId);
      const duplicado = filas.find((f) => f.id === duplicadoId);
      if (!canonico)
        throw new Error(`No existe la persona canónica ${canonicoId}`);
      if (!duplicado)
        throw new Error(`No existe la persona duplicada ${duplicadoId}`);

      console.log(
        'Canónica :',
        `${canonico.apellidos}, ${canonico.nombres}`,
        `(dni ${canonico.dni ?? '-'}, ${canonico.usuarioEmail ?? 'sin cuenta'})`,
      );
      console.log(
        'Duplicada:',
        `${duplicado.apellidos}, ${duplicado.nombres}`,
        `(dni ${duplicado.dni ?? '-'}, ${duplicado.usuarioEmail ?? 'sin cuenta'})`,
      );

      const claveA = claveDePersona(canonico.apellidos, canonico.nombres);
      const claveB = claveDePersona(duplicado.apellidos, duplicado.nombres);
      if (claveA !== claveB && !forzar) {
        throw new Error(
          `Los nombres no coinciden ("${claveA}" vs "${claveB}"). Si de verdad son la misma persona, repite con --forzar.`,
        );
      }

      const usuarioIds = [canonico.usuarioId, duplicado.usuarioId].filter(
        (id): id is string => !!id,
      );
      const fichasAntes = await contarFichasDeLaPersona(
        tx,
        [canonicoId, duplicadoId],
        usuarioIds,
      );
      console.log(`\nFichas de esta persona antes de unificar: ${fichasAntes}`);

      // 1. Jornadas del mismo día en ambas filas: `jornadas_campo(personal_id,
      //    fecha)` es UNIQUE, así que moverlas chocaría. No se descarta ninguna
      //    por cuenta propia: se corta y se avisa.
      const choques = await tx<{ fecha: string }[]>`
        SELECT j2.fecha
          FROM jornadas_campo j1
          JOIN jornadas_campo j2 ON j2.fecha = j1.fecha
         WHERE j1.personal_id = ${canonicoId}
           AND j2.personal_id = ${duplicadoId}
         ORDER BY j2.fecha
      `;
      if (choques.length > 0) {
        throw new Error(
          `Las dos filas tienen jornada de campo el mismo día (${choques
            .map((c) => c.fecha)
            .join(
              ', ',
            )}). Hay que decidir a mano cuál se conserva antes de unificar.`,
        );
      }

      // 2. Cuentas de usuario. `usuarios.personal_id` es UNIQUE: si las dos
      //    filas tienen cuenta, hay que decir cuál sobrevive.
      let usuarioFinal: string | null =
        canonico.usuarioId ?? duplicado.usuarioId;
      if (canonico.usuarioId && duplicado.usuarioId) {
        if (
          !usuarioSobreviviente ||
          !usuarioIds.includes(usuarioSobreviviente)
        ) {
          throw new Error(
            `Las dos filas tienen cuenta (${canonico.usuarioEmail} = ${canonico.usuarioId}, ` +
              `${duplicado.usuarioEmail} = ${duplicado.usuarioId}). ` +
              'Repite indicando --usuario-sobreviviente <uuid> con la cuenta que se conserva.',
          );
        }
        const retirada = usuarioIds.find((id) => id !== usuarioSobreviviente)!;
        usuarioFinal = usuarioSobreviviente;

        for (const ref of AUTORIA_DE_FICHAS) {
          const movidas = await tx.unsafe(
            `UPDATE "${ref.tabla}" SET "${ref.columna}" = $1 WHERE "${ref.columna}" = $2`,
            [usuarioSobreviviente, retirada],
          );
          if (movidas.count > 0) {
            console.log(
              `  autoría movida: ${ref.tabla}.${ref.columna} → ${movidas.count} filas`,
            );
          }
        }

        await tx`UPDATE usuarios SET personal_id = NULL, activo = false WHERE id = ${retirada}`;
        console.log(`  cuenta retirada (desactivada, sin borrar): ${retirada}`);
      }

      // 3. Todo lo que apunta a `personal(id)` pasa a la fila canónica.
      const referencias = await descubrirReferenciasAPersonal(tx);
      for (const ref of referencias) {
        const movidas = await tx.unsafe(
          `UPDATE "${ref.tabla}" SET "${ref.columna}" = $1 WHERE "${ref.columna}" = $2`,
          [canonicoId, duplicadoId],
        );
        if (movidas.count > 0) {
          console.log(`  ${ref.tabla}.${ref.columna} → ${movidas.count} filas`);
        }
      }

      // 4. El id del monitorista también viaja dentro del JSON de la ficha.
      for (const columna of [
        'datos_agente',
        'datos_agente_campo',
        'datos_agente_oficina',
      ]) {
        const parcheadas = await tx.unsafe(
          `UPDATE fichas_monitoreo
              SET ${columna} = jsonb_set(${columna}, '{monitoristaPersonalId}', to_jsonb($1::text))
            WHERE ${columna}->>'monitoristaPersonalId' = $2`,
          [canonicoId, duplicadoId],
        );
        if (parcheadas.count > 0) {
          console.log(
            `  fichas_monitoreo.${columna} (monitoristaPersonalId) → ${parcheadas.count} filas`,
          );
        }
      }

      // 5. Si las dos filas estaban asignadas al mismo proyecto, ahora hay dos
      //    asignaciones activas idénticas: se conserva la más antigua.
      const sobrantes = await tx`
        DELETE FROM proyecto_personal pp
         WHERE pp.personal_id = ${canonicoId}
           AND pp.fecha_desasignacion IS NULL
           AND EXISTS (
             SELECT 1 FROM proyecto_personal otra
              WHERE otra.personal_id = ${canonicoId}
                AND otra.proyecto_id = pp.proyecto_id
                AND otra.fecha_desasignacion IS NULL
                AND (otra.fecha_asignacion, otra.id) < (pp.fecha_asignacion, pp.id)
           )
      `;
      if (sobrantes.count > 0) {
        console.log(
          `  asignaciones repetidas al mismo proyecto eliminadas: ${sobrantes.count}`,
        );
      }

      // 6. La fila duplicada se queda como registro histórico, ya sin nada
      //    colgando: inactiva no aparece en los listados de personal.
      await tx`UPDATE personal SET activo = false, updated_at = now() WHERE id = ${duplicadoId}`;

      const fichasDespues = await contarFichasDeLaPersona(
        tx,
        [canonicoId],
        usuarioFinal ? [usuarioFinal] : [],
      );
      console.log(
        `Fichas de esta persona después de unificar: ${fichasDespues}`,
      );
      if (fichasDespues !== fichasAntes) {
        throw new Error(
          `La cuenta de fichas no cuadra (${fichasAntes} → ${fichasDespues}). No se aplica nada.`,
        );
      }

      if (!aplicar) throw new AbortoDryRun();
      console.log('\n✔ Unificación aplicada.');
    });
  } catch (e) {
    if (e instanceof AbortoDryRun) {
      console.log(
        '\nDRY-RUN: no se cambió nada. Repite el comando con --aplicar para confirmarlo.',
      );
    } else {
      console.error(
        '\n✖ No se unificó nada:',
        e instanceof Error ? e.message : e,
      );
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error('Falló la unificación:', e instanceof Error ? e.message : e);
  process.exit(1);
});
