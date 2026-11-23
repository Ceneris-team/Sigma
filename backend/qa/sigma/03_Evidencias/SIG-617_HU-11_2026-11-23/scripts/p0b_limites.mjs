// Jornada Blackline completa (5 exports) del equipo 3571044063 con límites grabados en el equipo (H2S 5/8, O2 19/23).
import { createRequire } from 'node:module';
import { mins, http, API, registrador } from './lib.mjs';
const req = createRequire('C:/Proyectos/Sigma/backend/package.json');
const ExcelJS = req('exceljs');
const { chk, guardar } = registrador('p0b_limites');
const a = await mins('admin');
const EQ = '3571044063';
const libro = async (enc, filas) => { const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Export'); ws.addRow(enc); filas.forEach((f) => ws.addRow(f)); return Buffer.from(await wb.xlsx.writeBuffer()); };
const t = (hh, mm) => `2026-08-24 ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;
const TURNO = Array.from({ length: 12 }, (_, i) => [6, i * 5, +(19.8 - (i % 3) * 0.1).toFixed(1)]);
const archivos = [
  ['STEL.xlsx', await libro(['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Peak Reading', 'STEL Reading', 'TWA Reading', 'Sensor Units'], TURNO.map(([h, m, v]) => [t(h, m), EQ, 'O2', v, '', 0.8, 0.3, '%vol']))],
  ['DeviceLog.xlsx', await libro(['Date/Time', 'Event Type', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit'], TURNO.map(([h, m, v]) => [t(h, m), 'Location', EQ, 'O2', v, '%vol']))],
  [`DATA ${EQ}.xlsx`, await libro(['User_DateTime', 'Event_Type', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit'], TURNO.map(([h, m, v]) => [t(h, m), 'Location', EQ, 'O2', v, 'vol']))],
  ['PROMEDIO.xlsx', await libro(['User', 'Incident Date', 'Sensor Type', 'Promedio de Sensor Reading (Err Adj)', 'Units', 'Promedio de Low Limit', 'Promedio de High Limit', 'Over Limit'], [[EQ, '2026-08-24 05:39 AM', 'H2S', 1.2, 'ppm', 5, 8, 0], [EQ, '2026-08-24 05:39 AM', 'O2', 19.9, '%vol', 19, 23, 0]])],
  ['TWA.xlsx', await libro(['User', 'Incident Date', 'Sensor Type', 'Promedio de TWA Reading', 'Units', 'Promedio de TWA Limit', 'Over Limit'], [[EQ, '2026-08-24 05:39 AM', 'H2S', 0.4, 'ppm', 10, 0]])],
];
const enviar = async (extra = {}) => {
  const fd = new FormData();
  for (const [n, b] of archivos) fd.append('archivos', new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), n);
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  const r = await fetch(API + '/monitoreo/analisis-datos/importar-lote', { method: 'POST', headers: { cookie: a.cookies }, body: fd });
  const tx = await r.text(); let d; try { d = JSON.parse(tx); } catch { d = tx; } return { status: r.status, datos: d };
};
const rev = new FormData(); for (const [n, b] of archivos) rev.append('archivos', new Blob([b]), n);
const rv = await fetch(API + '/monitoreo/analisis-datos/revisar-detectores', { method: 'POST', headers: { cookie: a.cookies }, body: rev }); const pend = (await rv.json()).pendientes ?? [];
console.log('pendientes', JSON.stringify(pend));
let r = await enviar();
if (r.status === 409) { console.log('409', JSON.stringify(r.datos).slice(0, 400)); r = await enviar({ detectores: JSON.stringify(pend.map((p) => ({ clave: p.clave, numeroSerie: p.numeroSerie ?? EQ, registrar: true }))) }); }
chk('LIM-01', 'importar la jornada Blackline completa del equipo 3571044063 (5 exports, con límites grabados en el equipo)', r.status < 300, r.status + ' ' + JSON.stringify(r.datos).slice(0, 220));
const res = (await http(a, 'GET', '/monitoreo/analisis-datos/resumen')).datos;
const h2s = (res.umbrales || []).find((u) => u.gas === 'H2S');
chk('LIM-02', 'el servidor guarda los límites del equipo junto a los de la norma (H2S: equipo 5/8; norma 10)', !!h2s?.equipo && h2s.equipo.limiteInferior === 5 && h2s.equipo.limiteSuperior === 8, JSON.stringify({ equipo: h2s?.equipo, norma: h2s?.norma?.limiteSuperior }));
guardar();
