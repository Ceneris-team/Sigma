// QA SIG-273 · junta logs de texto (sin URLs ni claves) en un HTML de evidencia.
// Uso: node logs-a-html.mjs <salida.html> <titulo> <etiqueta=archivo.log>...
import { readFileSync, writeFileSync } from 'node:fs';
const [salida, titulo, ...pares] = process.argv.slice(2);
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const limpio = (t) => t.replace(/\x1b\[[0-9;]*m/g, '').replace(/postgres(ql)?:\/\/\S+/g, '<url-oculta>')
  .split(/\r?\n/).filter((l) => !/^\s+at /.test(l)).join('\n');
const bloques = pares.map((p) => { const [et, f] = p.split('='); const t = limpio(readFileSync(f, 'utf8'));
  const cod = (t.match(/salida=(\d+)/) || [])[1] ?? '—';
  return `<tr><td>${esc(et)}</td><td><b>${cod}</b></td><td><pre>${esc(t.trim())}</pre></td></tr>`; });
writeFileSync(salida, `<!doctype html><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1f2933}h1{font-size:20px;color:#1F3A5F}
table{border-collapse:collapse}td,th{border:1px solid #d5dbe1;padding:4px 10px;text-align:left;vertical-align:top}
th{background:#1F3A5F;color:#fff}pre{margin:0;font-size:12px;white-space:pre-wrap;max-width:640px}</style>
<h1>${esc(titulo)}</h1><p>Generado: ${new Date().toISOString()}</p>
<table id="resumen"><tr><th>Corrida</th><th>Salida</th><th>Log</th></tr>${bloques.join('')}</table>`);
console.log(salida);
