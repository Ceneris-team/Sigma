import re,collections,io,json
L=io.open('logs/sentencias.log',encoding='utf8',errors='replace').read().splitlines()
ctx={};pend={};out=collections.Counter();sin=0;total=0
T={'a22a0000-0000-4000-a000-00000000000a':'A','b22b0000-0000-4000-b000-00000000000b':'B','':'vacío'}
for l in L:
    m=re.match(r'.*?\[(\d+)\] (LOG|DETAIL):  (.*)',l)
    if not m: continue
    pid,k,txt=m.groups()
    if k=='LOG':
        mm=re.match(r'(?:statement|execute [^:]*): (.*)',txt)
        if not mm: continue
        q=mm.group(1);pend[pid]=q
        if 'set_config' in q: ctx[pid]=None
        continue
    q=pend.get(pid,'')
    p=dict(re.findall(r"\$(\d+) = '([^']*)'",txt))
    if 'set_config' in q: ctx[pid]=(T.get(p.get('1'),'otro'),p.get('2')); continue
for l in L:
    pass
# segunda pasada: consultas de negocio con su contexto vigente
ctx={};last=None
for l in L:
    m=re.match(r'.*?\[(\d+)\] (LOG|DETAIL):  (.*)',l)
    if not m: continue
    pid,k,txt=m.groups()
    if k=='LOG':
        mm=re.match(r'(?:statement|execute [^:]*): (.*)',txt)
        if not mm: continue
        q=mm.group(1)
        pend[pid]=q
        if 'set_config' not in q:
            t=re.search(r'from "(clientes|proyectos|equipos)"',q)
            if t:
                total+=1;c=ctx.get(pid)
                out[(t.group(1),c[0] if c else 'SIN set_config',c[1] if c else '-')]+=1
        continue
    q=pend.get(pid,'')
    if 'set_config' in q:
        p=dict(re.findall(r"\$(\d+) = '([^']*)'",txt)); ctx[pid]=(T.get(p.get('1'),'otro'),p.get('2'))
res={f'{a} con tenant {b} y rol {c}':n for (a,b,c),n in sorted(out.items())}
print(json.dumps(res,ensure_ascii=False,indent=1)); print('consultas de negocio',total)
io.open('ctx_resultado.json','w',encoding='utf8').write(json.dumps(res,ensure_ascii=False,indent=1))
