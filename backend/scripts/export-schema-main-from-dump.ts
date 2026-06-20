import fs from 'fs';
import path from 'path';

const dumpPath = 'C:\\Users\\User\\Downloads\\sigma_db_completo5.sql';
const outPath = path.resolve(__dirname, 'schema-main.json');

const content = fs.readFileSync(dumpPath, 'utf8');

const schema: Record<string, any> = { tables: {}, enums: {} };

// Extraer CREATE TYPE ... AS ENUM
const enumRegex = /CREATE TYPE public\.(\w+) AS ENUM \(([\s\S]*?)\);/g;
let m;
while ((m = enumRegex.exec(content)) !== null) {
  const name = m[1];
  const values = m[2]
    .split('\n')
    .map((line) => line.trim().replace(/,$/, '').replace(/^'/, '').replace(/'$/, ''))
    .filter((line) => line && !line.startsWith('--'));
  schema.enums[name] = values;
}

// Extraer CREATE TABLE public.xxx (...)
const tableRegex = /CREATE TABLE public\.(\w+) \(([\s\S]*?)\);/g;
while ((m = tableRegex.exec(content)) !== null) {
  const tableName = m[1];
  const body = m[2];
  const columns: any[] = [];
  const lines = body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('--') && !l.startsWith('CONSTRAINT'));
  for (const line of lines) {
    const match = line.match(/^([a-z_][a-z0-9_]*)\s+([\w\s().',\[\]]+?)(?:\s+DEFAULT\s+([\w\s'():+\-.]+))?(?:\s+NOT NULL)?/i);
    if (match) {
      columns.push({
        column_name: match[1],
        data_type: match[2].trim(),
        is_nullable: line.includes('NOT NULL') ? 'NO' : 'YES',
        column_default: match[3] || null,
      });
    }
  }
  schema.tables[tableName] = columns;
}

fs.writeFileSync(outPath, JSON.stringify(schema, null, 2), 'utf8');
console.log('Schema main exportado a schema-main.json');
