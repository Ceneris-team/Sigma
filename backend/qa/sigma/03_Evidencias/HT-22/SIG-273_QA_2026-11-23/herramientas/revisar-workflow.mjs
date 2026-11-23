// QA SIG-273 · CA-3: revisa por código el workflow de HT-22 (sin ejecutarlo en GitHub).
// Uso: node revisar-workflow.mjs <aislamiento-tenants.yml> <package.json> <salida.html> <commit>
import { readFileSync, writeFileSync } from 'node:fs';

const [ymlPath, pkgPath, salida, commit] = process.argv.slice(2);
const yml = readFileSync(ymlPath, 'utf8');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const bloqueOn = (yml.match(/^on:\s*\n((?:[ \t]+.*\n)+)/m) || [])[1] ?? '';
const prLinea = bloqueOn.match(/^\s+pull_request:(.*)$/m);
const prBloque = (bloqueOn.match(/^\s+pull_request:\s*\n((?:\s{4,}.*\n)*)/m) || [])[1] ?? '';

const checks = [
  ['Se dispara en pull_request', !!prLinea, prLinea ? `pull_request:${prLinea[1] || ''}` : 'no aparece'],
  ['pull_request sin filtros branches/paths', !/branches|paths/.test(prBloque) && !/\[|\{/.test(prLinea?.[1] ?? ''), prBloque.trim() || '(sin filtros)'],
  ['Paso que ejecuta la suite', /run:\s*npm run test:ht22\s*$/m.test(yml), (yml.match(/.*npm run test:ht22.*/) || ['no aparece'])[0].trim()],
  ['Script test:ht22 apunta a la suite', /qa-ht22-aislamiento\.ts/.test(pkg.scripts?.['test:ht22'] ?? ''), pkg.scripts?.['test:ht22'] ?? '—'],
  ['Sin continue-on-error (el fallo no se ignora)', !/continue-on-error\s*:\s*true/.test(yml), (yml.match(/continue-on-error.*/) || ['no aparece'])[0]],
  ['El comando no traga el código de salida (|| true, ; exit 0)', !/test:ht22[^\n]*(\|\|\s*true|;\s*exit\s+0)/.test(yml), 'run: npm run test:ht22'],
  ['App conecta como rol restringido (db:rol-app + SIGMA_APP_DB_PASSWORD)', /npm run db:rol-app/.test(yml) && /SIGMA_APP_DB_PASSWORD/.test(yml), 'db:rol-app con clave aleatoria enmascarada'],
  ['Base desechable con «test» en el nombre', /POSTGRES_DB:\s*\S*test/i.test(yml), (yml.match(/POSTGRES_DB:.*/) || [''])[0].trim()],
  ['Reportes adjuntos también si falla (if: always())', /if:\s*always\(\)[\s\S]*upload-artifact/.test(yml), 'upload-artifact backend/reportes/ht22/'],
];
const noVerificable = [
  ['Check obligatorio (required status check) en develop/main', 'Repositorio privado y sin gh en esta máquina: requiere a quien administra el repo.'],
  ['Corrida real en un PR de GitHub Actions', 'No se puede consultar el historial de Actions desde aquí.'],
];
const ok = checks.every((c) => c[1]);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const html = `<!doctype html><meta charset="utf-8"><title>Revisión del workflow HT-22</title>
<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1f2933}h1{font-size:20px;color:#1F3A5F}h2{font-size:16px;color:#1F3A5F}
table{border-collapse:collapse;margin:8px 0 18px}td,th{border:1px solid #d5dbe1;padding:4px 10px;text-align:left}
th{background:#1F3A5F;color:#fff}.ok{color:#1E7B4A;font-weight:700}.ko{color:#8A2D2D;font-weight:700}.pe{color:#9A5B00;font-weight:700}code{font-size:12px}</style>
<h1>QA SIG-273 · CA-3 · Revisión del workflow de aislamiento</h1>
<p>Generado: ${new Date().toISOString()} · Archivo: <code>.github/workflows/aislamiento-tenants.yml</code> · Commit: ${esc(commit)}</p>
<table id="resumen"><tr><th>#</th><th>Comprobación</th><th>Resultado</th><th>Evidencia en el archivo</th></tr>
${checks.map((c, i) => `<tr><td>${i + 1}</td><td>${c[0]}</td><td class="${c[1] ? 'ok' : 'ko'}">${c[1] ? 'Cumple' : 'No cumple'}</td><td><code>${esc(c[2])}</code></td></tr>`).join('')}
${noVerificable.map((c, i) => `<tr><td>${checks.length + i + 1}</td><td>${c[0]}</td><td class="pe">Pendiente</td><td>${c[1]}</td></tr>`).join('')}
</table>
<p>Comprobaciones estáticas: <span class="${ok ? 'ok' : 'ko'}">${checks.filter((c) => c[1]).length} de ${checks.length} cumplen</span> · ${noVerificable.length} pendientes fuera del alcance local.</p>
<h2>Archivo revisado</h2><pre>${esc(yml)}</pre>`;
writeFileSync(salida, html);
console.log(`checks=${checks.filter((c) => c[1]).length}/${checks.length} pendientes=${noVerificable.length}`);
process.exit(ok ? 0 : 1);
