import { db } from '../src/db';
import { sql } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';

async function main() {
  const tables = await db.execute<{ table_name: string }>(sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  const schema: Record<string, any> = { tables: {}, enums: {} };

  for (const t of tables.rows) {
    const columns = await db.execute(sql`
      SELECT column_name, data_type, is_nullable, column_default, character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${t.table_name}
      ORDER BY ordinal_position
    `);
    schema.tables[t.table_name] = columns.rows;
  }

  const enums = await db.execute<{ typname: string; enumlabel: string }>(sql`
    SELECT t.typname, e.enumlabel
    FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
    ORDER BY t.typname, e.enumsortorder
  `);

  for (const e of enums.rows) {
    if (!schema.enums[e.typname]) schema.enums[e.typname] = [];
    schema.enums[e.typname].push(e.enumlabel);
  }

  fs.writeFileSync(path.resolve(__dirname, 'schema-local.json'), JSON.stringify(schema, null, 2), 'utf8');
  console.log('Schema local exportado a schema-local.json');
}

main().then(() => process.exit(0));
