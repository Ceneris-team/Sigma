import { mins, http, bd } from './lib.mjs';
import { createHash } from 'node:crypto';
const a = await mins('admin'); const sql = bd();
const ors = await sql`SELECT o.id oid, i.id iid, i.nombre_archivo n FROM gas_archivos_originales o JOIN gas_importaciones i ON i.id=o.importacion_id WHERE o.tenant_id=(SELECT id FROM programas WHERE codigo='MINSUR') AND i.nombre_archivo LIKE 'QA_HU34%' ORDER BY 3`;
for (const o of ors) {
  const r = await http(a, 'GET', `/monitoreo/analisis-datos/importaciones/${o.oid}/original`);
  console.log(o.n.padEnd(28), 'status', r.status, r.status === 200 ? createHash('md5').update(Buffer.from(r.datos)).digest('hex') : JSON.stringify(r.datos).slice(0, 110));
}
const res = await http(a, 'GET', '/monitoreo/analisis-datos/resumen');
const im = (res.datos.importaciones || []).find((x) => /solo_cv_o2/.test(x.nombreArchivo)); console.log('campos de la importación:', Object.keys(im).join(','));
console.log('id importación', im.id, '| originalId', im.originalId, '| id original en BD', ors.find((x) => /solo_cv_o2/.test(x.n))?.oid);
await sql.end();
