/**
 * Deja lista una base vacía para las pruebas del CI.
 *
 *   npx drizzle-kit push --force
 *   npx ts-node scripts/ci-preparar-base.ts
 *
 * `drizzle-kit push` crea las tablas desde el esquema de TypeScript, pero no
 * lo que solo vive en SQL: triggers y semillas. La cadena de `db:migrate` no
 * sirve para esto, porque supone una base que fue creciendo migración a
 * migración y choca con las tablas que `push` ya creó. Aquí se aplica solo lo
 * que las pruebas necesitan, todo idempotente:
 *
 *   - zona horaria de Lima, la de las jornadas importadas;
 *   - roles y permisos base (CP-048 y CP-049 crean usuarios con un rol);
 *   - los triggers de las migraciones de TRIGGERS.
 */
import * as fs from 'fs';
import * as path from 'path';
import postgres from 'postgres';
import { sembrarRbacBase } from './rbac-sembrar';

const TRIGGERS = [
  '0121b_plantillas_entregables.sql',
  '0131_versiones_agente_ficha.sql',
  '0132_editor_agentes.sql', // después de 0131: amplía definicion_agente_actual
  '0110_auditoria_acciones_inmutable.sql',
  '0115_gas_jornada_cierre.sql',
  '0117_organizaciones_tenant.sql',
  '0116b_gas_archivos_originales.sql',
  '0117b_retencion_legal.sql',
  '0126_tenant_archivos_retencion.sql', // HT-14: trigger que deriva el tenant de originales y retención
  '0137_originales_fk_tenant.sql', // PostgreSQL permite limitar SET NULL a importacion_id
  '0138_conflictos_sync_fichas.sql',
  '0139_integridad_cadenas_custodia.sql',
  '0140_plantillas_extraccion_pdf.sql',
  '0141_exportaciones_excel_fk_agente_tenant.sql', // SET NULL limitado a agente_id
  '0142_notificaciones_organizacion.sql',
  '0146_lmp_excedencias.sql', // HU-42: funciones y normativa inmutable en bases creadas desde schema
  '0149_ss31_cuotas_seguridad_archivos.sql', // SS-31: protección RLS de metadatos de subidas
  '0150_ss57_motor_calculos.sql', // HT-33: fórmulas declarativas versionadas
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida');
    process.exit(1);
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [{ db }] = await sql<{ db: string }[]>`SELECT current_database() AS db`;
    await sql.unsafe(`ALTER DATABASE "${db}" SET timezone TO 'America/Lima'`);

    const r = await sembrarRbacBase(sql);
    console.log(`RBAC base: ${r.roles} roles, ${r.permisos} permisos, ${r.asignaciones} asignaciones.`);

    for (const archivo of TRIGGERS) {
      await sql.unsafe(fs.readFileSync(path.join(__dirname, '..', 'drizzle', archivo), 'utf8'));
      console.log(`Aplicada: ${archivo}`);
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
