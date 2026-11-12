/* Dibuja cada objeto visual con el aspecto por defecto de Power BI. Todo en SVG/HTML vectorial. */
const C={az:'#118DFF',ma:'#12239E',na:'#E66C37',mo:'#6B007B',ro:'#E044A7',vi:'#744EC2',am:'#D9B300',rj:'#D64550',tx:'#252423',gr:'#605E5C',gl:'#E1DFDD',vd:'#107C10',cl:'#8FC9FF'};
const SB='font-family="Segoe UI Semibold,Segoe UI"';
const f1=(v,d=1)=>v.toFixed(d).replace('.',',');
const svg=(w,h,s)=>`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;font-family:'Segoe UI',sans-serif">${s}</svg>`;
const txt=(x,y,t,o={})=>`<text x="${x}" y="${y}" font-size="${o.s||10.5}" fill="${o.c||C.gr}" text-anchor="${o.a||'start'}" ${o.b?SB:''}>${t}</text>`;
const ley=(items,titulo)=>`<div class="ley">${titulo?`<b>${titulo}</b>`:''}${items.map(([n,c])=>`<span><i style="background:${c}"></i>${n}</span>`).join('')}</div>`;

function marco(w,h,max,o={}){
  const l=o.l??32,r=o.r??10,t=o.t??8,b=o.b??20,min=o.min??0,X0=l,X1=w-r,Y0=t,Y1=h-b;
  const y=v=>Y1-(v-min)/(max-min)*(Y1-Y0);let s='';
  const n=o.n??4;
  for(let i=0;i<=n;i++){const v=min+(max-min)*i/n,yy=y(v);
    s+=`<line x1="${X0}" x2="${X1}" y1="${yy}" y2="${yy}" stroke="${C.gl}" stroke-dasharray="1 2"/>`+txt(X0-5,yy+3.5,o.fmt?o.fmt(v):Math.round(v),{a:'end',s:9.5});}
  return {X0,X1,Y0,Y1,y,s};
}

function columnas(w,h,{cats,series,max,apilado=false,total=false,etq=true,linea}){
  const m=marco(w,h,max);let s=m.s;const banda=(m.X1-m.X0)/cats.length,bw=banda*(apilado?.56:.74);
  cats.forEach((c,i)=>{
    const cx=m.X0+banda*(i+.5);s+=txt(cx,h-6,c,{a:'middle'});
    if(apilado){let base=0;series.forEach(se=>{const v=se.v[i],y1=m.y(base),y2=m.y(base+v);
        s+=`<rect x="${cx-bw/2}" y="${y2}" width="${bw}" height="${y1-y2}" fill="${se.c}"/>`;
        if(etq&&y1-y2>14)s+=txt(cx,(y1+y2)/2+3.5,v,{a:'middle',c:'#fff'});base+=v;});
      if(total)s+=txt(cx,m.y(base)-4,base,{a:'middle',c:C.tx,b:1});
    }else{const w1=bw/series.length;series.forEach((se,k)=>{const v=se.v[i],x=cx-bw/2+k*w1,yy=m.y(v);
        s+=`<rect x="${x}" y="${yy}" width="${w1-1.5}" height="${m.Y1-yy}" fill="${se.c}"/>`;
        if(etq)s+=linea?txt(x+(w1-1.5)/2,m.Y1-8,v,{a:'middle',c:'#fff',b:1}):txt(x+(w1-1.5)/2,yy-3,v,{a:'middle',c:C.tx});});}
  });
  if(linea){const pts=linea.v.map((v,i)=>[m.X0+banda*(i+.5),m.y(v)]);
    s+=`<polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${linea.c}" stroke-width="2"/>`;
    pts.forEach((p,i)=>{s+=`<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${linea.c}"/>`+`<text x="${p[0]}" y="${p[1]-7}" font-size="10.5" text-anchor="middle" fill="${C.tx}" stroke="#fff" stroke-width="3" paint-order="stroke" ${SB}>${linea.v[i]}</text>`;});}
  return svg(w,h,s);
}

