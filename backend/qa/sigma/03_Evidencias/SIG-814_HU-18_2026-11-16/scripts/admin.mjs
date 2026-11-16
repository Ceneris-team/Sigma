import { login, get } from './lib.mjs';
const ck = await login('minsur.admin@local.test');
const e = encodeURIComponent(JSON.stringify({ limiteSuperior: 0.5, jornadaHoras: 12 }));
const r = await get(`/monitoreo/analisis-datos/serie?equipo=QA-EQ-008&gas=H2S&escenario=${e}`, ck);
const fuera = r.json.horas.filter(h => h.fueraLimite).length;
console.log(`administrador: ${r.status}; horas fuera=${fuera}; TWA=${r.json.exposicion.twa.valor}; fuente=${r.json.umbral.fuenteNorma}`);
