const { readFileSync } = require('node:fs');
const { spawn } = require('node:child_process');

function readSecret(file) {
  const value = readFileSync(file, 'utf8').trim();
  if (!value) throw new Error('Archivo de secreto vacío.');
  return value;
}
if (process.env.JWT_SECRET_FILE) {
  process.env.JWT_SECRET = readSecret(process.env.JWT_SECRET_FILE);
}
if (process.env.SIGMA_LOCAL_DEMO === 'true') {
  const password = readSecret('/run/sigma-secrets/postgres-password');
  // Destino fijo: esta composición nunca utiliza la BD real ni un .env del host.
  process.env.DATABASE_URL = `postgresql://sigma:${encodeURIComponent(password)}@postgres:5432/sigma_local`;
}
const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('Falta el proceso a ejecutar.');
const child = spawn(command, args, { stdio: 'inherit', env: process.env });
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => child.kill(signal));
}
child.on('error', () => { console.error('No se pudo iniciar el proceso del contenedor.'); process.exit(1); });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
