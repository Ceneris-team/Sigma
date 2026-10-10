/**
 * Catálogo oficial de agentes de higiene de SAN MARTÍN.
 * Uso: npm run db:seed:agentes
 *
 * ## Es ADITIVO (cambio de la Fase 1)
 *
 * Antes, el seed desactivaba todo agente que no estuviera en
 * `CATALOGO_AGENTES_HIGIENE`: un agente creado desde la UI se apagaba solo en
 * la siguiente corrida. Ya no. El seed crea lo que falta y actualiza lo que
 * está, y no apaga nada. Si hay que retirar un agente, se retira a mano.
 *
 * ## Está acotado a un programa
 *
 * Desde 0087/0088 cada agente pertenece a un programa y la clave única es
 * `(programa_id, clave)`, no el nombre: "Dosimetría" existe en San Martín y en
 * Cerro Verde como dos filas distintas. Este script solo toca las de San
 * Martín. Los agentes de Cerro Verde se mantienen desde su propia pantalla.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
import postgres from 'postgres';
import { CATALOGO_AGENTES_HIGIENE } from '../src/modules/agentes/agentes-catalogo.constants';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

/** Programa cuyo catálogo mantiene este script. */
const PROGRAMA = 'SM';

/**
 * Nombres antiguos que hay que unificar con su fila canónica, por si queda
 * alguna base sin migrar. Solo se buscan dentro del programa de San Martín.
 */
const FUSIONES_NOMBRE: Array<[string, string]> = [
  ['Gases y Vapores', 'Gases'],
  ['COVs', 'COV'],
  ['Agentes Biológicos', 'Biológicos'],
  ['Vibración Mano-Brazo', 'Vibración Mano Brazo'],
];

type Sql = ReturnType<typeof postgres>;

async function fusionarAgente(
  sql: Sql,
  programaId: string,
  legadoNombre: string,
  canonicoNombre: string,
) {
  const [legado] = await sql<{ id: string }[]>`
    SELECT id FROM agentes_monitoreo
     WHERE nombre = ${legadoNombre} AND programa_id = ${programaId}
     LIMIT 1
  `;
  if (!legado) return;

  const [canonico] = await sql<{ id: string }[]>`
    SELECT id FROM agentes_monitoreo
     WHERE nombre = ${canonicoNombre} AND programa_id = ${programaId}
     LIMIT 1
  `;

  if (!canonico) {
    await sql`
      UPDATE agentes_monitoreo SET nombre = ${canonicoNombre} WHERE id = ${legado.id}
    `;
    console.log(`  ↪ Renombrado: ${legadoNombre} → ${canonicoNombre}`);
    return;
  }

  if (legado.id === canonico.id) return;

  const legadoId = legado.id;
  const canonicoId = canonico.id;

  // Las CINCO tablas que cuelgan de `agente_id`. Son exactamente las que
  // declaran la FK; se comprobó contra `pg_constraint`. En las que tienen
  // clave compuesta hay que borrar antes el choque, porque el UPDATE la violaría.
  await sql`UPDATE fichas_monitoreo SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}`;
  await sql`UPDATE cadenas_custodia SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}`;
  await sql`UPDATE evaluaciones_programadas SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}`;

  await sql`
    DELETE FROM proyecto_metas_monitoreo pm
    WHERE pm.agente_id = ${legadoId}
      AND EXISTS (
        SELECT 1 FROM proyecto_metas_monitoreo x
        WHERE x.proyecto_id = pm.proyecto_id AND x.agente_id = ${canonicoId}
      )
  `;
  await sql`
    UPDATE proyecto_metas_monitoreo SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}
  `;

  await sql`
    DELETE FROM contadores_codigo_ficha cf
    WHERE cf.agente_id = ${legadoId}
      AND EXISTS (
        SELECT 1 FROM contadores_codigo_ficha x
        WHERE x.proyecto_id = cf.proyecto_id AND x.agente_id = ${canonicoId}
      )
  `;
  await sql`
    UPDATE contadores_codigo_ficha SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}
  `;

  await sql`UPDATE agentes_monitoreo SET activo = FALSE WHERE id = ${legadoId}`;
  console.log(`  ↪ Fusionado: ${legadoNombre} → ${canonicoNombre}`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const sql = postgres(url, { max: 1 });

  try {
    console.log('▶ Catálogo agentes_monitoreo en', url.replace(/:[^:@]+@/, ':****@'));

    const [programa] = await sql<{ id: string }[]>`
      SELECT id FROM programas WHERE codigo = ${PROGRAMA} AND es_demo = FALSE LIMIT 1
    `;
    if (!programa) {
      console.error(
        `No existe el programa ${PROGRAMA}. Aplica antes las migraciones (npm run db:migrate).`,
      );
      process.exit(1);
    }
    console.log(`  Programa: ${PROGRAMA}`);

    console.log('Fusionando legados…');
    for (const [legado, canonico] of FUSIONES_NOMBRE) {
      await fusionarAgente(sql, programa.id, legado, canonico);
    }

    console.log('Actualizando catálogo…');
    let creados = 0;
    for (const agente of CATALOGO_AGENTES_HIGIENE) {
      const filas = await sql<{ nuevo: boolean }[]>`
        INSERT INTO agentes_monitoreo
          (nombre, clave, descripcion, meta_puntos_por_dia, tipo_referencia, activo, catalogo_san_martin, programa_id)
        VALUES (
          ${agente.nombre},
          ${agente.clave},
          ${agente.descripcion ?? null},
          ${agente.metaPuntosPorDia},
          ${agente.tipoReferencia},
          TRUE,
          TRUE,
          ${programa.id}
        )
        ON CONFLICT (programa_id, clave) DO UPDATE SET
          nombre = EXCLUDED.nombre,
          descripcion = EXCLUDED.descripcion,
          meta_puntos_por_dia = EXCLUDED.meta_puntos_por_dia,
          tipo_referencia = EXCLUDED.tipo_referencia,
          activo = TRUE
        RETURNING (xmax = 0) AS nuevo
      `;
      if (filas[0]?.nuevo) creados++;
    }
    console.log(`  ${creados} agentes creados, ${CATALOGO_AGENTES_HIGIENE.length - creados} actualizados.`);

    // Aquí ESTABA la baja masiva de todo lo que no figuraba en el catálogo.
    // Se quitó en la Fase 1: el seed no apaga agentes. Un agente creado desde
    // la UI sobrevive a la siguiente corrida, que era justo lo que no pasaba.

    const activos = await sql<{ nombre: string; clave: string; tipo_referencia: string }[]>`
      SELECT nombre, clave, tipo_referencia::text
      FROM agentes_monitoreo
      WHERE activo = TRUE AND programa_id = ${programa.id}
      ORDER BY nombre
    `;

    console.log(`✓ ${activos.length} agentes activos en ${PROGRAMA}.`);
    for (const a of activos) {
      console.log(`  · ${a.nombre} [${a.clave}] (${a.tipo_referencia})`);
    }

    const claves = new Set(activos.map((a) => a.clave));
    const faltantes = CATALOGO_AGENTES_HIGIENE.filter((a) => !claves.has(a.clave));
    if (faltantes.length) {
      console.warn('⚠ Del catálogo, inactivos o ausentes:', faltantes.map((a) => a.clave).join(', '));
    }

    const extra = activos.filter((a) => !CATALOGO_AGENTES_HIGIENE.some((c) => c.clave === a.clave));
    if (extra.length) {
      console.log(
        `  (${extra.length} agentes activos fuera del catálogo, creados a mano y CONSERVADOS: ` +
          `${extra.map((a) => a.clave).join(', ')})`,
      );
    }
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
