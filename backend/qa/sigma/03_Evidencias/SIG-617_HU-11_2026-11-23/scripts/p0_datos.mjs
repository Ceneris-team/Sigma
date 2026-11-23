// Datos sintéticos para HU-11: series con 0 a 5 avisos de calidad reales (sin tocar la respuesta del servidor).
import { writeFileSync } from 'node:fs';
import { mins, http, subir, csvGas, registrador, S } from './lib.mjs';
const { chk, guardar } = registrador('p0_datos');
const a = await mins('admin');
const DIA = '16/11/2026';
const rango = (desde, hasta, paso) => { const r = []; for (let m = desde; m <= hasta; m += paso) r.push(m); return r; };
const con = (minutos, base, negativas = 0) => minutos.map((m, i) => [m, negativas && i < negativas ? -0.3 : +(base + (i % 4) * 0.1).toFixed(1)]);
const eleg = (serie) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: serie, registrar: true }]);
// [serie, gas, filas, cadencia confirmada, avisos esperados (deriva, cadencia, indicadores, muestreo, sin-exposición)]
const series = [
  ['QA-H11-A', 'H2S (ppm)', con(rango(480, 960, 5), 1.0), false, 'limpia: 5 min, 8 h, sin negativas'],
  ['QA-H11-B', 'H2S (ppm)', con(rango(480, 960, 5), 1.0, 2), false, 'deriva (2 lecturas negativas)'],
  ['QA-H11-C', 'H2S (ppm)', con(rango(480, 960, 10), 1.0), true, 'cadencia de 10 min'],
  ['QA-H11-D', 'H2S (ppm)', con(rango(480, 960, 10), 1.0, 2), true, 'cadencia + deriva'],
  ['QA-H11-E', 'O2 (%vol)', con(rango(480, 960, 5), 20.8), false, 'O2: no aplica TWA/STEL'],
  ['QA-H11-F', 'O2 (%vol)', con(rango(480, 960, 10), 20.8, 2), true, 'O2 + cadencia + deriva'],
  ['QA-H11-G', 'O2 (%vol)', con([...rango(480, 570, 10), ...rango(900, 960, 10)], 20.8, 2), true, 'O2 + cadencia + deriva + muestreo irregular'],
  ['QA-H11-H', 'O2 (%vol)', con([480, 490, 900, 910], 20.8, 1), true, 'O2 + cadencia + deriva + muestreo + indicadores no disponibles'],
  ['QA-H11-I', 'H2S (ppm)', con(rango(480, 960, 5), 1.0).map(([m, v]) => [m, m === 600 || m === 605 ? 12.5 : v]), false, 'alarma del detector sin horas fuera de límite'],
  ['QA-H11-J', 'H2S (ppm)', con(rango(480, 960, 10), 1.0, 2).map(([m, v]) => [m, m === 600 ? 12.5 : v]), true, 'alarma + deriva + cadencia'],
];
const res = [];
for (const [serie, gas, filas, conf, nota] of series) {
  const r = await subir(a, '/monitoreo/analisis-datos/importar', `QA_HU11_${serie}.csv`, csvGas(gas, DIA, filas), { detectores: eleg(serie), ...(conf ? { confirmarCadencia: 'true' } : {}) });
  const ok = r.status === 201 || r.status === 200;
  res.push({ serie, nota, status: r.status });
  chk('DAT-' + serie, `importar ${serie} (${nota})`, ok, r.status + ' ' + (ok ? '' : JSON.stringify(r.datos).slice(0, 200)));
}
// lo que el servidor entrega por serie (insumo de los avisos)
const info = {};
for (const [serie, gas] of series) {
  const g = gas.split(' ')[0];
  const s = await http(a, 'GET', `/monitoreo/analisis-datos/serie?equipo=${serie}&gas=${g}`);
  const d = s.datos;
  info[serie] = { status: s.status, negativas: d?.expo?.negativas ?? d?.exposicion?.negativas, calidad: d?.calidad?.motivos, cobertura: d?.cobertura, claves: s.status === 200 ? Object.keys(d).slice(0, 20) : null };
}
writeFileSync(S + 'series_info.json', JSON.stringify(info, null, 1));
console.log(JSON.stringify(info).slice(0, 1500));
guardar();
