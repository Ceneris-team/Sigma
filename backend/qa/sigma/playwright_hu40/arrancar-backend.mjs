// SIG-657 · Arranca el backend de QA de HU-40 sin escribir credenciales en launch.json.
// - Base: la de backend/.env con el nombre cambiado a sigma_qa_hu40 (solo localhost).
// - Correo: buzón local (buzon-smtp.mjs, 127.0.0.1:2526, STARTTLS con certificado propio).
// - Claves de integración EMO y rebote: aleatorias, guardadas en QA_HU40_SALIDA/.secretos.json (fuera del repo).
// - Sin FCM ni REDIS_URL: push queda «omitido · push sin configurar» y la cola corre en línea.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(path.join(backend, 'package.json'));
const variables = require('dotenv').config({ path: path.join(backend, '.env'), processEnv: {}, quiet: true }).parsed;
const SALIDA = process.env.QA_HU40_SALIDA ?? 'C:/Users/COMERCIAL/qa-hu40';
mkdirSync(SALIDA, { recursive: true });

const db = new URL(variables.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(db.hostname)) throw new Error('HU-40: solo con PostgreSQL local.');
db.pathname = '/sigma_qa_hu40';
const secretos = {
  NOTIFICACIONES_EMO_SECRET: randomBytes(24).toString('hex'),
  NOTIFICACIONES_REBOTE_SECRET: randomBytes(24).toString('hex'),
};
writeFileSync(path.join(SALIDA, '.secretos.json'), JSON.stringify(secretos));

const env = { ...process.env, ...variables, ...secretos };
for (const k of ['FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL', 'FCM_PRIVATE_KEY', 'FCM_API_KEY', 'REDIS_URL']) delete env[k];
Object.assign(env, {
  DATABASE_URL: db.toString(),
  PORT: '3001',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '2526',
  SMTP_USER: 'notificaciones@sigma.test',
  SMTP_PASS: 'buzon-local',
  NODE_TLS_REJECT_UNAUTHORIZED: '0',
});
console.log('[qa-hu40] backend en :3001 con sigma_qa_hu40 y buzón 127.0.0.1:2526');
const hijo = spawn('npm', ['run', 'start'], { cwd: backend, env, stdio: 'inherit', shell: true });
hijo.on('exit', (c) => process.exit(c ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
