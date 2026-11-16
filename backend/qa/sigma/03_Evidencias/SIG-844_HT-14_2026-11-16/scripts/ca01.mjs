import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync('C:/Proyectos/Sigma/backend/src/db/tenant-manifest.ts', 'utf8');
function bloque(nombre) {
  const i = src.indexOf(`export const ${nombre}`);
  const ini = src.indexOf('[', i), fin = src.indexOf('] as const', ini);
  const cuerpo = src.slice(ini + 1, fin).split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  return [...cuerpo.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
}
const negocio = bloque('TABLAS_NEGOCIO');
const post = bloque('TABLAS_TENANT_POSTERIORES_A_0117');
const todas = [...negocio, ...post];
const dup = todas.filter((x, i) => todas.indexOf(x) !== i);
console.log(JSON.stringify({ TABLAS_NEGOCIO: negocio.length, POSTERIORES_A_0117: post.length, suma: todas.length, duplicadas: dup }));
writeFileSync(new URL('./manifest_tablas.json', import.meta.url), JSON.stringify(todas));