function barras(w,h,{cats,series,max,l=118,fmt=v=>v}){
  let s='';const r=34,t=4,X0=l,X1=w-r,banda=(h-t-4)/cats.length,bw=banda*.68,k=(X1-X0)/max;
  for(let i=0;i<=4;i++){const x=X0+(X1-X0)*i/4;s+=`<line x1="${x}" x2="${x}" y1="${t}" y2="${h-4}" stroke="${C.gl}" stroke-dasharray="1 2"/>`;}
  cats.forEach((c,i)=>{const cy=t+banda*(i+.5),h1=bw/series.length;s+=txt(l-7,cy+3.5,c,{a:'end'});
    series.forEach((se,j)=>{const v=se.v[i],y=cy-bw/2+j*h1;
      s+=`<rect x="${X0}" y="${y}" width="${v*k}" height="${h1-1.5}" fill="${se.c}"/>`+txt(X0+v*k+4,y+h1/2+3,fmt(v),{c:C.tx});});});
  return svg(w,h,s);
}

function barras100(w,h,{cats,series}){
  let s='';const l=84,r=24,t=6,X0=l,X1=w-r,banda=(h-t-18)/cats.length,bw=banda*.56,k=X1-X0;
  [0,.25,.5,.75,1].forEach(p=>{const x=X0+k*p;s+=`<line x1="${x}" x2="${x}" y1="${t}" y2="${h-18}" stroke="${C.gl}" stroke-dasharray="1 2"/>`+txt(x,h-5,(p*100)+' %',{a:'middle',s:9.5});});
  cats.forEach((c,i)=>{const cy=t+banda*(i+.5),tot=series.reduce((a,se)=>a+se.v[i],0);let x=X0;s+=txt(l-7,cy+3.5,c,{a:'end'});
    series.forEach(se=>{const w1=se.v[i]/tot*k;s+=`<rect x="${x}" y="${cy-bw/2}" width="${w1-1}" height="${bw}" fill="${se.c}"/>`+txt(x+w1/2,cy+3.5,f1(se.v[i]/tot*100)+' %',{a:'middle',c:'#fff'});x+=w1;});});
  return svg(w,h,s);
}

function lineas(w,h,{cats,series,min,max,banda,fmt,dec=1}){
  const m=marco(w,h,max,{min,fmt,l:36});let s=m.s;const x=i=>m.X0+(m.X1-m.X0)*(i+.5)/cats.length;
  if(banda)s+=`<polygon points="${banda.a.map((v,i)=>x(i)+','+m.y(v)).join(' ')} ${banda.b.map((v,i)=>x(i)+','+m.y(v)).reverse().join(' ')}" fill="${banda.c}" opacity=".16"/>`;
  cats.forEach((c,i)=>s+=txt(x(i),h-6,c,{a:'middle'}));
  series.forEach(se=>{s+=`<polyline points="${se.v.map((v,i)=>x(i)+','+m.y(v)).join(' ')}" fill="none" stroke="${se.c}" stroke-width="2"/>`;
    se.v.forEach((v,i)=>{s+=`<circle cx="${x(i)}" cy="${m.y(v)}" r="3" fill="${se.c}"/>`;if(se.etq!==false)s+=txt(x(i),m.y(v)-7,dec?f1(v,dec):v,{a:'middle',c:C.tx});});});
  return svg(w,h,s);
}

function areaApilada(w,h,{cats,series,max}){
  const m=marco(w,h,max,{l:30});let s=m.s;const x=i=>m.X0+(m.X1-m.X0)*i/(cats.length-1);let base=cats.map(()=>0);
  series.forEach(se=>{const top=base.map((b,i)=>b+se.v[i]);
    s+=`<polygon points="${top.map((v,i)=>x(i)+','+m.y(v)).join(' ')} ${base.map((v,i)=>x(i)+','+m.y(v)).reverse().join(' ')}" fill="${se.c}" opacity=".42"/>`;
    s+=`<polyline points="${top.map((v,i)=>x(i)+','+m.y(v)).join(' ')}" fill="none" stroke="${se.c}" stroke-width="2"/>`;base=top;});
  cats.forEach((c,i)=>s+=txt(x(i),h-6,c,{a:i==0?'start':i==cats.length-1?'end':'middle'})+txt(x(i),m.y(base[i])-5,base[i],{a:i==0?'start':i==cats.length-1?'end':'middle',c:C.tx,b:1}));
  return svg(w,h,s);
}

