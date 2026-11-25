// foto.cjs <db> <salida> [base]: huella por tabla, usando las columnas de la base de referencia
const fs=require('fs');const postgres=require('C:/Proyectos/Sigma/backend/node_modules/postgres');
const [,,db,out,ref]=process.argv;const base=ref?JSON.parse(fs.readFileSync(ref)):null;
(async()=>{const s=postgres({host:'localhost',port:5435,user:'qa',database:db,max:1});const r={};
const t=await s`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`;
for(const {relname} of t){const cols=(await s`select column_name c from information_schema.columns where table_schema='public' and table_name=${relname} order by column_name`).map(x=>x.c);
 const uso=base&&base[relname]?base[relname].cols.filter(c=>cols.includes(c)):cols;
 const ex=uso.map(c=>`coalesce("${c}"::text,'~')`).join(`||'|'||`)||`''`;
 const [h]=await s.unsafe(`select count(*)::int n, coalesce(sum(('x'||substr(md5(${ex}),1,15))::bit(60)::bigint::numeric),0)::text h from public."${relname}"`);
 r[relname]={cols,n:h.n,h:h.h,quitadas:base&&base[relname]?base[relname].cols.filter(c=>!cols.includes(c)):[]};}
fs.writeFileSync(out,JSON.stringify(r));
if(base){let ig=0;for(const k of Object.keys(base)){const a=base[k],b=r[k];if(!b){console.log('TABLA QUITADA',k,a.n);continue}if(a.n!==b.n||a.h!==b.h||b.quitadas.length)console.log('DIF',k,'filas',a.n,'->',b.n,a.h===b.h?'':'contenido',b.quitadas.join());else ig++}
console.log('iguales',ig,'de',Object.keys(base).length,'; nuevas:',Object.keys(r).filter(k=>!base[k]).map(k=>k+'('+r[k].n+')').join(' '))}
await s.end()})();
