import { mins, subir, csvGas, registrador } from './lib.mjs';
const { chk, guardar } = registrador('p0c_epp_lel');
const a = await mins('admin');
const rango = (d, h, p) => { const r = []; for (let m = d; m <= h; m += p) r.push(m); return r; };
const eleg = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
// K: H2S con una lectura por encima del nivel de evacuación (15 ppm) -> chips de EPP; L: gas combustible en %LEL
const K = rango(480, 960, 5).map((m, i) => [m, m === 600 ? 22 : +(1 + (i % 4) * 0.1).toFixed(1)]);
const L = rango(480, 960, 5).map((m, i) => [m, +(2 + (i % 4) * 0.5).toFixed(1)]);
for (const [s, col, filas] of [['QA-H11-K', 'H2S (ppm)', K], ['QA-H11-L', 'LEL (%LEL)', L]]) {
  const r = await subir(a, '/monitoreo/analisis-datos/importar', `QA_HU11_${s}.csv`, csvGas(col, '16/11/2026', filas), { detectores: eleg(s) });
  chk('DAT-' + s, 'importar ' + s + ' (' + col + ')', r.status < 300, r.status + ' ' + (r.status < 300 ? '' : JSON.stringify(r.datos).slice(0, 200)));
}
guardar();
