from pathlib import Path
s=Path('tmp/brochure-v11/build_brochure_v11.py').read_text(encoding='utf-8')
def rep(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
rep("Brochure_Comercial_SIGMA_Ceneris_v11.pdf","Brochure_Comercial_SIGMA_Ceneris_v12.pdf")
s=s.replace("tmp/brochure-v11/pag","tmp/brochure-v12/pag").replace("/v11-{i+1}","/v12-{i+1}")
rep("C=canvas.Canvas(","from reportlab.pdfbase.pdfmetrics import registerFontFamily\nregisterFontFamily('Arial',normal='Arial',bold='Arial-Bold',italic='Arial',boldItalic='Arial-Bold')\nC=canvas.Canvas(")
ini=s.index("head(6);y=title('05. Tecnología y capacidades'"); fin=s.index("end();C.save()")
s=s[:ini]+"""head(6);y=title('05. Tecnología y capacidades',62)
for a,b,h in [
('Tipo de plataforma','Plataforma web, adaptada a computadora y móvil.',30),
('Acceso','Desde el navegador de computadoras y dispositivos móviles. Captura sin conexión en los módulos habilitados.',42),
('Infraestructura','En la nube, con espacios de trabajo separados por cliente.',30),
('Seguridad','Autenticación de usuarios, límite de intentos de acceso, roles y permisos por proyecto, e historial de acciones.',42),
('Integraciones','Importación de archivos de detectores compatibles y de inventarios de equipos. Otras fuentes se validan en cada proyecto.',42),
('Reportes','Exportación a Excel y PDF con formatos configurados, indicadores de avance y gráficos de análisis de gases.',42),
('Escalabilidad','Módulos, subproyectos, usuarios y formatos se incorporan según las necesidades de cada proyecto.',42)]:y=row(a,b,y,h)
y=title('06. ¿Por qué Ceneris?',y+22)
y=para('En Ceneris desarrollamos soluciones de software y plataformas tecnológicas orientadas a optimizar procesos, integrar información y responder a las necesidades de cada organización.',y-2)
for a,b in [
('Desarrollo a medida','soluciones alineadas con los procesos y objetivos del cliente.'),
('Integración tecnológica','conexión con plataformas, sistemas y fuentes de datos.'),
('Gestión de datos','organización y visualización de información para facilitar su aprovechamiento.'),
('Evolución de la solución','posibilidad de ampliar y adaptar funcionalidades.'),
('Acompañamiento técnico','apoyo para validar formatos y reglas. El alcance de soporte, mantenimiento y capacitación se acuerda en cada proyecto.')]:
    txt('•',54,y+2,10,10); y=txt(f'<b>{a}:</b> {b}',68,y+2,496,10)+7
print('fin pag 6',y)
end()
head(7);y=title('07. Siguiente versión',60)
y=txt('La siguiente versión sumaría un Centro de datos para reunir información de equipos, archivos y otros sistemas. En Salud ocupacional, recibiría los EMO autorizados desde el sistema donde ya se registran y los mostraría en informes de Power BI por sede, turno, periodo o grupo etario.',48,y-4,516,9.5)+6
y=image(str(ROOT/'output/mockups/SIGMA_Salud_Brochure.png'),36,y,540,412)
y=txt('Mockup con datos ficticios. No constituye una evaluación médica ni establece causalidad entre exposición y salud.',48,y+4,516,7.5,MUTED)+9
y=title('08. Conversemos sobre tu proyecto',y)
y=txt('Conoce cómo SIGMA puede contribuir a mejorar la gestión de tus operaciones.',48,y-5,516,10.5,INK)+6
y=row('Sitio web','<a href="https://sigma.ceneris.com/login?next=%2Fcampo">https://sigma.ceneris.com/login?next=%2Fcampo</a>',y,25)
y=row('Correo','<a href="mailto:desarrollo@ceneris.com">desarrollo@ceneris.com</a>',y,25)
y=row('Teléfono','',y,25)
y=row('Demostración','',y,25)
print('fin tabla',y)
txt('SIGMA · Una solución tecnológica desarrollada por Cervesoft',48,735,516,8,MUTED)
"""+s[fin:]
rep("'De la fuente de datos','Recibir']:","'De la fuente de datos','Recibir','PARA CLIENTES','PARA PROVEEDORES','El primer paso','detallar alcance','NOMBRE DEL SISTEMA','Completar únicamente']:")
Path('tmp/brochure-v12/build_brochure_v12.py').write_text(s,encoding='utf-8')
