/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-18 ronda 2 · siembra los espacios desechables ANTES de arrancar la API:
 * el backend guarda 60 s la lista de espacios y no ve los insertados por SQL.
 *   SS18_DB=<base local desechable> SS18_DATOS=<archivo temporal> node sembrar-ss18.cjs
 */
const fs = require('node:fs');
const { randomUUID, createHash } = require('node:crypto');
const postgres = require('postgres');
const bcrypt = require('bcrypt');
const DB = process.env.SS18_DB;
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) throw new Error('Solo base local.');
const CLAVE = 'QaSs18!' + randomUUID().slice(0, 8);
const sql = postgres(DB, { max: 2, onnotice: () => {} });
const QA_A = ['2026-01-01 05:59:59', '2026-01-01 06:00:00', '2026-01-01 17:59:59', '2026-01-01 18:00:00', '2026-01-01 23:59:59',
  '2026-01-02 00:00:00', '2026-01-02 05:59:59', '2026-01-02 06:00:00', '2026-01-31 18:00:00', '2026-02-01 00:00:00'];
const QA_B = ['2026-01-31 18:00:00', '2026-02-01 05:59:59', '2026-02-01 06:00:00'];
// 121 días seguidos: más que el máximo de 93 de la consulta.
const QA_C = Array.from({ length: 121 }, (_, i) => new Date(Date.UTC(2025, 8, 1 + i, 9)).toISOString().slice(0, 19).replace('T', ' '));


async function espacio(k) {
  const id = randomUUID();
  const codigo = `QA-SS18-${k}-${id.slice(0, 6).toUpperCase()}`;
  await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${codigo})`;
  await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${codigo}, ${codigo}, true, true)`;
  await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
  const email = `${codigo}@sigma.test`.toLowerCase();
  const [rol] = await sql`SELECT id FROM roles WHERE nombre = 'administrador'`;
  const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
    VALUES (${rol.id}, 'QA', 'SS18', ${email}, ${await bcrypt.hash(CLAVE, 10)}, true, ${id}) RETURNING id`;
  await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${id}, ${rol.id}, true) ON CONFLICT DO NOTHING`;
  const [imp] = await sql`INSERT INTO gas_importaciones (programa_id, tenant_id, nombre_archivo) VALUES (${id}, ${id}, 'qa-ss18.xlsx') RETURNING id`;
  const cargar = async (equipo, gas, fechas) => {
    for (const f of fechas)
      await sql`INSERT INTO gas_lecturas (tenant_id, programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, hash)
        VALUES (${id}, ${id}, ${imp.id}, ${gas}, ${equipo}, ${f}::text::timestamp, 1, 'ppm', ${createHash('sha1').update(id + equipo + gas + f).digest('hex')})`;
  };
  return { id, codigo, email, cargar };
}

(async () => {
  const A = await espacio('A');
  const B = await espacio('B');
  await A.cargar('QA-A', 'CO', QA_A);
  await A.cargar('QA-B', 'CO', QA_B);
  await A.cargar('QA-B', 'H2S', ['2026-01-31 20:00:00']);
  await A.cargar('QA-C', 'CO', QA_C);
  await B.cargar('QA-A', 'CO', ['2026-01-01 09:00:00']);
  fs.writeFileSync(process.env.SS18_DATOS, JSON.stringify({ A, B, clave: CLAVE }));
  console.log(A.codigo, B.codigo, await sql`SELECT equipo, count(*)::int n FROM gas_lecturas WHERE programa_id IN (${A.id}, ${B.id}) GROUP BY programa_id, equipo`);
  await sql.end();
})();
