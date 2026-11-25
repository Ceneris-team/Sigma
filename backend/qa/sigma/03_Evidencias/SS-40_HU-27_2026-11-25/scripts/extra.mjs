import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const r = await Promise.all(Array.from({ length: 25 }, (_, i) => fetch('http://localhost:3013/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.' + (60 + i) }, body: JSON.stringify({ email: 'qa.ss40.f@local.test', password: CLAVE }) }).then((x) => x.status)));
console.log('25 entradas correctas a la vez:', r.filter((x) => x === 200).length, 'OK');
