// Estado «antes» de HU-34: una copia de Cerro Verde con datos de gases y Minsur con los suyos (parte de ellos idénticos).
import { writeFileSync } from 'node:fs';
import { login, http, subir, csvGas, bd, CLAVE, mins, registrador, S } from './lib.mjs';
const { chk, guardar } = registrador('p0_seed_cv');
const sql = bd();
const o = await login('owner@sigma.pe');
const eleg = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
const rango = (d, h, p) => { const r = []; for (let m = d; m <= h; m += p) r.push(m); return r; };
const filas = (m, base, paso = 0.1) => rango(m[0], m[1], 5).map((x, i) => [x, +(base + (i % 4) * paso).toFixed(2)]);
let [cv] = await sql`SELECT id FROM programas WHERE codigo='CV'`;
if (!cv) {
  const r = await http(o, 'POST', '/programas', { nombre: 'Cerro Verde (entorno local)', codigo: 'CV' });
  chk('SEED-01', 'crear el espacio CV (la «copia» donde vivía el módulo de gases)', r.status === 201, r.status + ' ' + JSON.stringify(r.datos).slice(0, 120));
  [cv] = await sql`SELECT id FROM programas WHERE codigo='CV'`;
  const m = await http(o, 'PUT', '/configuracion-espacio/CV/modulos', { activos: ['analisis_datos'] });
  chk('SEED-02', 'encender Análisis de gases en CV (estado previo a HU-34)', m.status < 300, m.status + ' ' + JSON.stringify(m.datos).slice(0, 160));
  const u = await http(o, 'POST', '/usuarios', { nombres: 'QA cv', apellidos: 'admin', email: 'admin.cv@qa-hu34.example.com', contrasena: CLAVE, rol: 'administrador', programa: 'CV' });
  chk('SEED-03', 'crear el administrador de CV', u.status === 201, u.status);
}
const cvAdm = await login('admin.cv@qa-hu34.example.com');
const mAdm = await mins('admin');
const tablas = ['gas_importaciones', 'gas_lecturas', 'gas_lectura_fuentes', 'gas_umbrales', 'gas_detectores', 'gas_registro_seguridad', 'gas_alarma_justificaciones', 'gas_justificaciones', 'gas_analisis_ia', 'gas_archivos_originales'];
const conteos = async () => { const r = {}; for (const t of tablas) { const [c] = await sql.unsafe(`SELECT (SELECT count(*) FROM ${t} WHERE tenant_id=(SELECT id FROM programas WHERE codigo='CV'))::int cv, (SELECT count(*) FROM ${t} WHERE tenant_id=(SELECT id FROM programas WHERE codigo='MINSUR'))::int mn`); r[t] = c; } return r; };
const antes0 = await conteos();
// archivo común (mismos datos en CV y en Minsur)
const comun = csvGas('H2S (ppm)', '10/11/2026', filas([480, 600], 1.0));
for (const [etq, ses] of [['CV', cvAdm], ['MINSUR', mAdm]]) {
  const r = await subir(ses, '/monitoreo/analisis-datos/importar', 'QA_HU34_comun_h2s.csv', comun, { detectores: eleg('QA-HU34-001') });
  chk('SEED-10' + etq, `importar el archivo común en ${etq} (25 lecturas H₂S, detector QA-HU34-001)`, r.status === 201, r.status + ' ' + (r.status === 201 ? '' : JSON.stringify(r.datos).slice(0, 160)));
}
const solos = [
  ['QA_HU34_solo_cv_h2s.csv', csvGas('H2S (ppm)', '11/11/2026', filas([480, 540], 1.4)), 'QA-HU34-001'],
  ['QA_HU34_solo_cv_o2.csv', csvGas('O2 (%vol)', '11/11/2026', filas([480, 540], 20.8)), 'QA-HU34-002'],
];
for (const [n, c, s] of solos) { const r = await subir(cvAdm, '/monitoreo/analisis-datos/importar', n, c, { detectores: eleg(s) }); chk('SEED-20-' + n, `importar ${n} solo en CV`, r.status === 201, r.status + ' ' + (r.status === 201 ? '' : JSON.stringify(r.datos).slice(0, 160))); }
// archivo solo de Minsur (no debe tocarse)
const rm = await subir(mAdm, '/monitoreo/analisis-datos/importar', 'QA_HU34_solo_minsur_h2s.csv', csvGas('H2S (ppm)', '12/11/2026', filas([480, 540], 1.8)), { detectores: eleg('QA-HU34-003') });
chk('SEED-30', 'importar un archivo propio de Minsur', rm.status === 201, rm.status);
// configuración propia de CV: otro límite de H2S (7) frente al de Minsur (10)
const ur = await http(cvAdm, 'PUT', '/monitoreo/analisis-datos/umbrales/H2S', { limiteSuperior: 7, evacuacion: 12 });
chk('SEED-31', 'CV configura su propio límite de H₂S (7) distinto del de Minsur', ur.status < 300, ur.status + ' ' + JSON.stringify(ur.datos).slice(0, 140));
const antes = await conteos();
writeFileSync(S + 'conteos_antes.json', JSON.stringify({ antes0, antes }, null, 1));
console.log(JSON.stringify(antes));
await sql.end();
guardar();
