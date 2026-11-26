// SS-33 (HT-16) · QA · Simula una base de producción en el estado de un commit
// anterior a HT-29: aplica, en el orden de la cadena de develop, solo las
// migraciones que existían en ese commit y las registra en _manual_migrations
// con el nombre que tenían entonces. No modifica código del producto.
//
//   node base_existente.mjs <cadena.json> <archivos_commit.txt> <drizzle_dir>
//   (DATABASE_URL apunta a una base vacía desechable)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const [cadenaJson, listaTxt, drizzleDir] = process.argv.slice(2);
const require = createRequire(join(drizzleDir, '..', 'package.json'));
const postgres = require('postgres');

const { cadena, renombradas } = JSON.parse(readFileSync(cadenaJson, 'utf8'));
// Renumeraciones hechas en develop sin entrada en RENOMBRADAS (OBS-145).
const sinRegistrar = {
  '0122_versiones_agente_ficha.sql': '0131_versiones_agente_ficha.sql',
  '0129_editor_agentes.sql': '0132_editor_agentes.sql',
};
const antiguos = readFileSync(listaTxt, 'utf8').split(/\r?\n/).filter(Boolean);
const actualAAntiguo = new Map();
const sinMapa = [];
for (const f of antiguos) {
  const actual = cadena.includes(f) ? f : renombradas[f] ?? sinRegistrar[f];
  if (actual && cadena.includes(actual)) actualAAntiguo.set(actual, f);
  else sinMapa.push(f);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const partes = (raw) =>
  raw
    .split(/-->\s*statement-breakpoint\s*/i)
    .map((s) => s.replace(/--.*$/gm, '').trim())
    .filter(Boolean);
try {
  await sql.unsafe(
    'CREATE TABLE IF NOT EXISTS _manual_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  let n = 0;
  for (const actual of cadena) {
    if (!actualAAntiguo.has(actual)) continue;
    for (const s of partes(readFileSync(join(drizzleDir, actual), 'utf8'))) {
      await sql.unsafe(s);
    }
    await sql`INSERT INTO _manual_migrations (filename) VALUES (${actualAAntiguo.get(actual)})`;
    n++;
  }
  console.log(`Aplicadas ${n} de ${antiguos.length} migraciones del commit, registradas con su nombre antiguo.`);
  console.log(`Con nombre distinto al de develop: ${[...actualAAntiguo].filter(([a, b]) => a !== b).map(([a, b]) => `${b} -> ${a}`).join(', ')}`);
  console.log(`Sin equivalente en develop: ${sinMapa.length ? sinMapa.join(', ') : 'ninguna'}`);
} finally {
  await sql.end();
}
