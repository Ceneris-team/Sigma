/** HT-30: escanea filesystem y configuración de las imágenes, sin publicar valores detectados. */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.env.HT30_REPORT_DIR || '.artifacts/ht30');
mkdirSync(directory, { recursive: true });
const images = process.argv.slice(2);
if (!images.length) images.push('sigma-backend:local', 'sigma-frontend:local');
let failed = false;
for (const image of images) {
  const basename = image.replace(/[^a-zA-Z0-9._-]/g, '-');
  const rawName = `raw-${basename}.json`;
  const rawPath = path.join(directory, rawName);
  const result = spawnSync('docker', [
    'run', '--rm',
    '--mount', 'type=bind,source=/var/run/docker.sock,target=/var/run/docker.sock',
    '--mount', `type=bind,source=${directory},target=/reports`,
    'aquasec/trivy:0.76.0', 'image',
    '--scanners', 'secret', '--image-config-scanners', 'secret',
    '--image-src', 'docker', '--exit-code', '1', '--timeout', '10m',
    '--skip-db-update', '--skip-java-db-update', '--format', 'json',
    '--output', `/reports/${rawName}`, image,
  ], { encoding: 'utf8', timeout: 660_000 });
  let scan;
  try {
    scan = JSON.parse(readFileSync(rawPath, 'utf8'));
  } catch {
    failed = true;
    writeFileSync(path.join(directory, `secrets-${basename}.json`), JSON.stringify({
      image, completed: false, exitCode: result.status,
      error: 'El escáner no generó un resultado válido; no se considera aprobado.',
    }, null, 2));
    console.error(`Escaneo incompleto: ${image}`);
    continue;
  } finally {
    try { unlinkSync(rawPath); } catch { /* El escáner puede fallar antes de escribir. */ }
  }
  const findings = (scan.Results || []).flatMap(r => (r.Secrets || []).map(s => ({
    target: r.Target, rule: s.RuleID, title: s.Title, severity: s.Severity,
    startLine: s.StartLine, endLine: s.EndLine,
  })));
  const imageId = execFileSync('docker', ['image', 'inspect', '--format', '{{.Id}}', image], { encoding: 'utf8' }).trim();
  const passed = result.status === 0 && findings.length === 0;
  writeFileSync(path.join(directory, `secrets-${basename}.json`), JSON.stringify({
    image, imageId, scanner: 'aquasec/trivy:0.76.0', scannedAt: new Date().toISOString(),
    scanners: ['filesystem:secret', 'image-config:secret'], completed: true,
    exitCode: result.status, findingCount: findings.length, passed, findings,
    limit: 'Sin secretos detectados por estas reglas; no es una prueba de ausencia absoluta de secretos.',
  }, null, 2));
  console.log(`${image}: ${passed ? 'APROBADO' : 'FALLIDO'} (${findings.length} hallazgos; filesystem y configuración)`);
  if (!passed) failed = true;
}
if (failed) process.exitCode = 1;
