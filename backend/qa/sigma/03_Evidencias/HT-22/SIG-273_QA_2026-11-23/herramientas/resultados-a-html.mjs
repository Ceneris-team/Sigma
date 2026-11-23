// QA SIG-273 · convierte reportes/ht22/resultados.json (+ log con «salida=N») en un HTML de evidencia.
// Uso: node resultados-a-html.mjs <carpeta-corrida> <titulo> <salida.html> [esperado: limpio|fugas]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const [dir, titulo, salida, esperado = 'limpio'] = process.argv.slice(2);
const { resumen, resultados } = JSON.parse(readFileSync(join(dir, 'resultados.json'), 'utf8'));
const log = existsSync(join(dir, 'log.txt')) ? readFileSync(join(dir, 'log.txt'), 'utf8') : '';
const codigo = (log.match(/salida=(\d+)/) || [])[1] ?? '—';
const lineas = log.split(/\r?\n/).filter((l) => /^SIG-27\d|AUTOPRUEBA|Cobertura incompleta/.test(l));
const fugas = resultados.filter((r) => r.veredicto !== 'AISLADO');
const porVeredicto = {};
for (const r of resultados) porVeredicto[r.veredicto] = (porVeredicto[r.veredicto] || 0) + 1;
const okEsperado = esperado === 'limpio' ? fugas.length === 0 && codigo === '0' : fugas.length > 0;

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const fila = (...c) => `<tr>${c.map((x) => `<td>${x}</td>`).join('')}</tr>`;
const filaIntento = (r) =>
  `<tr class="${r.veredicto === 'AISLADO' ? '' : 'fuga'}"><td><code>${esc(r.firma)}</code></td><td>${esc(r.variante)}</td><td>${r.estadoB}</td><td>${r.estadoControl}</td><td>${r.estadoPropio ?? ''}</td><td>${esc(r.veredicto)}</td><td>${esc(r.motivo)}</td></tr>`;

const html = `<!doctype html><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1f2933}h1{font-size:20px;color:#1F3A5F}h2{font-size:16px;color:#1F3A5F}
table{border-collapse:collapse;margin:8px 0 18px}td,th{border:1px solid #d5dbe1;padding:3px 8px;text-align:left;font-size:13px}
th{background:#1F3A5F;color:#fff}.ok{color:#1E7B4A;font-weight:700}.ko{color:#8A2D2D;font-weight:700}tr.fuga td{background:#F8E7E7}
code{font-size:12px}</style>
<h1>${esc(titulo)}</h1>
<p>Generado: ${esc(resumen.generado)} · Base: ${esc(resumen.base)} · Modo: ${esc(resumen.modo)}</p>
<table id="resumen"><tr><th>Medida</th><th>Valor</th></tr>
${fila('Endpoints inventariados / probados', `${resumen.endpointsInventariados} / ${resumen.endpointsProbados}`)}
${fila('Rutas fuera de controladores · rutas sin prueba', `${resumen.rutasFueraDeControladores.length} · ${resumen.rutasSinPrueba.length}`)}
${fila('Intentos (lectura / escritura)', `${resumen.intentos} (${resumen.intentosLectura} / ${resumen.intentosEscritura})`)}
${fila('Endpoints que llegaron al servicio', resumen.endpointsQueLlegaronAlServicio)}
${fila('Control positivo: A responde 2xx / A ve su marcador', `${resumen.endpointsDondeAResponde2xx} / ${resumen.endpointsDondeAVeSusDatos}`)}
${fila('Códigos HTTP con el id de B', esc(JSON.stringify(resumen.estadosConB)))}
${fila('Veredictos', esc(JSON.stringify(porVeredicto)))}
${fila('Fugas', `<span class="${fugas.length ? 'ko' : 'ok'}">${fugas.length}</span>`)}
${fila('Código de salida del proceso', `<b>${codigo}</b>`)}
${fila('Resultado frente a lo esperado (' + esperado + ')', okEsperado ? '<span class="ok">Conforme</span>' : '<span class="ko">No conforme</span>')}
</table>
<p>${lineas.map(esc).join('<br>')}</p>
<h2>Intentos con fuga (${fugas.length})</h2>
<table><tr><th>Endpoint</th><th>Var.</th><th>B</th><th>Control</th><th>Propio</th><th>Veredicto</th><th>Motivo</th></tr>
${fugas.map(filaIntento).join('') || fila('—', '', '', '', '', '', '')}</table>
<h2>Todos los intentos (${resultados.length})</h2>
<table><tr><th>Endpoint</th><th>Var.</th><th>B</th><th>Control</th><th>Propio</th><th>Veredicto</th><th>Motivo</th></tr>
${resultados.map(filaIntento).join('')}</table>`;
writeFileSync(salida, html);
console.log(`${salida}: fugas=${fugas.length} salida=${codigo} conforme=${okEsperado}`);
