from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import fitz

ROOT=Path.cwd(); OUT=ROOT/'output/pdf/Brochure_Comercial_SIGMA_Ceneris_v11.pdf'
for name,file in [('Arial','arial.ttf'),('Arial-Bold','arialbd.ttf')]:
    pdfmetrics.registerFont(TTFont(name,'C:/Windows/Fonts/'+file))
C=canvas.Canvas(str(OUT),pagesize=(612,792)); C.setTitle('SIGMA | Monitoreo ocupacional del campo al informe'); C.setAuthor('Ceneris')
TEAL='#009f95'; INK='#26364a'; MUTED='#63748a'; PALE='#e5f4f2'; BORDER='#d7e0e9'
def box(x,y,w,h,color):
    C.setFillColor(HexColor(color)); C.rect(x,792-y-h,w,h,fill=1,stroke=0)
def txt(s,x,y,w=500,size=10,color=INK,bold=False,leading=None):
    st=ParagraphStyle('p',fontName='Arial-Bold' if bold else 'Arial',fontSize=size,leading=leading or size*1.35,textColor=HexColor(color))
    p=Paragraph(s,st); _,h=p.wrap(w,800); p.drawOn(C,x,792-y-h); return y+h
def head(n):
    txt('CENERIS | SOLUCIONES DE SOFTWARE Y PLATAFORMAS WEB',48,30,size=7.5,color=TEAL,bold=True)
    box(48,752,516,0.7,BORDER); txt('SIGMA · Monitoreo ocupacional',48,762,size=7,color=MUTED); txt(str(n),550,762,20,size=7,color=MUTED)
def title(s,y): return txt(s,48,y,516,15,TEAL,True)+10
def image(name,x,y,w,maxh):
    from PIL import Image
    p=ROOT/'tmp/pdfs/assets'/name; iw,ih=Image.open(p).size; h=min(maxh,w*ih/iw); ww=h*iw/ih
    C.drawImage(str(p),x+(w-ww)/2,792-y-h,ww,h,mask='auto'); return y+h
def para(s,y):return txt(s,48,y,516,10)+10
def label(s,y): return txt(s,48,y,516,10.5,INK,True)+6
def row(a,b,y,h):
    box(48,y,165,h,PALE);box(213,y,351,h,'#f3f6fa');txt(a,56,y+8,149,9,INK,True);txt(b,222,y+8,332,9);return y+h+3
def end(): C.showPage()

