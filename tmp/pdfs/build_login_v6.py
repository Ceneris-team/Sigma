from pathlib import Path
import re,shutil
root=Path.cwd();dest=root/'output/mockups/login-v6';dest.mkdir(exist_ok=True)
s=(root/'output/mockups/login-v5/index.html').read_text(encoding='utf-8')
s=s.replace('<span class="sigma-wordmark" aria-label="SIGMA">SIGMA</span>','<span class="sigma-logo"><img src="sigma-logo.png" alt="SIGMA" width="660" height="366"></span>')
s=s.replace('<aside class="benefits" aria-label="Beneficios de SIGMA">','<aside class="benefits" aria-label="Beneficios de SIGMA"><div class="benefits-heading"><p>MONITOREO OCUPACIONAL</p><h1>Del campo al informe</h1></div>')
s=re.sub(r'(<article class="benefit">)(<svg.*?</svg>)',r'\1<span class="benefit-icon">\2</span>',s,flags=re.S)
css='''
/* V6: logo gráfico original y beneficios con mayor contraste. */
.sigma-logo{display:block;position:relative;width:104px;height:64px;border-radius:9px;background:#e5f2f7;overflow:hidden;border:1px solid #d2eaf6;flex-shrink:0}.sigma-logo img{position:absolute;width:150px;height:auto;max-width:none;left:-24px;top:-14px}
header{padding-top:27px;padding-bottom:27px}
.benefits{gap:24px}.benefits-heading{margin-bottom:9px}.benefits-heading p{color:#66e7ff;font-size:11px;letter-spacing:.17em;font-weight:600;margin:0 0 9px}.benefits-heading h1{font-size:29px;line-height:1.25;letter-spacing:-.025em;font-weight:600;margin:0;color:#fff}
.benefit{grid-template-columns:44px 1fr;column-gap:17px}.benefit-icon{grid-row:1/3;display:grid;place-items:center;width:44px;height:44px;border:1px solid #4ce5ff66;background:#032033;border-radius:10px;box-shadow:0 3px 14px #0002}.benefit-icon svg{width:23px;height:23px;margin:0;stroke:#62edff;stroke-width:1.9}.benefit h2{color:#fff;font-size:16px;font-weight:650}.benefit p{color:#e0ebf3;font-size:13px;line-height:1.6;text-shadow:0 1px 4px #00101f}
@media(max-width:760px){header{padding:21px 24px}.sigma-logo{transform:scale(.8);transform-origin:left center;margin-right:-20px}.benefits-heading h1{font-size:25px}.benefits-heading p{font-size:10px}.benefit h2{font-size:15px}.benefit p{font-size:13px}.benefits{gap:25px}}
'''
s=s.replace('</style>',css+'</style>');(dest/'index.html').write_text(s,encoding='utf-8')
shutil.copy(root/'frontend/public/images/sigma-logo.png',dest/'sigma-logo.png')
shutil.copy(root/'output/mockups/login-v5/verify.cjs',dest/'verify.cjs')
(dest/'LEEME.txt').write_text('SIGMA · Mockup de acceso v6\n\nAbre index.html. No requiere instalación ni internet.\nLogo gráfico original de SIGMA arriba a la izquierda; CerveSoft a la derecha.\nBeneficios con título, texto claro e íconos sobre base oscura para mayor contraste.\nConserva la introducción, el fondo original animado y el formulario transparente.\nMockup visual: no autentica ni envía o guarda credenciales.\n',encoding='utf-8')
