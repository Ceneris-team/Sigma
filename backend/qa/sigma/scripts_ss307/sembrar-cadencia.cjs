/**
 * QA SS-307 / SS-308 · siembra una serie con CADENCIA INSUFICIENTE.
 * Una lectura cada 10 min durante 2 h (el máximo aceptable por defecto es 5),
 * para que el Panel y Jornadas muestren a la vez el aviso de cadencia y el de
 * cobertura insuficiente para el TWA. Reutiliza la importación local que ya
 * existe. Solo corre contra una base *_local.
 */
const postgres = require('postgres');
const { createHash } = require('node:crypto');

const url = process.env.DATABASE_URL;
if (!url || !/_local(\?|$)/.test(url)) throw new Error('Solo contra una base local (*_local).');

const EQUIPO = 'QA-SS307-CADENCIA';
const GAS = 'CO';
const DIA = '2026-12-22';

(async () => {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [p] = await sql`SELECT id FROM programas WHERE codigo = 'MINSUR'`;
    const [ref] = await sql`
      SELECT importacion_id, tenant_id, unidad, origen FROM gas_lecturas
      WHERE programa_id = ${p.id} LIMIT 1`;
    await sql`DELETE FROM gas_lecturas WHERE programa_id = ${p.id} AND equipo = ${EQUIPO}`;
    const filas = [];
    for (let i = 0; i < 12; i++) {
      const minuto = i * 10;
      const fecha = `${DIA} ${String(8 + Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}:00`;
      filas.push({
        programa_id: p.id,
        importacion_id: ref.importacion_id,
        tenant_id: ref.tenant_id,
        gas: GAS,
        equipo: EQUIPO,
        fecha_local: fecha,
        valor: (12 + i).toFixed(4),
        unidad: 'ppm',
        origen: ref.origen,
        hash: createHash('sha1').update(`${EQUIPO}|${GAS}|${fecha}`).digest('hex'),
      });
    }
    await sql`INSERT INTO gas_lecturas ${sql(filas, 'programa_id', 'importacion_id', 'tenant_id', 'gas', 'equipo', 'fecha_local', 'valor', 'unidad', 'origen', 'hash')}`;
    console.log(`${filas.length} lecturas de ${EQUIPO}/${GAS} el ${DIA}, una cada 10 min (08:00 a 09:50).`);
  } finally {
    await sql.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
