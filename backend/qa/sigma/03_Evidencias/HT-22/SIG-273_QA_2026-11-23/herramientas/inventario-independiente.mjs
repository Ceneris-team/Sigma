// QA SIG-273 · CA-1: cuenta las rutas leyendo el código fuente, sin pasar por la suite HT-22,
// y las compara con el inventario que la suite genera desde el router de Nest.
// Uso: node inventario-independiente.mjs <backend/src> <inventario-endpoints.json> <salida.html>
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const [srcDir, invPath, salida] = process.argv.slice(2);
const archivos = [];
(function recorrer(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) recorrer(p);
    else if (n.endsWith('.controller.ts')) archivos.push(p);
  }
})(srcDir);

const limpiar = (s) => ('/' + s.split('/').filter(Boolean).join('/')).replace(/\/+$/, '') || '/';
const cadenas = (arg) => {
  if (arg == null) return [''];
  const t = arg.trim();
  if (!t) return [''];
  const obj = t.match(/path\s*:\s*(\[[^\]]*\]|['"`][^'"`]*['"`])/);
  const base = obj ? obj[1] : t;
  const lista = [...base.matchAll(/['"`]([^'"`]*)['"`]/g)].map((m) => m[1]);
  return lista.length ? lista : [''];
};

const fuente = new Map();
for (const f of archivos) {
  const txt = readFileSync(f, 'utf8');
  const re = /@(Controller|Get|Post|Put|Patch|Delete|All|Options|Head)\(([^)]*)\)/g;
  let prefijos = [''];
  for (const m of txt.matchAll(re)) {
    if (m[1] === 'Controller') { prefijos = cadenas(m[2]); continue; }
    for (const p of prefijos)
      for (const r of cadenas(m[2])) {
        const firma = `${m[1].toUpperCase()} ${limpiar(`${p}/${r}`)}`;
        fuente.set(firma, relative(srcDir, f).replaceAll('\\', '/'));
      }
  }
}

const inv = JSON.parse(readFileSync(invPath, 'utf8'));
const enInv = new Set(inv.endpoints.map((e) => e.firma));
const soloFuente = [...fuente.keys()].filter((k) => !enInv.has(k)).sort();
const soloInv = [...enInv].filter((k) => !fuente.has(k)).sort();
const ok = soloFuente.length === 0 && soloInv.length === 0;

const fila = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
const html = `<!doctype html><meta charset="utf-8"><title>Inventario independiente HT-22</title>
<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1f2933}h1{font-size:20px;color:#1F3A5F}
table{border-collapse:collapse;margin:8px 0 18px}td,th{border:1px solid #d5dbe1;padding:4px 10px;text-align:left}
th{background:#1F3A5F;color:#fff}.ok{color:#1E7B4A;font-weight:700}.ko{color:#8A2D2D;font-weight:700}</style>
<h1>QA SIG-273 · CA-1 · Inventario independiente de rutas</h1>
<p>Generado: ${new Date().toISOString()} · Inventario de la suite: ${inv.generado ?? ''}</p>
<table><tr><th>Medida</th><th>Valor</th></tr>
${fila('Archivos *.controller.ts leídos', archivos.length)}
${fila('Rutas según decoradores del código fuente', fuente.size)}
${fila('Rutas en el inventario de la suite (router de Nest)', enInv.size)}
${fila('Rutas fuera de controladores (según la suite)', (inv.rutasFueraDeControladores ?? []).length)}
${fila('En el código y NO en el inventario', soloFuente.length)}
${fila('En el inventario y NO en el código', soloInv.length)}
${fila('Resultado', ok ? '<span class="ok">Coinciden</span>' : '<span class="ko">Difieren</span>')}</table>
<h2>En el código y no en el inventario</h2><table><tr><th>Firma</th><th>Archivo</th></tr>
${soloFuente.map((k) => fila(k, fuente.get(k))).join('') || fila('—', '')}</table>
<h2>En el inventario y no en el código</h2><table><tr><th>Firma</th><th></th></tr>
${soloInv.map((k) => fila(k, '')).join('') || fila('—', '')}</table>`;
writeFileSync(salida, html);
console.log(`fuente=${fuente.size} inventario=${enInv.size} soloFuente=${soloFuente.length} soloInv=${soloInv.length} ok=${ok}`);
process.exit(ok ? 0 : 1);
