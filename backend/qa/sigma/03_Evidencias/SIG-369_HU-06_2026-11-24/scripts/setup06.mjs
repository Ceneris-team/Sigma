// HU-06 · espacios de prueba: QAHU06 (con norma y datos) y QAHU06I (vacío, para importar por pantalla).
import { writeFileSync, mkdirSync } from 'node:fs';
import { login, http, subir, bd, CLAVE, S } from './lib.mjs';
const sql = bd();
const o = await login('owner@sigma.pe');
const AD = '/monitoreo/analisis-datos';
async function espacio(cod, nombre, norma) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (!ya) {
    const r = await http(o, 'POST', '/programas', { nombre, codigo: cod, presetFicha: 'sm' });
    if (r.status >= 300) console.log('programa', cod, r.status, JSON.stringify(r.datos).slice(0, 160));
    const mods = (await sql`SELECT array_agg(pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo=${cod} AND pm.activo`)[0].a ?? [];
    const m = await http(o, 'PUT', `/configuracion-espacio/${cod}/modulos`, { activos: [...new Set([...mods, 'analisis_datos'])] });
    if (m.status >= 300) console.log('modulos', cod, m.status, JSON.stringify(m.datos).slice(0, 160));
    for (const [n, rol] of [['admin', 'administrador'], ['sup', 'supervisor'], ['gab', 'gabinete']]) {
      const u = await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: cod, email: `${n}.${cod.toLowerCase()}@qa-hu06.example.com`, contrasena: CLAVE, rol, programa: cod });
      if (u.status >= 300) console.log('usuario', n, u.status, JSON.stringify(u.datos).slice(0, 120));
    }
  }
  if (norma) await http(o, 'PATCH', `/configuracion-espacio/${cod}`, { normaGases: norma });
  return { admin: await login(`admin.${cod.toLowerCase()}@qa-hu06.example.com`) };
}
const A = await espacio('QAHU06', 'QA HU06 con datos', 'SSOst0026 6.1.5.A');
await espacio('QAHU06I', 'QA HU06 vacío', 'SSOst0026 6.1.5.A');
// CSV de Crowcon: Time + una columna por gas, una lectura por minuto, 3 jornadas.
const p2 = (n) => String(n).padStart(2, '0');
function csv(dias, base, pico) {
  const filas = ['Time,H2S (ppm),O2 (%vol),CO (ppm)'];
  for (const [d, mes] of dias) {
    for (let min = 8 * 60; min <= 16 * 60; min += 1) {
      const h = Math.floor(min / 60), mi = min % 60;
      const enPico = pico?.[d] && min >= pico[d][0] && min <= pico[d][1];
      const h2s = enPico ? pico[d][2] : +(base + ((min * 7) % 5) * 0.1).toFixed(1);
      const o2 = +(20.9 - ((min * 3) % 4) * 0.05).toFixed(2);
      const co = +(2 + ((min * 11) % 6) * 0.2).toFixed(1);
      filas.push(`${p2(d)}/${p2(mes)}/2026 ${p2(h)}:${p2(mi)}:00,${h2s},${o2},${co}`);
    }
  }
  return filas.join('\n');
}
const dias = [[16, 11], [17, 11], [18, 11]];
const det = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
mkdirSync(S + 'datos', { recursive: true });
const f1 = csv(dias, 1.0, { 17: [600, 640, 18] }); const f2 = csv(dias, 0.5, null);
writeFileSync(S + 'datos/crowcon_A.csv', f1); writeFileSync(S + 'datos/crowcon_B.csv', f2);
writeFileSync(S + 'datos/crowcon_I1.csv', csv([[19, 11]], 1.0, { 19: [700, 720, 16] }));
for (const [nom, s, f] of [['crowcon_A.csv', 'QA-HU06-A', f1], ['crowcon_B.csv', 'QA-HU06-B', f2]]) {
  const r = await subir(A.admin, AD + '/importar', nom, f, { detectores: det(s) });
  console.log(nom, r.status, JSON.stringify(r.datos).slice(0, 220));
}
const res = await http(A.admin, 'GET', AD + '/resumen');
console.log('series:', res.datos.series?.length, 'umbrales:', res.datos.umbrales?.map((u) => u.gas + ' ' + u.limiteSuperior).join(', '));
await sql.end();
