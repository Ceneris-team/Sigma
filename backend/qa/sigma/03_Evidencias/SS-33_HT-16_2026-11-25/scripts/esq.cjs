const postgres=require('C:/Proyectos/Sigma/backend/node_modules/postgres');
const Q=`select 'col '||table_name||'.'||column_name||' '||udt_name||' null='||is_nullable||' def='||coalesce(column_default,'') x from information_schema.columns where table_schema='public'
union all select 'con '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace and contype<>'n'
union all select 'idx '||indexdef from pg_indexes where schemaname='public'
union all select 'trg '||tgrelid::regclass||' '||tgname from pg_trigger where not tgisinternal
union all select 'pol '||tablename||' '||policyname||' '||coalesce(qual,'') from pg_policies where schemaname='public'
union all select 'fun '||proname||' '||md5(prosrc) from pg_proc where pronamespace='public'::regnamespace
union all select 'enu '||t.typname||' '||e.enumlabel from pg_enum e join pg_type t on t.oid=e.enumtypid`;
(async()=>{const L={};for(const d of process.argv.slice(2)){const s=postgres({host:'localhost',port:5435,user:'qa',database:d,max:1});L[d]=new Set((await s.unsafe(Q)).map(r=>r.x));await s.end()}
const [a,b]=process.argv.slice(2);console.log(a,L[a].size,b,L[b].size);for(const [p,q] of [[a,b],[b,a]]){const r=[...L[p]].filter(x=>!L[q].has(x)).sort();console.log('solo en',p,r.length);r.slice(0,40).forEach(x=>console.log('   ',x.slice(0,170)))}})();
