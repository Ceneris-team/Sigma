const postgres=require('C:/Proyectos/Sigma/backend/node_modules/postgres');const fs=require('fs');
const [,,a,b,f]=process.argv;const base=JSON.parse(fs.readFileSync(f));
(async()=>{const A=postgres({host:'localhost',port:5435,user:'qa',database:a,max:1}),B=postgres({host:'localhost',port:5435,user:'qa',database:b,max:1});
for(const t of ['gas_umbrales','organizaciones','programas','auditoria_acciones']){const cols=base[t].cols;const q=`select * from public."${t}"`;
 const x=new Map((await A.unsafe(q)).map(r=>[String(r.id),r])),y=new Map((await B.unsafe(q)).map(r=>[String(r.id),r]));let falt=0;const d={};
 for(const [k,r] of x){const s=y.get(k);if(!s){falt++;continue}for(const c of cols)if(JSON.stringify(r[c])!==JSON.stringify(s[c]))(d[c]??=[]).push(JSON.stringify(r[c])?.slice(0,60)+' -> '+JSON.stringify(s[c])?.slice(0,60))}
 console.log(t,'antes',x.size,'despues',y.size,'faltan',falt,'cambios',JSON.stringify(Object.fromEntries(Object.entries(d).map(([c,v])=>[c,v.length+' p.ej. '+v[0]]))));}
console.log(await B`select accion,count(*)::int n from auditoria_acciones group by 1 order by 2 desc limit 6`.then(r=>JSON.stringify(r)));
await A.end();await B.end()})();
