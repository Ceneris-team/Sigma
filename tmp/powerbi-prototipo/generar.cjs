/* Renderiza la pantalla de SIGMA, genera el PDF y exporta cada página a PNG para revisarla. */
const {chromium}=require('C:/Users/COMERCIAL/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path=require('path'),{pathToFileURL}=require('url'),fs=require('fs');
const D=__dirname,R=path.resolve(D,'../..'),PDF=path.join(R,'output/pdf/SIGMA_Prototipo_Salud_Ocupacional_PowerBI.pdf');
(async()=>{
const b=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const s=await b.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:2});
await s.goto(pathToFileURL(path.resolve(D,'../powerbi-mockup/salud.html')).href);await s.waitForTimeout(2500);
await s.evaluate(()=>{
  document.querySelector('.pie')?.remove();
  document.querySelector('.pags').innerHTML='<span>Resumen</span><span>Vigencia</span><span>Por sede</span><span>Laboratorio</span><span>Exposición</span>';
  const cont=(el,c)=>{el.style.outline=`3px solid ${c}`;el.style.outlineOffset='-3px';};
  cont(document.querySelector('.pbi'),'#118dff');
  cont(document.querySelector('aside'),'#7c4dae');cont(document.querySelector('header'),'#7c4dae');
  const pb=document.querySelector('.pbi').getBoundingClientRect();
  const m=document.createElement('div');m.style.cssText=`position:fixed;left:254px;top:78px;width:1182px;height:${pb.top-82}px;outline:3px solid #7c4dae;outline-offset:-1px;pointer-events:none`;document.body.append(m);
});
await s.waitForTimeout(300);await s.screenshot({path:path.join(D,'pantalla.png')});await s.close();
const p=await b.newPage({viewport:{width:1360,height:820}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(pathToFileURL(path.join(D,'prototipo.html')).href);await p.waitForTimeout(1200);
fs.mkdirSync(path.dirname(PDF),{recursive:true});
await p.pdf({path:PDF,width:'1360px',height:'820px',printBackground:true,preferCSSPageSize:true});
const h=await p.$$('.hoja');console.log('hojas',h.length,'errores',errs);
const des=await p.evaluate(()=>[...document.querySelectorAll('.hoja')].flatMap((o,i)=>{const r=[];o.querySelectorAll('.cuerpo,.v,.caja').forEach(e=>{if(e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2)r.push(`p${i+1} ${e.className} ${(e.querySelector('.vt')?.textContent||e.textContent).slice(0,34)} ${e.scrollWidth}/${e.clientWidth} ${e.scrollHeight}/${e.clientHeight}`)});return r}));
console.log(des.join('\n')||'sin desbordes');
fs.mkdirSync(path.join(D,'rev'),{recursive:true});
for(let i=0;i<h.length;i++)await h[i].screenshot({path:path.join(D,'rev',`p${String(i+1).padStart(2,'0')}.png`)});
await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
