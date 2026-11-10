from pathlib import Path
import re,shutil
root=Path.cwd(); target=root/'output/mockups/login-v5';target.mkdir(exist_ok=True)
s=(root/'output/mockups/login-v4/index.html').read_text(encoding='utf-8')
src=(root/'frontend/app/login/page.tsx').read_text(encoding='utf-8')
nebula=src[src.index('        .nebula-bg {'):src.index('        /* ═══ Layout')]
nebula=nebula.replace('4s infinite','18s infinite').replace('5s infinite','22s infinite').replace('6s infinite','25s infinite').replace('4.5s infinite','20s infinite')
s=re.sub(r'<div class="background".*?</div>\s*<div class="intro"', '<div class="background" aria-hidden="true"><div class="nebula-bg"><div class="nebula-orb orb-1"></div><div class="nebula-orb orb-2"></div><div class="nebula-orb orb-3"></div><div class="nebula-orb orb-4"></div></div></div>\n<div class="intro"',s,count=1,flags=re.S)
s=s.replace('<header><span class="brand"','<header><span class="sigma-wordmark" aria-label="SIGMA">SIGMA</span><span class="brand"')
s=s.replace('aria-label="CerverSoft"','aria-label="CerveSoft"').replace('Cerver<b>Soft</b>','Cerve<b>Soft</b>')
asides=re.findall(r'<aside class="benefits".*?</aside>',s,re.S)
items=[re.findall(r'<article.*?</article>',a,re.S) for a in asides]
newaside='<aside class="benefits" aria-label="Beneficios de SIGMA">'+''.join(items[0]+items[1])+'</aside>'
s=s.replace(asides[0],newaside).replace(asides[1],'')
css='''
/* V5: identidad y fondo del acceso original; formulario sin tarjeta. */
body,.background{background:#040914}.background{position:fixed}
header{justify-content:space-between;padding:38px 5vw}.sigma-wordmark{font-size:29px;font-weight:300;letter-spacing:.23em;line-height:1}.brand{font-size:20px}.brand svg{width:33px;height:33px}
main{padding:40px 8vw 100px;min-height:calc(100svh - 114px)}
.layout{width:min(960px,100%);grid-template-columns:390px 370px;gap:160px;align-items:center}
.benefits{gap:29px}.benefit{display:grid;grid-template-columns:36px 1fr;column-gap:16px;max-width:370px;align-items:start}.benefit svg{grid-row:1/3;width:24px;height:24px;margin:2px 0 0}.benefit h2{font-size:16px;margin-bottom:4px}.benefit p{font-size:13px;max-width:285px;color:#aec1cd;line-height:1.65}
form{align-self:center}.status:empty{display:none}label{font-size:14px}input{background:#aaccee04;border-color:#c4e7fa40}.submit{background:#0cbdd513;border-color:#40d9f3a0}
@media(max-width:1100px){.layout{grid-template-columns:minmax(260px,360px) minmax(280px,350px);gap:70px}main{padding-inline:7vw}}
@media(max-width:760px){header{padding:25px 24px}.sigma-wordmark{font-size:23px}.brand{font-size:17px;gap:7px}.brand svg{width:27px;height:27px}main{padding:55px 28px 55px}.layout{display:flex;flex-direction:column;gap:56px;max-width:370px}.layout form{order:0;margin:0;width:100%;max-width:none}.benefits{order:1;width:100%;gap:25px}.benefit{max-width:none}.benefit h2{font-size:14px}.benefit p{font-size:12px}.nebula-orb{filter:blur(65px);opacity:.45}.orb-1{left:-40%;top:0}.orb-2{right:-50%;bottom:-5%}}
'''
s=s.replace('</style>',nebula+css+'</style>')
(target/'index.html').write_text(s,encoding='utf-8')
shutil.copy(root/'output/mockups/login-v4/verify.cjs',target/'verify.cjs')
(target/'LEEME.txt').write_text('SIGMA · Mockup de acceso v5\n\nAbre index.html en tu navegador. No requiere instalación ni conexión.\nSIGMA aparece primero; después se muestra el acceso.\nSIGMA arriba a la izquierda y CerveSoft a la derecha. Los cuatro beneficios se agrupan a la izquierda del formulario en escritorio.\nFondo original del login, con movimiento más suave. Campos transparentes.\nMockup visual: no autentica, no guarda ni envía credenciales.\n',encoding='utf-8')
print(target)
