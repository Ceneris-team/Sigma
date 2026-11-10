from pathlib import Path
import re
s=Path('tmp/brochure-v10/build_brochure_v10.py').read_text(encoding='utf-8')
def rep(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
rep("Brochure_Comercial_SIGMA_Ceneris_v10.pdf","Brochure_Comercial_SIGMA_Ceneris_v11.pdf")
s=s.replace("tmp/brochure-v10/pag","tmp/brochure-v11/pag").replace("/v10-{i+1}","/v11-{i+1}")
# Datos de contacto como en la plantilla, justo debajo de la invitación
rep("head(7);y=title('08. Conversemos sobre tu proyecto',76)\ntxt('Conoce SIGMA y exploremos su aplicación en tu operación.',48,y,516,12,INK)\n",
"""head(7);y=title('08. Conversemos sobre tu proyecto',60)
y=txt('Conoce SIGMA y exploremos su aplicación en tu operación.',48,y-2,516,12,INK)+10
y=row('Sitio web','<a href="https://sigma.ceneris.com/login?next=%2Fcampo">https://sigma.ceneris.com/login?next=%2Fcampo</a>',y,25)
y=row('Correo','<a href="mailto:desarrollo@ceneris.com">desarrollo@ceneris.com</a>',y,25)
y=row('Teléfono','',y,25)
y=row('Demostración','',y,25)
print('tabla hasta',y)
""")
# El bloque de cierre baja para dejar sitio a la tabla
D=98
for a,b in [("box(48,150,516,152,PALE)",f"box(48,{150+D},516,152,PALE)"),("66,168,480,9,TEAL",f"66,{168+D},480,9,TEAL"),("66,194,480,20",f"66,{194+D},480,20"),("66,232,472,11",f"66,{232+D},472,11"),
            ("box(48,328,516,152,'#f1f4f8')",f"box(48,{328+D},516,152,'#f1f4f8')"),("66,346,480,9,TEAL",f"66,{346+D},480,9,TEAL"),("66,372,472,20",f"66,{372+D},472,20"),("66,410,472,11",f"66,{410+D},472,11"),
            ("48,524,516,12,TEAL",f"48,{524+D},516,12,TEAL"),("48,549,516,11",f"48,{549+D},516,11"),("48,604,516,9,MUTED",f"48,{604+D},516,9,MUTED")]:
    rep(a,b)
Path('tmp/brochure-v11/build_brochure_v11.py').write_text(s,encoding='utf-8')
