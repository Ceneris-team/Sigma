/**
 * QA SS-307 / SS-308 · serie que dispara LOS DOS avisos a la vez.
 * 14 lecturas cada 20 min (08:00 a 12:20): la cadencia (20 min) supera el
 * máximo configurado (5) y la cobertura medida (65 de 260 min) queda por
 * debajo del 50 % del periodo, así que `calidad.motivos` trae el aviso de
 * cobertura y el de cadencia juntos. Solo corre contra una base *_local.
 */
const postgres = require('postgres');
const { createHash } = require('node:crypto');

const url = process.env.DATABASE_URL;
if (!url || !/_local(\?|$)/.test(url)) throw new Error('Solo contra una base local (*_local).');

const EQUIPO = 'QA-SS307-AVISOS';
const GAS = 'CO';
const DIA = '2026-12-22';

(async () => {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [p] = await sql`SELECT id FROM programas WHERE codigo = 'MINSUR'`;
    const [ref] = await sql`SELECT importacion_id, tenant_id, origen FROM gas_lecturas WHERE programa_id = ${p.id} LIMIT 1`;
    await sql`DELETE FROM gas_lecturas WHERE programa_id = ${p.id} AND equipo = ${EQUIPO}`;
    const filas = [];
    for (let i = 0; i < 14; i++) {
      const minuto = i * 20;
      const fecha = `${DIA} ${String(8 + Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}:00`;
      filas.push({
        programa_id: p.id, importacion_id: ref.importacion_id, tenant_id: ref.tenant_id,
        gas: GAS, equipo: EQUIPO, fecha_local: fecha, valor: (18 + i).toFixed(4),
        unidad: 'ppm', origen: ref.origen,
        hash: createHash('sha1').update(`${EQUIPO}|${GAS}|${fecha}`).digest('hex'),
      });
    }
    await sql`INSERT INTO gas_lecturas ${sql(filas, 'programa_id', 'importacion_id', 'tenant_id', 'gas', 'equipo', 'fecha_local', 'valor', 'unidad', 'origen', 'hash')}`;
    console.log(`${filas.length} lecturas de ${EQUIPO}/${GAS} el ${DIA}, una cada 20 min (08:00 a 12:20).`);
  } finally {
    await sql.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
