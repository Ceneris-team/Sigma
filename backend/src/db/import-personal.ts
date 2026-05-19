/**
 * import-personal.ts — Importa trabajadores reales desde Ceneris DB a sigma_db
 * Ejecutar: npx ts-node src/db/import-personal.ts
 *
 * ⚠️  BORRA todos los registros actuales de la tabla personal (y en cascada:
 *     emos, ausencias, habilitaciones, jornadas, historial_disponibilidad)
 */
import 'dotenv/config';
import { Pool } from 'pg';
import { db } from './client';
import { personal } from './schema/auth';

interface TrabajadorCeneris {
  id: string;
  dni: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  cargo: string | null;
  activo: boolean;
}

async function importarPersonal() {
  console.log('🚀 Iniciando importación de personal desde Ceneris...\n');

  // ── 1. Conectar a Ceneris DB ──────────────────────────────────────────────
  const rawUrl = process.env.CENERIS_DB_URL;
  if (!rawUrl) throw new Error('CENERIS_DB_URL no definida en .env');

  const parsed = new URL(rawUrl);
  const cenerisPool = new Pool({
    host: parsed.hostname,
    port: parseInt(parsed.port || '5432', 10),
    database: parsed.pathname.slice(1),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    max: 3,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  try {
    // ── 2. Verificar conexión a Ceneris ────────────────────────────────────
    await cenerisPool.query('SELECT 1');
    console.log('✅ Conexión a Ceneris DB exitosa');

    // ── 3. Obtener todos los trabajadores activos de Ceneris ───────────────
    const { rows: trabajadores } = await cenerisPool.query<TrabajadorCeneris>(`
      SELECT
        id::text,
        dni,
        nombres,
        apellido_paterno,
        apellido_materno,
        cargo,
        activo
      FROM recursoshumanos_trabajador
      ORDER BY apellido_paterno, apellido_materno, nombres
    `);

    console.log(`📋 ${trabajadores.length} trabajadores activos encontrados en Ceneris\n`);

    if (trabajadores.length === 0) {
      console.log('⚠️  No se encontraron trabajadores. Abortando.');
      return;
    }

    // ── 4. Borrar personal existente (CASCADE limpia tablas relacionadas) ──
    console.log('🧹 Borrando personal de prueba en sigma_db...');
    const deleted = await db.delete(personal).returning({ dni: personal.dni });
    console.log(`   ${deleted.length} registros eliminados (+ cascada en emos, ausencias, etc.)\n`);

    // ── 5. Insertar trabajadores reales ────────────────────────────────────
    console.log('📥 Insertando trabajadores reales...');

    const rows = trabajadores.map((t) => ({
      dni: t.dni,
      nombres: t.nombres.trim(),
      apellidos: `${t.apellido_paterno} ${t.apellido_materno}`.trim(),
      // cargo tiene varchar(100) en sigma, varchar(150) en Ceneris
      cargo: t.cargo ? t.cargo.trim().slice(0, 100) : null,
      activo: t.activo,
      // sedeId queda null — asignar manualmente desde el panel si se necesita
    }));

    // Insertar en lotes de 50 para no saturar la conexión
    const LOTE = 50;
    let insertados = 0;
    for (let i = 0; i < rows.length; i += LOTE) {
      const lote = rows.slice(i, i + LOTE);
      await db.insert(personal).values(lote);
      insertados += lote.length;
      console.log(`   ${insertados}/${rows.length} insertados...`);
    }

    console.log(`\n✅ Importación completada: ${insertados} trabajadores cargados en sigma_db`);
    console.log('ℹ️  El campo sedeId quedó en null — asígnalo desde el panel de administración.\n');

  } finally {
    await cenerisPool.end();
  }

  process.exit(0);
}

importarPersonal().catch((err) => {
  console.error('❌ Error en importación:', err);
  process.exit(1);
});
