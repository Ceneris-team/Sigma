import { readFileSync } from 'node:fs';
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs','utf8').match(/const password = '([^']+)'/)[1];
async function run(nombre, base) {
  const r = await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'qa.owner@local.test',password:pass})});
  const ck=(r.headers.getSetCookie()).map(c=>c.split(';')[0]).join('; ');
  const dn = async (extra={}, c=ck, ruta='/personal') => { const x=await fetch(base+ruta,{headers:{cookie:c,...extra}}); const t=await x.text(); return x.status+' '+[...new Set(t.match(/99988\d{3}/g)??[])].join(',')+(x.status>=400?' '+t.slice(0,90):''); };
  console.log(`[${nombre}] X-Programa=SM     -> ${await dn({'x-programa':'SM'})}`);
  console.log(`[${nombre}] X-Programa=MINSUR -> ${await dn({'x-programa':'MINSUR'})}`);
  console.log(`[${nombre}] sin header        -> ${await dn()}`);
  // cambiar-programa a MINSUR y leer sin header
  const cp = await fetch(base+'/auth/cambiar-programa',{method:'POST',headers:{cookie:ck,'content-type':'application/json'},body:JSON.stringify({codigo:'MINSUR'})});
  const ck2=(cp.headers.getSetCookie()).map(c=>c.split(';')[0]).join('; ') || ck;
  console.log(`[${nombre}] cambiar-programa MINSUR (${cp.status}) y luego /personal sin header -> ${await dn({}, ck2)}`);
  console.log(`[${nombre}] tras cambiar-programa + X-Programa=MINSUR -> ${await dn({'x-programa':'MINSUR'}, ck2)}`);
}
await run('sigma_app (RLS)  :3011', 'http://localhost:3011');
await run('superusuario     :3012', 'http://localhost:3012');
