/**
 * Catálogo oficial agentes_monitoreo (17 agentes, Req. #17).
 * Uso: npm run db:seed:agentes
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const CATALOGO_17 = [
  'Dosimetría', 'Partículas Respirables', 'Partículas Inhalables', 'Sílice',
  'Humos Metálicos', 'Gases y Vapores', 'COVs', 'Ergonomía',
  'Vibración Mano-Brazo', 'Vibración Cuerpo Completo', 'Polvo Inhalable Total',
  'Gases VOC Blackline', 'Iluminación', 'Condiciones Termo-higrométricas',
  'Ruido Ambiental', 'Sonometría', 'Agentes Biológicos',
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const file = path.join(__dirname, '..', 'drizzle', 'seed_agentes_monitoreo_catalogo.sql');
  const sql = postgres(url, { max: 1 });
  const raw = fs.readFileSync(file, 'utf8');
  const statements = raw
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    console.log('▶ Catálogo agentes_monitoreo en', url.replace(/:[^:@]+@/, ':****@'));

    for (const stmt of statements) {
      await sql.unsafe(stmt);
    }

    const activos = await sql<{ nombre: string; tipo_referencia: string }[]>`
      SELECT nombre, tipo_referencia::text
      FROM agentes_monitoreo
      WHERE activo = TRUE
      ORDER BY nombre
    `;

    console.log(`✓ ${activos.length} agentes activos en catálogo SIGMA (Req. #17).`);
    for (const a of activos) {
      console.log(`  · ${a.nombre} [${a.tipo_referencia}]`);
    }

    const faltantes = CATALOGO_17.filter((n) => !activos.some((a) => a.nombre === n));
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
