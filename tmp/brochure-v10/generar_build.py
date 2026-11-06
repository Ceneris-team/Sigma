from pathlib import Path
s=Path('tmp/brochure-v9/build_brochure_v9.py').read_text(encoding='utf-8')
def rep(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
rep("Brochure_Comercial_SIGMA_Ceneris_v9.pdf","Brochure_Comercial_SIGMA_Ceneris_v10.pdf")
s=s.replace("tmp/brochure-v9/pag","tmp/brochure-v10/pag").replace("/v9-{i+1}","/v10-{i+1}")
# Portada: captura nueva, sin la fila de beneficios
ini=s.index("image('p1-1.png',251,64,110,108)"); fin=s.index("end()\nhead(2)")
s=s[:ini]+"""image('p1-1.png',251,74,110,108)
txt('SIGMA',48,204,516,29,TEAL,True)
txt('Monitoreo ocupacional del campo al informe',48,248,520,18,INK,True)
txt('Registra mediciones, reúne los datos y genera informes desde una sola plataforma.',48,300,516,10,MUTED)
image(str(ROOT/'output/mockups/SIGMA_Login_Brochure_v2.png'),30,342,552,350)
benefits=[('Menos digitación','Reduce la transcripción de datos de equipos.'),('Datos centralizados','Reúne fichas, mediciones y resultados.'),('Más trazabilidad','Consulta quién registró, revisó y aprobó.'),('Entregables listos','Genera informes en los formatos configurados.')]
"""+s[fin:]
# Pág. 6: 05, 06 y 07 Siguiente versión; fuera Próximas capacidades y De la fuente de datos
ini=s.index("head(6);y=title('05. Tecnología y capacidades'"); fin=s.index("box(48,250,516,152,PALE)")
s=s[:ini]+"""head(6);y=title('05. Tecnología y capacidades',60)
y=row('Plataforma y acceso','Plataforma web en la nube, accesible desde computadora o móvil. Captura sin conexión en los módulos habilitados.',y,39)
y=row('Seguridad y trazabilidad','Usuarios, roles y permisos por proyecto, con historial de acciones y control de las etapas de revisión.',y,39)
y=row('Importaciones y reportes','Fuentes y equipos compatibles según implementación. Exportación a Excel y PDF con formatos configurados.',y,39)
y=title('06. ¿Por qué Ceneris?',y+9)
y=para('Desarrollo a medida, integración de fuentes y acompañamiento técnico para validar formatos y reglas. SIGMA puede evolucionar con los procesos y entregables de cada organización.',y-4)
y=title('07. Siguiente versión',y+2)
y=txt('La siguiente versión sumaría un Centro de datos para reunir información de equipos, archivos y otros sistemas. En Salud ocupacional, recibiría los EMO autorizados desde el sistema donde ya se registran y los mostraría en informes de Power BI por sede, turno, periodo o grupo etario.',48,y-4,516,9.5)+6
print('img desde',y)
y=image(str(ROOT/'output/mockups/SIGMA_Salud_Brochure.png'),48,y,516,731-y)
txt('Mockup con datos ficticios. No constituye una evaluación médica ni establece causalidad entre exposición y salud.',48,y+5,516,7.5,MUTED)
print('img hasta',y)
end()
head(7);y=title('08. Conversemos sobre tu proyecto',76)
txt('Conoce SIGMA y exploremos su aplicación en tu operación.',48,y,516,12,INK)
"""+s[fin:]
# Bloque de cierre: sube porque ahora la página empieza en este título
for a,b in [("box(48,250,516,152,PALE)","box(48,150,516,152,PALE)"),("66,268,480,9,TEAL","66,168,480,9,TEAL"),("66,294,480,20","66,194,480,20"),("66,332,472,11","66,232,472,11"),
            ("box(48,424,516,172,'#f1f4f8')","box(48,328,516,152,'#f1f4f8')"),("66,444,480,9,TEAL","66,346,480,9,TEAL"),("66,470,472,20","66,372,472,20"),("66,508,472,11","66,410,472,11"),
            ("48,638,516,12,TEAL","48,524,516,12,TEAL"),("48,663,516,11","48,549,516,11"),("48,713,516,9,MUTED","48,604,516,9,MUTED")]:
    rep(a,b)
rep("for malo in ['Documento base editable','corchetes','[','Analítica','Informe de salud']:","for malo in ['Documento base editable','corchetes','[','Analítica','Informe de salud','Próximas capacidades','De la fuente de datos','Recibir']:")
Path('tmp/brochure-v10/build_brochure_v10.py').write_text(s,encoding='utf-8')
