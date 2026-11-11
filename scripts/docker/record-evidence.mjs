/** Consolida solo resultados verificados, sin contraseñas, tokens ni Match del escáner. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.env.HT30_REPORT_DIR || '.artifacts/ht30');
const read = name => JSON.parse(readFileSync(path.join(directory, name), 'utf8'));
const smoke = read('arranque-local.json');
const backend = read('secrets-sigma-backend-local.json');
const frontend = read('secrets-sigma-frontend-local.json');
assert.equal(smoke.passed, true);
assert.equal(backend.passed, true);
assert.equal(frontend.passed, true);
for (const result of [backend, frontend]) {
  const current = execFileSync('docker', ['image', 'inspect', '--format', '{{.Id}}', result.image], { encoding: 'utf8' }).trim();
  assert.equal(result.imageId, current, 'El escaneo debe corresponder a la imagen final');
}
const files = [
  '.dockerignore', 'compose.yaml', 'backend/Dockerfile', 'frontend/Dockerfile',
  'frontend/next.config.ts', '.github/workflows/containers.yml',
  'backend/docker/bootstrap-local.ts', 'backend/docker/runtime-env.cjs',
  'backend/docker/create-local-secrets.cjs', 'backend/docker/healthcheck.cjs',
  'backend/docker/drizzle.config.ts', 'scripts/docker/smoke.mjs',
  'scripts/docker/scan-images.mjs', 'scripts/docker/record-evidence.mjs',
];
const inCI = process.env.GITHUB_ACTIONS === 'true';
const report = {
  task: 'SIG-43 / HT-30', checkedAt: new Date().toISOString(),
  execution: inCI ? 'GitHub Actions' : 'Docker Desktop local',
  gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  runUrl: inCI ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
  acceptance: {
    ca1: inCI ? 'Imágenes construidas y verificadas en CI' : 'Construcción local aprobada; workflow configurado, ejecución remota por registrar',
    ca2: 'Arranque Compose y semilla verificados',
    ca3: 'Cero secretos detectados en filesystem y configuración de ambas imágenes',
  },
  smokeChecks: smoke.checks.length,
  seedCounts: smoke.seedCounts,
  images: [backend, frontend].map(r => ({ image: r.image, imageId: r.imageId, secretFindings: r.findingCount })),
  sourceFiles: files.map(file => ({ file, sha256: createHash('sha256').update(readFileSync(file)).digest('hex') })),
};
writeFileSync(path.join(directory, 'resumen-ht30.json'), JSON.stringify(report, null, 2));
console.log('Evidencias coherentes con las imágenes finales y los archivos verificados.');
