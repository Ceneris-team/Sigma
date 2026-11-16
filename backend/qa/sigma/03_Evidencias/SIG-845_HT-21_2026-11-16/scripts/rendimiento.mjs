import { readFileSync, writeFileSync } from 'node:fs';
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs','utf8').match(/const password = '([^']+)'/)[1];
async function medir(base, ruta, n = 300) {
  const r = await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'minsur.admin@local.test',password:pass})});
  const ck=(r.headers.getSetCookie()).map(c=>c.split(';')[0]).join('; ');
  for (let i=0;i<30;i++) await fetch(base+ruta,{headers:{cookie:ck}}).then(x=>x.arrayBuffer());
  const t=[]; for (let i=0;i<n;i++){const a=performance.now(); const x=await fetch(base+ruta,{headers:{cookie:ck}}); await x.arrayBuffer(); t.push(performance.now()-a);}
  t.sort((a,b)=>a-b); return {mediana:t[Math.floor(n/2)], p95:t[Math.floor(n*0.95)]};
}
const out=[];
for (const ruta of ['/personal','/proyectos','/clientes']) {
  const rls = await medir('http://localhost:3011', ruta), sup = await medir('http://localhost:3012', ruta);
  const l=`${ruta}  | sigma_app (RLS): mediana ${rls.mediana.toFixed(1)} ms, p95 ${rls.p95.toFixed(1)} ms | superusuario: mediana ${sup.mediana.toFixed(1)} ms, p95 ${sup.p95.toFixed(1)} ms | diferencia de la mediana: ${(rls.mediana-sup.mediana).toFixed(1)} ms`;
  console.log(l); out.push(l);
}
writeFileSync('EV-HT21-10_rendimiento.txt', out.join('\n')+'\n(300 peticiones secuenciales por ruta y servidor, equipo local, datos pequeños: orientativo, no sustituye a k6)\n');
