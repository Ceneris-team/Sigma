const { randomBytes } = require('node:crypto');
const { mkdirSync, openSync, writeFileSync, closeSync } = require('node:fs');

if (process.env.SIGMA_GENERATE_LOCAL_SECRETS !== 'true') {
  throw new Error('La generación automática de credenciales es solo para Compose local.');
}
mkdirSync('/run/sigma-secrets', { recursive: true, mode: 0o700 });
for (const name of ['postgres-password', 'jwt-secret', 'demo-password']) {
  let descriptor;
  try {
    descriptor = openSync(`/run/sigma-secrets/${name}`, 'wx', 0o400);
    writeFileSync(descriptor, randomBytes(36).toString('base64url'));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}
console.log('Credenciales locales disponibles; no se muestran ni se regeneran al reiniciar.');