function anillo(w,h,{partes,centro,sub}){
  const cx=w*.5,cy=h*.5,R=Math.min(w*.26,h*.38),r=R*.62,tot=partes.reduce((a,p)=>a+p.v,0);let a=-Math.PI/2,s='';
  partes.forEach(p=>{const b=a+p.v/tot*2*Math.PI,g=b-a>Math.PI?1:0,pt=(rad,an)=>`${cx+rad*Math.cos(an)} ${cy+rad*Math.sin(an)}`;
    s+=`<path d="M${pt(R,a)}A${R} ${R} 0 ${g} 1 ${pt(R,b)}L${pt(r,b)}A${r} ${r} 0 ${g} 0 ${pt(r,a)}Z" fill="${p.c}" stroke="#fff" stroke-width="1.5"/>`;
    const m=(a+b)/2,ex=cx+(R+13)*Math.cos(m),ey=cy+(R+13)*Math.sin(m);
    s+=txt(ex,ey-2,p.n,{a:Math.cos(m)>0?'start':'end',c:C.tx})+txt(ex,ey+10,`${p.v} (${f1(p.v/tot*100)} %)`,{a:Math.cos(m)>0?'start':'end'});a=b;});
  s+=txt(cx,cy+5,centro,{a:'middle',s:22,c:C.tx,b:1})+txt(cx,cy+19,sub,{a:'middle',s:9.5});
  return svg(w,h,s);
}

function medidor(w,h,{v,min,max,obj,fmt,fmtV}){
  const cx=w/2,cy=h*.7,R=Math.min(w*.36,h*.58),r=R*.68,ang=x=>Math.PI*(1-(x-min)/(max-min));
  const p=(rad,a)=>`${cx+rad*Math.cos(a)} ${cy-rad*Math.sin(a)}`;
  const arco=(a,b,c)=>`<path d="M${p(R,a)}A${R} ${R} 0 0 1 ${p(R,b)}L${p(r,b)}A${r} ${r} 0 0 0 ${p(r,a)}Z" fill="${c}"/>`;
  const o=ang(obj);let s=arco(Math.PI,0,'#E6E6E6')+arco(Math.PI,ang(v),C.az);
  s+=`<line x1="${cx+(r-3)*Math.cos(o)}" y1="${cy-(r-3)*Math.sin(o)}" x2="${cx+(R+5)*Math.cos(o)}" y2="${cy-(R+5)*Math.sin(o)}" stroke="${C.tx}" stroke-width="2"/>`;
  s+=txt(cx,cy+30,'Objetivo '+fmt(obj),{a:'middle',c:C.tx});
  s+=txt(cx,cy-6,(fmtV||fmt)(v),{a:'middle',s:26,c:C.tx,b:1})+txt(cx-(R+r)/2,cy+14,fmt(min),{a:'middle'})+txt(cx+(R+r)/2,cy+14,fmt(max),{a:'middle'});
  return svg(w,h,s);
}

