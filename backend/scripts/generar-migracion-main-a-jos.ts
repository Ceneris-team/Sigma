import { db } from '../src/db';
import { sql } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';

/**
 * Script: generar-migracion-main-a-jos.ts
 *
 * Genera un SQL para migrar la BD de main hacia el schema de jos/local.
 * Basado en la comparación de schemas (schema-local.json vs schema-main.json).
 */

const OUT_FILE = path.resolve(__dirname, 'migrar-main-a-jos.sql');

const sqlString = (value: string | null | undefined): string => {
  if (value === null || value === undefined) return 'NULL';
  return `'${value.replace(/'/g, "''")}'`;
};

async function main() {
  const local = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'schema-local.json'), 'utf8'));
  const main = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'schema-main.json'), 'utf8'));

  const lines: string[] = [];
  lines.push('-- Migración para alinear schema de main con jos/local');
  lines.push('-- Fecha generación: ' + new Date().toISOString());
  lines.push('BEGIN;');
  lines.push('');

  // 1. Crear tablas faltantes en main
  const missingTables = Object.keys(local.tables).filter((t) => !main.tables[t]);
  if (missingTables.length > 0) {
    lines.push('-- 1. Crear tablas faltantes');
    for (const tableName of missingTables) {
      const columns = local.tables[tableName];
      const colDefs = columns
        .map((c: any) => {
          let def = `${c.column_name} ${c.data_type}`;
          if (c.character_maximum_length) def += `(${c.character_maximum_length})`;
          if (c.column_default) def += ` DEFAULT ${c.column_default}`;
          if (c.is_nullable === 'NO') def += ' NOT NULL';
          return def;
        })
        .join(',\n  ');
      lines.push(`CREATE TABLE IF NOT EXISTS ${tableName} (\n  ${colDefs}\n);`);
    }
    lines.push('');
  }

  // 2. Agregar columnas faltantes en tablas existentes
  lines.push('-- 2. Agregar columnas faltantes');
  for (const tableName of Object.keys(local.tables)) {
    if (!main.tables[tableName]) continue;
    const localColumns = local.tables[tableName];
    const mainColumns = main.tables[tableName];
    const mainColumnNames = mainColumns.map((c: any) => c.column_name);

    for (const c of localColumns) {
      if (mainColumnNames.includes(c.column_name)) continue;
      let colDef = `${c.data_type}`;
      if (c.character_maximum_length) colDef += `(${c.character_maximum_length})`;
      if (c.column_default) colDef += ` DEFAULT ${c.column_default}`;
      else if (c.is_nullable === 'NO') {
        // Si es NOT NULL sin default, ponemos default vacío según tipo
        if (c.data_type === 'character varying') colDef += ` DEFAULT ''`;
        else if (c.data_type === 'date') colDef += ` DEFAULT NULL`;
        else if (c.data_type === 'numeric') colDef += ` DEFAULT 0`;
        else if (c.data_type === 'integer' || c.data_type === 'smallint') colDef += ` DEFAULT 0`;
        else if (c.data_type === 'boolean') colDef += ` DEFAULT false`;
      }
      lines.push(`ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS ${c.column_name} ${colDef}${c.is_nullable === 'NO' ? ' NOT NULL' : ''};`);
    }
  }
  lines.push('');

  // 3. Modificar enums
  lines.push('-- 3. Agregar valores faltantes a enums');
  for (const enumName of Object.keys(local.enums)) {
    const localValues: string[] = local.enums[enumName];
    const mainValues: string[] = main.enums[enumName] || [];
    const missing = localValues.filter((v) => !mainValues.includes(v));
    for (const v of missing) {
      lines.push(`ALTER TYPE ${enumName} ADD VALUE IF NOT EXISTS ${sqlString(v)};`);
    }
  }
  lines.push('');

  // 4. Ubicacion_equipo: valores son completamente diferentes
  // Estrategia: renombrar enum viejo, crear nuevo, cambiar tipo de columna
  lines.push('-- 4. Reemplazar enum ubicacion_equipo');
  lines.push(`-- Nota: esto requiere que no haya equipos con ubicaciones viejas o actualizarlos primero`);
  lines.push(`DO $$\nBEGIN\n  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ubicacion_equipo') THEN\n    -- Renombrar enum viejo\n    ALTER TYPE ubicacion_equipo RENAME TO ubicacion_equipo_old;\n    -- Crear nuevo enum\n    CREATE TYPE ubicacion_equipo AS ENUM ('en_oficina', 'asignado_proyecto', 'en_mantenimiento', 'extraviado');\n    -- Cambiar tipo de columna\n    ALTER TABLE equipos ALTER COLUMN ubicacion TYPE ubicacion_equipo USING 'en_oficina'::ubicacion_equipo;\n    -- Eliminar enum viejo\n    DROP TYPE ubicacion_equipo_old;\n  END IF;\nEND\n$$;`);
  lines.push('');

  // 5. Equipos_historial_estado: cambio de estructura
  // En local tiene operatividad_anterior, operatividad_nueva, ubicacion_anterior, ubicacion_nueva
  // En main tiene campo_modificado, valor_anterior, valor_nuevo
  // No es trivial migrar datos, solo agregamos columnas nuevas
  lines.push('-- 5. Equipos historial: estructura diferente, se agregan columnas nuevas sin migrar datos');
  lines.push('');

  lines.push('COMMIT;');

  fs.writeFileSync(OUT_FILE, lines.join('\n'), 'utf8');
  console.log(`✅ Migración generada: ${OUT_FILE}`);
}

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
