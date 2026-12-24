// CP-472: una clave nueva en el mismo archivo y en las mismas lineas exceptuadas debe detectarse.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
// Uso (raíz del repo): node backend/qa/sigma/scripts_ss26/qa-ss26-cp472-excepciones.mjs <repo> <carpeta temporal> <gitleaks 8.21.2>
const [,, repo, tmp, gl] = process.argv;
const rel = 'backend/scripts/verificar-accesos-rotacion.test.mjs';
let fallos = 0;
function probar(nombre, mutar, esperado) {
  const d = mkdtempSync(join(tmp, 'cp472-'));
  const git = (...a) => execFileSync('git', ['-c','user.name=qa','-c','user.email=qa@example.invalid','-c','core.autocrlf=false', ...a], { cwd: d, stdio: 'pipe' });
  mkdirSync(join(d, dirname(rel)), { recursive: true });
  for (const f of ['.gitleaks.toml', '.gitleaksignore']) copyFileSync(join(repo, f), join(d, f));
  const l = readFileSync(join(repo, rel), 'utf8').split(/\r?\n/);
  const claves = mutar(l);
  writeFileSync(join(d, rel), l.join('\n'));
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'control');
  const rep = join(d, 'r.json');
  const r = spawnSync(gl, ['git','--config','.gitleaks.toml','--redact','--exit-code','1','--no-banner','--report-path',rep,'.'], { cwd: d, encoding: 'utf8' });
  const h = JSON.parse(readFileSync(rep, 'utf8'));
  const fuga = claves.some(c => (r.stdout + r.stderr + JSON.stringify(h)).includes(c));
  const lineas = h.map(x => x.StartLine).sort((a, b) => a - b).join(',');
  const ok = lineas === esperado && r.status === (esperado ? 1 : 0) && !fuga;
  if (!ok) fallos++;
  console.log(`${ok ? 'PASA' : 'FALLA'}  CP-472 · ${nombre}\n      salida ${r.status} · lineas detectadas: ${lineas || 'ninguna'} (esperadas: ${esperado || 'ninguna'}) · clave visible en la salida: ${fuga ? 'SI' : 'no'}`);
}
const url = c => 'postgres' + `ql://sigma:${c}@db.interna.pe:5432/sigma`;
probar('archivo actual sin claves', () => [], '');
probar('claves nuevas en las lineas 8, 26 y 55 exceptuadas', l => [8, 26, 55].map(n => { const c = randomBytes(18).toString('hex'); l[n - 1] = `const x${n} = '${url(c)}';`; return c; }), '8,26,55');
probar('clave nueva en otra linea', l => { const c = randomBytes(18).toString('hex'); l[39] = `const y = '${url(c)}';`; return [c]; }, '40');
process.exit(fallos ? 1 : 0);
