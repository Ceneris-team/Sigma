from pathlib import Path
import re,shutil
r=Path.cwd();d=r/'output/mockups/login-v8';d.mkdir(exist_ok=True)
s=(r/'output/mockups/login-v7/index.html').read_text(encoding='utf-8-sig')
s=s.replace('<p>MONITOREO OCUPACIONAL</p><h1>Del campo al informe</h1>','<h1>Gestión ocupacional</h1>')
icons=[
'''<path class="tone" d="M8 3h7l5 5v14H8z"/><path d="M8 6V3h7l5 5v14H8v-5M15 3v6h5"/><path class="accent" d="M3 12h10m-4-4 4 4-4 4"/>''',
'''<path class="tone" d="M4 6c0-2 16-2 16 0v13c0 4-16 4-16 0Z"/><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v13c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0"/><path class="accent" d="M8 16.5h1m3 .5h1"/>''',
'''<path class="tone" d="M4 12a8 8 0 1 0 2-5.3L3 9v3Z"/><path d="M4 15a8 8 0 1 0 2-8.3L3 9M3 4v5h5"/><path class="accent" d="M12 7v5l3 2"/>''',
'''<path class="tone" d="M5 2h9l5 5v15H5Z"/><path d="M19 11V7l-5-5H5v20h8M14 2v6h5M9 12h4M9 16h2"/><path class="accent" d="m14 18 3 3 5-6"/>'''
]
it=iter(icons)
s=re.sub(r'<span class="benefit-icon"><svg.*?</svg></span>',lambda m:'<span class="benefit-icon"><svg viewBox="0 0 24 24" aria-hidden="true">'+next(it)+'</svg></span>',s,flags=re.S)
css='''
/* V8: acabado mate y una familia coherente de íconos. */
.sigma-logo{filter:none}.sigma-logo img{filter:brightness(1.1) saturate(.72)}
.benefits-heading{margin-bottom:14px}.benefits-heading h1{font-size:29px;font-weight:600;letter-spacing:-.025em}
.benefit{grid-template-columns:48px 1fr;column-gap:18px}.benefit-icon{width:48px;height:48px;border-radius:13px;background:linear-gradient(145deg,#16384b,#0a2132);border:1px solid #7098ad55;box-shadow:inset 0 1px 0 #c7eaff12}.benefit-icon svg{width:27px;height:27px;stroke:#d9edf6;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round;fill:none}.benefit-icon .accent{stroke:#54d5e9;stroke-width:1.9}.benefit-icon .tone{fill:#5bc9e410;stroke:none}
@media(max-width:760px){.benefits-heading h1{font-size:25px}}
'''
s=s.replace('</style>',css+'</style>');(d/'index.html').write_text(s,encoding='utf-8')
for f in ['sigma-logo.png','verify.cjs']:shutil.copy(r/'output/mockups/login-v7'/f,d/f)
(d/'LEEME.txt').write_text('SIGMA · Mockup v8\n\nAbre index.html en el navegador, sin instalación ni internet.\nLogo sin resplandor, colores moderados. Título: Gestión ocupacional.\nÍconos: importación, base de datos, historial y documento validado.\nConserva el fondo animado, la introducción y los campos transparentes.\nDemostración visual: no autentica, no guarda ni transmite credenciales.\n',encoding='utf-8')