function cascada(w,h,{pasos,max,min}){
  const m=marco(w,h,max,{min});let s=m.s;const banda=(m.X1-m.X0)/pasos.length,bw=banda*.62;let ac=0;
  pasos.forEach((p,i)=>{const cx=m.X0+banda*(i+.5);let a,b,c;
    if(p.t){a=min;b=p.v;c=C.na;ac=p.v;}else{a=ac;b=ac+p.v;ac=b;c=p.v>0?C.az:C.ma;}
    const yt=m.y(Math.max(a,b)),yb=m.y(Math.min(a,b));
    s+=`<rect x="${cx-bw/2}" y="${yt}" width="${bw}" height="${yb-yt}" fill="${c}"/>`;
    s+=txt(cx,yt-4,(p.t?'':p.v>0?'+':'−')+Math.abs(p.v),{a:'middle',c:C.tx,b:1})+txt(cx,h-6,p.n,{a:'middle'});
    if(i<pasos.length-1)s+=`<line x1="${cx+bw/2}" x2="${cx+banda-bw/2}" y1="${m.y(ac)}" y2="${m.y(ac)}" stroke="${C.gr}" stroke-dasharray="2 2"/>`;});
  return svg(w,h,s);
}

function burbujas(w,h,{pts,xr,yr}){
  const m=marco(w,h,yr[1],{min:yr[0],l:44,b:34,r:26,t:24,n:3,fmt:v=>f1(v,0)+' %'});let s=m.s+txt(10,12,'% de EMO validados');
  const x=v=>m.X0+(v-xr[0])/(xr[1]-xr[0])*(m.X1-m.X0);
  for(let i=0;i<=4;i++){const v=xr[0]+(xr[1]-xr[0])*i/4;s+=txt(x(v),m.Y1+14,f1(v,0)+' %',{a:'middle',s:9.5});}
  s+=txt((m.X0+m.X1)/2,h-4,'% del padrón con EMO al día',{a:'middle'});
  pts.forEach(p=>{const r=Math.sqrt(p.n)*1.5,cx=x(p.x),cy=m.y(p.y);
    s+=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${p.c}" fill-opacity=".72" stroke="#fff"/>`+txt(cx+(p.ax??r+4)*(p.ax<0?1:1),cy+3.5+(p.ay||0),p.n0,{c:C.tx,a:p.a||'start'});});
  return svg(w,h,s);
}

function histograma(w,h,{cats,v,max}){
  const m=marco(w,h,max,{l:26});let s=m.s;const b=(m.X1-m.X0)/cats.length;
  cats.forEach((c,i)=>{const y=m.y(v[i]);s+=`<rect x="${m.X0+i*b+.5}" y="${y}" width="${b-1}" height="${m.Y1-y}" fill="${C.az}"/>`+txt(m.X0+i*b+b/2,y-3,v[i],{a:'middle',c:C.tx})+txt(m.X0+i*b+b/2,h-6,c,{a:'middle',s:9.5});});
  return svg(w,h,s);
}

const chispa=(v,w=86,h=20,c=C.az)=>{const a=Math.min(...v),b=Math.max(...v),x=i=>2+i*(w-4)/(v.length-1),y=q=>h-3-(q-a)/((b-a)||1)*(h-6);
  return `<svg width="${w}" height="${h}" style="vertical-align:middle"><polyline points="${v.map((q,i)=>x(i)+','+y(q)).join(' ')}" fill="none" stroke="${c}" stroke-width="1.6"/><circle cx="${x(v.length-1)}" cy="${y(v[v.length-1])}" r="2.4" fill="${c}"/></svg>`;};

/* Objetos del informe aprobado: se conservan las cifras del brochure. */
function arbol(w,h){
  const BW=Math.round((w-90)/5.2),paso=(w-24-BW-22)/3,cols=[0,1,2,3].map(i=>12+i*paso),tit=['EMO','Sede','Tipo de EMO','Grupo etario'],k=(h-30)/232;
  const yy=v=>30+v*k;
  const n=[{id:'r',c:0,y:96,l:'Total',v:96,m:96,s:1},{id:'a',c:1,y:54,l:'Planta Norte',v:54,m:54,s:1,p:'r'},{id:'b',c:1,y:138,l:'Planta Sur',v:42,m:54,p:'r'},
    {id:'c',c:2,y:24,l:'Periódico',v:36,m:36,s:1,p:'a'},{id:'d',c:2,y:102,l:'Ingreso',v:11,m:36,p:'a'},{id:'e',c:2,y:180,l:'Retiro',v:7,m:36,p:'a'},
    {id:'f',c:3,y:24,l:'35-49',v:15,m:15,s:1,p:'c'},{id:'g',c:3,y:102,l:'50+',v:11,m:15,p:'c'},{id:'h',c:3,y:180,l:'18-34',v:10,m:15,p:'c'}];
  const by=Object.fromEntries(n.map(o=>[o.id,o]));let s='';
  tit.forEach((t,i)=>{s+=txt(cols[i],16,t,{s:11.5,c:C.tx,b:1})+(i?txt(cols[i]+BW,16,'×',{a:'end',s:12}):'')+`<line x1="${cols[i]}" x2="${cols[i]+BW}" y1="23" y2="23" stroke="#D2D0CE"/>`;});
  n.filter(o=>o.p).forEach(o=>{const p=by[o.p],x1=cols[p.c]+BW+3,y1=yy(p.y)+15,x2=cols[o.c]-3,y2=yy(o.y)+15,mx=(x1+x2)/2;
    s+=`<path d="M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}" fill="none" stroke="${o.s?C.az:'#C8C6C4'}" stroke-width="${o.s?1.6:1}"/>`;});
  n.forEach(o=>{const x=cols[o.c],Y=yy(o.y);s+=txt(x,Y+6,o.l,{s:11,c:C.tx,b:o.s})+txt(x+BW,Y+6,o.v,{s:11,a:'end'});
    s+=`<rect x="${x}" y="${Y+11}" width="${BW}" height="9" fill="#EDEBE9"/><rect x="${x}" y="${Y+11}" width="${BW*o.v/o.m}" height="9" fill="${o.s?C.az:C.cl}"/>`;
    if(o.c===3)s+=`<circle cx="${x+BW+11}" cy="${Y+15}" r="6.5" fill="#fff" stroke="#8A8886"/><path d="M${x+BW+8} ${Y+15}h6M${x+BW+11} ${Y+12}v6" stroke="${C.gr}"/>`;});
  return svg(w,h,s);
}

function cintas(w,h){
  const per=['Jul','Ago','Set','Oct'],d={'Periódico':[30,52,58,64],'Ingreso':[36,18,11,20],'Retiro':[8,14,16,12]},col={'Periódico':C.az,'Ingreso':C.ma,'Retiro':C.na};
  const H=h-26,BW=Math.min(64,w/8),gap=(w-14-BW*4)/3,k=H/100,x=i=>7+i*(BW+gap);
  const pos=per.map((_,i)=>{const o=Object.keys(d).map(a=>[a,d[a][i]]).sort((a,b)=>b[1]-a[1]),tot=o.reduce((s,e)=>s+e[1],0);let y=2+H-tot*k-4,r={};o.forEach(([a,v])=>{r[a]={y,h:v*k-2,v};y+=v*k+2;});return r;});
  let s='';
  Object.keys(d).forEach(a=>{for(let i=0;i<3;i++){const A=pos[i][a],B=pos[i+1][a],x1=x(i)+BW,x2=x(i+1),m=(x1+x2)/2;
    s+=`<path d="M${x1} ${A.y}C${m} ${A.y} ${m} ${B.y} ${x2} ${B.y}L${x2} ${B.y+B.h}C${m} ${B.y+B.h} ${m} ${A.y+A.h} ${x1} ${A.y+A.h}Z" fill="${col[a]}" opacity=".32"/>`;}});
  Object.keys(d).forEach(a=>per.forEach((_,i)=>{const R=pos[i][a];s+=`<rect x="${x(i)}" y="${R.y}" width="${BW}" height="${R.h}" fill="${col[a]}"/>`+txt(x(i)+BW/2,R.y+R.h/2+3.5,R.v,{a:'middle',c:'#fff'});}));
  per.forEach((t,i)=>s+=txt(x(i)+BW/2,h-6,t,{a:'middle'}));
  return svg(w,h,s);
}

function treemap(W,H){
  const g=2,caja=(x,y,w,h,c,t,v,cab,una)=>`<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${c};color:#fff;padding:${cab?19:3}px 4px 2px;font-size:10.5px;line-height:1.25;overflow:hidden;white-space:nowrap">${cab?`<span style="position:absolute;left:4px;top:3px;font-family:'Segoe UI Semibold','Segoe UI';font-size:11.5px">${cab}</span>`:''}${t}${una?' · ':'<br>'}${v}</div>`;
  const a=W*64/96-g/2,bx=a+g,bw=W-bx,ih=(H-g)*20/32,rh=H-g-ih,w1=(a-g)*26/64,x2=w1+g,w2=a-x2,h2=(H-g)*20/38,mw=(bw-g)/2,t1=(ih-g)*8/20,ry=ih+g,t2=Math.max((rh-g)*5/12,36);
  return `<div style="position:relative;margin:0 10px;width:${W}px;height:${H}px">`+caja(0,0,w1,H,C.az,'35-49',26,'Periódico')+caja(x2,0,w2,h2,C.az,'50+',20)+caja(x2,h2+g,w2,H-g-h2,C.az,'18-34',18)+caja(bx,0,bw,t1,C.ma,'35-49',8,'Ingreso')+caja(bx,t1+g,mw,ih-t1-g,C.ma,'18-34',6)+caja(bx+mw+g,t1+g,mw,ih-t1-g,C.ma,'50+',6)+caja(bx,ry,bw,t2,C.na,'35-49',5,'Retiro',1)+caja(bx,ry+t2+g,mw,rh-t2-g,C.na,'50+',4)+caja(bx+mw+g,ry+t2+g,mw,rh-t2-g,C.na,'18-34',3)+'</div>';
}

function embudo(w,h){
  const f=[['Recibidos',101],['Formato<br>válido',99],['Importados',96],['Validados',88]],alto=(h-30)/4;
  return `<div style="padding:4px 10px">`+f.map(([t,v])=>`<div style="display:flex;align-items:center;height:${alto}px;font-size:11px;color:${C.gr}"><div style="width:62px;line-height:1.15">${t}</div><div style="flex:1;display:flex;justify-content:center"><div style="width:${(v/101*100).toFixed(1)}%;height:${alto-8}px;background:${C.az};color:#fff;display:flex;align-items:center;justify-content:center;font-family:'Segoe UI Semibold','Segoe UI'">${v}</div></div></div>`).join('')+`<div style="text-align:center;font-size:11px;color:${C.gr};margin-top:2px">87,1 % de lo recibido quedó validado</div></div>`;
}

const calor=v=>`background:rgba(17,141,255,${(.05+.55*Math.min(v,36)/36).toFixed(2)})`;
const barraTd=(v,m,c='116,78,194')=>`background:linear-gradient(90deg,rgba(${c},.28) ${v/m*100}%,transparent ${v/m*100}%)`;
const sem=ok=>ok?'<span class="sem" style="background:#107C10"></span>':'<span class="tri"></span>';
function matrizResumen(){
  const fil=[['g','Planta Norte',36,11,7,54,48,'90,7'],['h','Día',25,8,5,38,34,'92,1'],['h','Noche',11,3,2,16,14,'87,5'],['g','Planta Sur',28,9,5,42,36,'92,9'],['h','Día',20,6,4,30,26,'93,3'],['h','Noche',8,3,1,12,10,'91,7'],['tot','Total',64,20,12,96,84,'91,7']];
  let s='<table class="mx"><thead><tr><th style="width:118px">Sede / Turno</th><th>Periódico</th><th>Ingreso</th><th>Retiro</th><th>Total</th><th style="width:74px">Con exposición</th><th style="width:78px">% validado</th></tr></thead><tbody>';
  fil.forEach(([c,t,p,i,r,to,ex,pc])=>{const tot=c==='tot',val=parseFloat(pc.replace(',','.'));
    s+=`<tr class="${c}"><td>${c==='g'?'<span class="exp"></span>':''}${t}</td>`+[p,i,r].map(v=>`<td style="${tot?'':calor(v)}">${v}</td>`).join('')+`<td>${to}</td><td style="${tot?'':barraTd(ex,54)}">${ex}</td><td>${pc} %${sem(val>=90)}</td></tr>`;});
  return s+'</tbody></table>';
}
function tabla(cab,filas,anchos=[]){
  return `<table class="mx"><thead><tr>${cab.map((c,i)=>`<th ${anchos[i]?`style="width:${anchos[i]}px"`:''}>${c}</th>`).join('')}</tr></thead><tbody>${filas.map(f=>`<tr class="${f.c||''}">${(f.d||f).map(d=>typeof d==='object'?`<td style="${d.s}">${d.t}</td>`:`<td>${d}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
const kpi=(t,n,obj,ok,serie)=>{const c=ok?C.az:'#D13438',max=Math.max(...serie),x=i=>i*200/(serie.length-1),y=v=>46-(v/max)*30,p=serie.map((v,i)=>x(i)+','+y(v)).join(' ');
  return (w,h)=>`<div class="kpi" style="height:${h}px"><svg width="100%" height="44" viewBox="0 0 200 48" preserveAspectRatio="none"><polygon points="0,48 ${p} 200,48" fill="${c}" opacity=".13"/></svg><div class="e">${t}</div><div class="n">${n}</div><div class="o" style="color:${ok?C.vd:'#A4262C'}">${ok?'✓':'!'} Objetivo: ${obj}</div></div>`;};
const tarjeta=(n,e,u='')=>(w,h)=>`<div class="tar" style="height:${h}px"><div class="n">${n}${u?` <span style="font-size:15px">${u}</span>`:''}</div><div class="e">${e}</div></div>`;

/* Sección B: gráficos que Power BI no trae de forma nativa. */
function cajaBigotes(w,h){
  const f=[['Planta Norte',11.6,13.6,14.4,15.2,17.0],['Planta Sur',11.4,13.4,14.2,15.0,16.7]],min=11,max=18,l=84,X=v=>l+(v-min)/(max-min)*(w-l-16);let s='';
  for(let v=min;v<=max;v++){s+=`<line x1="${X(v)}" x2="${X(v)}" y1="6" y2="${h-22}" stroke="${C.gl}" stroke-dasharray="1 2"/>`+txt(X(v),h-8,v,{a:'middle',s:9.5});}
  f.forEach(([n,a,q1,m,q3,b],i)=>{const y=(i+.5)*(h-26)/2+4;s+=txt(l-8,y+3.5,n,{a:'end'})+`<line x1="${X(a)}" x2="${X(b)}" y1="${y}" y2="${y}" stroke="${C.gr}"/><line x1="${X(a)}" x2="${X(a)}" y1="${y-8}" y2="${y+8}" stroke="${C.gr}"/><line x1="${X(b)}" x2="${X(b)}" y1="${y-8}" y2="${y+8}" stroke="${C.gr}"/><rect x="${X(q1)}" y="${y-17}" width="${X(q3)-X(q1)}" height="34" fill="${C.az}" fill-opacity=".3" stroke="${C.az}"/><line x1="${X(m)}" x2="${X(m)}" y1="${y-17}" y2="${y+17}" stroke="${C.ma}" stroke-width="2.5"/>`+txt(X(m),y-22,f1(m),{a:'middle',c:C.tx,b:1});});
  return svg(w,h,s);
}
function sankey(w,h){
  const iz=[['Apto',50,C.az],['Con restricciones',10,C.am]],de=[['Apto',49,C.az],['Con restricciones',11,C.am]],f=[[0,0,44],[0,1,6],[1,0,5],[1,1,5]];
  const k=(h-46)/60,xL=108,xR=w-112,bw=13,yI=[6],yD=[6];yI[1]=yI[0]+50*k+22;yD[1]=yD[0]+49*k+22;let s='',oI=[0,0],oD=[0,0];
  f.forEach(([a,b,v])=>{const y1=yI[a]+oI[a],y2=yD[b]+oD[b],t=v*k,m=(xL+bw+xR)/2;oI[a]+=t;oD[b]+=t;
    s+=`<path d="M${xL+bw} ${y1}C${m} ${y1} ${m} ${y2} ${xR} ${y2}L${xR} ${y2+t}C${m} ${y2+t} ${m} ${y1+t} ${xL+bw} ${y1+t}Z" fill="${iz[a][2]}" opacity=".3"/>`+txt(m,(y1+y2+t)/2+3.5,v,{a:'middle',c:C.tx,b:1});});
  iz.forEach(([n,v,c],i)=>s+=`<rect x="${xL}" y="${yI[i]}" width="${bw}" height="${v*k}" fill="${c}"/>`+txt(xL-6,yI[i]+v*k/2+3.5,`${n} ${v}`,{a:'end',c:C.tx}));
  de.forEach(([n,v,c],i)=>s+=`<rect x="${xR}" y="${yD[i]}" width="${bw}" height="${v*k}" fill="${c}"/>`+txt(xR+bw+6,yD[i]+v*k/2+3.5,`${n} ${v}`,{c:C.tx}));
  return svg(w,h,s);
}
function calendario(w,h){
  const meses=[['Nov',2026,10,31],['Dic',2026,11,44],['Ene',2027,0,38],['Feb',2027,1,52],['Mar',2027,2,29],['Abr',2027,3,41]];
  let sem=1;const rnd=()=>(sem=(sem*16807)%2147483647)/2147483647,dias={};
  meses.forEach(([,y,m,t])=>{const n=new Date(y,m+1,0).getDate(),hab=[];for(let d=1;d<=n;d++){const q=new Date(y,m,d);if(q.getDay()%6)hab.push(q.toDateString());}for(let i=0;i<t;i++){const k=hab[Math.floor(rnd()*hab.length)];dias[k]=(dias[k]||0)+1;}});
  const c=(w-64)/27,t=Math.min(c,(h-30)/7)-2,ini=new Date(2026,10,1),o=(ini.getDay()+6)%7;let s='',ult=-1;
  ['L','M','X','J','V','S','D'].forEach((d,i)=>s+=txt(14,28+i*(t+2)+t*.75,d,{s:9.5}));
  for(let i=0,d=new Date(ini);d<new Date(2027,4,1);i++,d=new Date(d.getTime()+864e5+3600e3),d.setHours(0)){
    const p=i+o,x=30+Math.floor(p/7)*((w-40)/26.2),y=20+(p%7)*(t+2),v=dias[d.toDateString()]||0;
    const fw=(w-40)/26.2-2;s+=`<rect x="${x}" y="${y}" width="${fw}" height="${t}" fill="${v?`rgba(17,141,255,${Math.min(.2+v*.2,1)})`:'#F3F2F1'}"/>`;
    if(d.getMonth()!==ult){ult=d.getMonth();s+=txt(x,13,meses.find(m=>m[2]===ult)[0],{c:C.tx,b:1});}}
  return svg(w,h,s);
}
function piramide(w,h){
  const f=[['50+',25,5],['35-49',31,8],['18-34',20,7]],cx=w/2,k=(w/2-54)/34,b=(h-22)/3;let s=txt(cx-27,10,'Hombres',{a:'end',c:C.tx,b:1})+txt(cx+27,10,'Mujeres',{c:C.tx,b:1});
  f.forEach(([n,a,c],i)=>{const y=18+i*b;s+=`<rect x="${cx-24-a*k}" y="${y}" width="${a*k}" height="${b-7}" fill="${C.az}"/><rect x="${cx+24}" y="${y}" width="${c*k}" height="${b-7}" fill="${C.na}"/>`+txt(cx,y+(b-7)/2+3.5,n,{a:'middle',c:C.tx})+txt(cx-28-a*k,y+(b-7)/2+3.5,a,{a:'end',c:C.tx})+txt(cx+28+c*k,y+(b-7)/2+3.5,c,{c:C.tx});});
  return svg(w,h,s);
}
