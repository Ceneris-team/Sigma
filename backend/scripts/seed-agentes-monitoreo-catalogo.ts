/**
 * Catálogo oficial agentes_monitoreo.
 * Uso: npm run db:seed:agentes
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
import postgres from 'postgres';
import {
  CATALOGO_AGENTES_HIGIENE,
  NOMBRES_CATALOGO_AGENTES,
} from '../src/modules/agentes/agentes-catalogo.constants';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

/** Legado → nombre canónico del catálogo nuevo */
const FUSIONES_NOMBRE: Array<[string, string]> = [
  ['Gases y Vapores', 'Gases'],
  ['COVs', 'COV'],
  ['Agentes Biológicos', 'Biológicos'],
  ['Vibración Mano-Brazo', 'Vibración Mano Brazo'],
];

type Sql = ReturnType<typeof postgres>;

async function fusionarAgente(sql: Sql, legadoNombre: string, canonicoNombre: string) {
  const [legado] = await sql<{ id: string }[]>`
    SELECT id FROM agentes_monitoreo WHERE nombre = ${legadoNombre} LIMIT 1
  `;
  if (!legado) return;

  const [canonico] = await sql<{ id: string }[]>`
    SELECT id FROM agentes_monitoreo WHERE nombre = ${canonicoNombre} LIMIT 1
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

  await sql`UPDATE fichas_monitoreo SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}`;
  await sql`UPDATE cadenas_custodia SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}`;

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
    DELETE FROM proyecto_alcance_agentes pa
    WHERE pa.agente_id = ${legadoId}
      AND EXISTS (
        SELECT 1 FROM proyecto_alcance_agentes x
        WHERE x.proyecto_id = pa.proyecto_id AND x.agente_id = ${canonicoId}
      )
  `;
  await sql`
    UPDATE proyecto_alcance_agentes SET agente_id = ${canonicoId} WHERE agente_id = ${legadoId}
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

    console.log('Fusionando legados…');
    for (const [legado, canonico] of FUSIONES_NOMBRE) {
      await fusionarAgente(sql, legado, canonico);
    }

    console.log('Actualizando catálogo…');
    for (const agente of CATALOGO_AGENTES_HIGIENE) {
      await sql`
        INSERT INTO agentes_monitoreo (nombre, descripcion, meta_puntos_por_dia, tipo_referencia, activo, catalogo_san_martin)
        VALUES (
          ${agente.nombre},
          ${agente.descripcion ?? null},
          ${agente.metaPuntosPorDia},
          ${agente.tipoReferencia},
          TRUE,
          TRUE
        )
        ON CONFLICT (nombre) DO UPDATE SET
          descripcion = EXCLUDED.descripcion,
          meta_puntos_por_dia = EXCLUDED.meta_puntos_por_dia,
          tipo_referencia = EXCLUDED.tipo_referencia,
          activo = TRUE,
          catalogo_san_martin = TRUE
      `;
    }

    // La baja solo alcanza al catálogo de San Martín: los agentes propios de
    // Cerro Verde comparten esta tabla y no están en `NOMBRES_CATALOGO_AGENTES`,
    // así que sin el `catalogo_san_martin` este UPDATE los desactivaría a todos.
    await sql`
      UPDATE agentes_monitoreo
      SET activo = FALSE
      WHERE catalogo_san_martin = TRUE
        AND nombre NOT IN ${sql(NOMBRES_CATALOGO_AGENTES)}
    `;

    const activos = await sql<{ nombre: string; tipo_referencia: string }[]>`
      SELECT nombre, tipo_referencia::text
      FROM agentes_monitoreo
      WHERE activo = TRUE AND catalogo_san_martin = TRUE
      ORDER BY nombre
    `;

    console.log(`✓ ${activos.length} agentes activos en catálogo SIGMA.`);
    for (const a of activos) {
      console.log(`  · ${a.nombre} [${a.tipo_referencia}]`);
    }

    const faltantes = NOMBRES_CATALOGO_AGENTES.filter((n) => !activos.some((a) => a.nombre === n));
    if (faltantes.length) {
      console.warn('⚠ Faltan en catálogo activo:', faltantes.join(', '));
    }

    const legados = await sql<{ c: number }[]>`
      SELECT COUNT(*)::int AS c FROM agentes_monitoreo WHERE activo = FALSE
    `;
    console.log(`  (${legados[0]?.c ?? 0} agentes legados desactivados, sin borrar)`);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