BEN_ALTO=52; INICIO_ALTO=430
head(1)
image('p1-1.png',251,74,110,108)
txt('SIGMA',48,204,516,29,TEAL,True)
txt('Monitoreo ocupacional del campo al informe',48,248,520,18,INK,True)
txt('Registra mediciones, reúne los datos y genera informes desde una sola plataforma.',48,300,516,10,MUTED)
image(str(ROOT/'output/mockups/SIGMA_Login_Brochure_v2.png'),30,342,552,350)
benefits=[('Menos digitación','Reduce la transcripción de datos de equipos.'),('Datos centralizados','Reúne fichas, mediciones y resultados.'),('Más trazabilidad','Consulta quién registró, revisó y aprobó.'),('Entregables listos','Genera informes en los formatos configurados.')]
end()
head(2);y=title('01. Presentación de la solución',66)
y=label('¿Qué es SIGMA?',y);y=para('SIGMA digitaliza el monitoreo ocupacional, desde el registro en campo hasta la revisión y la emisión de informes. Reúne fichas, mediciones y resultados en un flujo trazable para operaciones mineras e industriales.',y)
y=label('El desafío que buscamos resolver',y);y=para('Los archivos dispersos y la transcripción manual generan reprocesos, versiones difíciles de controlar y evidencia que cuesta reunir. El equipo necesita datos organizados y un seguimiento claro de cada registro.',y)
y=label('Nuestra propuesta',y);y=para('Registrar una sola vez, revisar con control y emitir entregables en los formatos de la operación. La configuración de módulos, fuentes compatibles y plantillas se define para cada proyecto.',y)
y=title('02. Funcionalidades principales',y+4)
for a,b,h in [
('Captura digital en campo','Formularios por agente y factor de riesgo. La disponibilidad sin conexión depende del módulo configurado.',47),
('Carga desde equipos','Importa reportes compatibles para reducir la transcripción. Se valida el formato de cada equipo antes de incorporarlo.',47),
('Revisión, aprobación y firma','Organiza el paso de campo a gabinete y firma, con estados y versiones por etapa.',42),
('Documentos en formato oficial','Genera Excel y PDF con las plantillas, fotografías y firmas configuradas para la operación.',42),
('Análisis de gases','En Minsur, importa archivos de detectores compatibles y permite consultar lecturas, exposición, alarmas y exportar resultados.',52),
('Administración del proyecto','Gestiona módulos, subproyectos, usuarios y roles según los permisos asignados.',42),
('Cadena múltiple','Agrupa varias muestras en una cadena de custodia para evitar registros repetidos.',42),
('Consultas con IA','En módulos habilitados, facilita consultas sobre indicadores; utiliza seudónimos para datos personales y no envía lecturas crudas.',52)]:y=row(a,b,y,h)
end()
head(3);y=title('03. Beneficios para la organización',66)
extra={'Menos digitación':'El equipo dedica más tiempo a revisar y analizar.','Datos centralizados':'La información queda disponible para consulta y exportación.','Más trazabilidad':'Los estados y versiones ayudan a reconstruir el proceso.','Entregables listos':'Las plantillas reducen el trabajo manual de preparación.'}
y0=y
for i,(a,b) in enumerate(benefits):
    x=48+(i%2)*266; yy=y0+(i//2)*BEN_ALTO
    txt(a,x,yy,250,10.5,INK,True); txt(b+' '+extra[a],x,yy+17,250,9.5)
y=y0+2*BEN_ALTO+2
y=para('El alcance de agentes, importaciones, formatos y catálogos se acuerda para cada operación.',y)
y=title('04. Así funciona el sistema',y+2)
y=label('Imagen 1: Pantalla principal / dashboard',y)
y=image(str(ROOT/'output/mockups/SIGMA_Inicio_Brochure.png'),48,y+1,516,INICIO_ALTO)
para('Visualiza el avance del monitoreo, el estado de las fichas y las alertas según los módulos activos. Pantalla de demostración con datos ficticios.',y+8)
end()
head(4);y=label('Imagen 2: Módulo o proceso clave',66)
y=image('p4-0.png',48,y,516,270)
y=para('Cada ficha avanza de campo a gabinete y firma: el registro se completa una vez y cada etapa queda documentada.',y+9)
y=label('Imagen 3: Consulta, reporte o indicador',y+5)
y=image('p4-1.png',48,y,516,270)
para('<b>Caso Minsur · Análisis de gases.</b> Importa archivos de detectores compatibles, consulta lecturas, exposición y alarmas, y exporta resultados. La captura ilustra la interfaz; no presenta resultados reales del cliente.',y+9)
end()
head(5);y=label('Imagen 4: Panel de administración del proyecto',66)
y=image('p5-0.png',48,y,516,297)
y=para('El administrador gestiona la configuración del proyecto, los subproyectos y los módulos disponibles según sus permisos.',y+12)
y=label('Imagen 5: Usuarios y roles por proyecto',y+10)
y=image('p5-1.png',48,y,516,230)
para('Crea usuarios, asigna roles y actualiza o retira accesos cuando cambia el equipo. Las capturas corresponden al entorno de demostración del original.',y+12)
end()
head(6);y=title('05. Tecnología y capacidades',60)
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
head(7);y=title('08. Conversemos sobre tu proyecto',60)
y=txt('Conoce SIGMA y exploremos su aplicación en tu operación.',48,y-2,516,12,INK)+10
y=row('Sitio web','<a href="https://sigma.ceneris.com/login?next=%2Fcampo">https://sigma.ceneris.com/login?next=%2Fcampo</a>',y,25)
y=row('Correo','<a href="mailto:desarrollo@ceneris.com">desarrollo@ceneris.com</a>',y,25)
y=row('Teléfono','',y,25)
y=row('Demostración','',y,25)
print('tabla hasta',y)
box(48,248,516,152,PALE)
txt('PARA CLIENTES',66,266,480,9,TEAL,True)
txt('Solicita una demo de SIGMA',66,292,480,20,INK,True)
txt('Conoce el flujo del campo al informe y el módulo de Análisis de gases. Comparte tus formatos, equipos y necesidades para evaluar cómo adaptar la solución a tu operación.',66,330,472,11)
box(48,426,516,152,'#f1f4f8')
txt('PARA PROVEEDORES',66,444,480,9,TEAL,True)
txt('Conversemos sobre una integración',66,470,472,20,INK,True)
txt('Si provees equipos, servicios de laboratorio o software, exploremos la compatibilidad de tus archivos o interfaces y definamos un posible piloto de integración.',66,508,472,11)
txt('El primer paso',48,622,516,12,TEAL,True)
txt('Revisar una muestra autorizada de datos, sus campos y unidades, el método de intercambio y el resultado que necesita el cliente.',48,647,516,11)
txt('SIGMA · Una solución tecnológica desarrollada por Cervesoft',48,702,516,9,MUTED)
end();C.save()
d=fitz.open(str(OUT))
(ROOT/'tmp/brochure-v11/pag').mkdir(exist_ok=True)
for i,p in enumerate(d):p.get_pixmap(dpi=110).save(str(ROOT/f'tmp/brochure-v11/pag/v11-{i+1}.png'))
text=chr(10).join(p.get_text() for p in d)
for malo in ['Documento base editable','corchetes','[','Analítica','Informe de salud','Próximas capacidades','De la fuente de datos','Recibir']:assert malo not in text,malo
print(OUT);print('Pages:',len(d))
