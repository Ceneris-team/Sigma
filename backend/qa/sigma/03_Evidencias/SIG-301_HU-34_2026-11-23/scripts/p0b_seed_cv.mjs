import { writeFileSync } from 'node:fs';
import { http, subir, csvGas, bd, registrador, S } from './lib.mjs';
import { login } from './lib.mjs';
const { chk, guardar } = registrador('p0b_seed_cv');
const sql = bd();
const cvAdm = await login('admin.cv@qa-hu34.example.com');
const eleg = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
const rango = (d, h, p) => { const r = []; for (let m = d; m <= h; m += p) r.push(m); return r; };
const ur = await http(cvAdm, 'PUT', '/monitoreo/analisis-datos/umbrales/H2S', { limiteSuperior: 7, evacuacion: 12, umbralCambio: 1, fuenteNorma: 'Criterio propio de CV (QA)' });
chk('SEED-31', 'CV configura su propio límite de H₂S (7 / 12), distinto del de Minsur (10 / 15)', ur.status < 300, ur.status + ' ' + JSON.stringify(ur.datos).slice(0, 140));
for (const col of ['CO (ppm)', 'NO2 (ppm)']) {
  const r = await subir(cvAdm, '/monitoreo/analisis-datos/importar', `QA_HU34_solo_cv_${col.split(' ')[0].toLowerCase()}.csv`, csvGas(col, '11/11/2026', rango(480, 540, 5).map((x, i) => [x, +(3 + (i % 3) * 0.2).toFixed(1)])), { detectores: eleg('QA-HU34-00' + (col[0] === 'C' ? '4' : '5')) });
  chk('SEED-21-' + col.split(' ')[0], `importar ${col} solo en CV (gas que Minsur no tiene)`, r.status === 201, r.status + ' ' + (r.status === 201 ? '' : JSON.stringify(r.datos).slice(0, 200)));
}
const [tot] = await sql`SELECT (SELECT count(*) FROM gas_umbrales WHERE tenant_id=(SELECT id FROM programas WHERE codigo='CV'))::int u`;
console.log('umbrales CV', tot.u);
await sql.end(); guardar();
