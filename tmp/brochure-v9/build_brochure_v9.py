from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import fitz

ROOT=Path.cwd(); OUT=ROOT/'output/pdf/Brochure_Comercial_SIGMA_Ceneris_v9.pdf'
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
image('p1-1.png',251,64,110,108)
txt('SIGMA',48,190,516,29,TEAL,True)
txt('Monitoreo ocupacional del campo al informe',48,234,520,18,INK,True)
txt('Registra mediciones, reúne los datos y genera informes desde una sola plataforma.',48,288,516,10,MUTED)
image(str(ROOT/'output/mockups/SIGMA_Login_Brochure.png'),36,316,540,350)
benefits=[('Menos digitación','Reduce la transcripción de datos de equipos.'),('Datos centralizados','Reúne fichas, mediciones y resultados.'),('Más trazabilidad','Consulta quién registró, revisó y aprobó.'),('Entregables listos','Genera informes en los formatos configurados.')]
for i,(a,b) in enumerate(benefits):
    x=48+i*132;box(x,673,22,22,PALE);C.setStrokeColor(HexColor(TEAL));C.setLineWidth(1.2)
    if i==0:
        C.line(x+11,792-690,x+11,792-678);C.line(x+11,792-678,x+6,792-683);C.line(x+11,792-678,x+16,792-683)
    elif i==1:
        for k in range(3): C.rect(x+5,792-680-k*4,12,3,stroke=1,fill=0)
    elif i==2:
        C.line(x+5,792-684,x+9,792-689); C.line(x+9,792-689,x+17,792-679)
    else:
        C.rect(x+6,792-690,10,13,stroke=1,fill=0)
        for k in range(3):C.line(x+8,792-681-k*3,x+14,792-681-k*3)
    txt(a,x,701,125,9,TEAL,True);txt(b,x,716,121,8)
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
head(6);y=title('05. Tecnología y capacidades',62)
y=row('Plataforma y acceso','Plataforma web en la nube, accesible desde computadora o móvil. Captura sin conexión en los módulos habilitados.',y,45)
y=row('Seguridad y trazabilidad','Usuarios, roles y permisos por proyecto, con historial de acciones y control de las etapas de revisión.',y,43)
y=row('Importaciones y reportes','Fuentes y equipos compatibles según implementación. Exportación a Excel y PDF con formatos configurados.',y,43)
y=txt('Próximas capacidades',48,y+9,516,12,INK,True)+19
y=txt('Propuestas para una próxima versión; alcance y compatibilidad por validar en cada proyecto.',48,y,516,8.5,MUTED)+17
for a,b in [('Centro de Datos SIGMA','Centralizar importaciones de equipos, Excel, CSV y sistemas externos. Cada fuente tendría campos, unidades, validaciones y límites propios.'),('Indicadores e informes','Usar los datos para generar gráficos, indicadores e informes dentro de SIGMA: gases e higiene, agua y ambiente, salud ocupacional, laboratorio y análisis de sangre.'),('API propia y EMO','Intercambiar datos con otros sistemas. Explorar la consulta de EMO autorizados junto con registros de exposición, con permisos y acceso definidos.'),('Power BI opcional','Visualizar datos consolidados en tableros corporativos por sede, turno, periodo o grupo etario.')]:
    txt(a,48,y,126,9,INK,True); yy=txt(b,180,y,384,8.5);y=yy+8
y=title('De la fuente de datos al informe',y+25)
for a,b in [('1. Recibir','Cargar archivos compatibles o recibir datos autorizados mediante una integración acordada.'),('2. Validar','Comprobar campos, unidades y reglas; identificar los registros importados y los que requieren revisión.'),('3. Consultar','Mostrar primero los datos recibidos y después sus indicadores y gráficos.'),('4. Compartir','Preparar informes en SIGMA o consultar tableros corporativos mediante Power BI.')]:
    y=label(a,y+8);y=para(b,y)
end()
head(7);y=title('Próximas capacidades | Salud ocupacional y Power BI',60)
y=para('El Centro de datos reuniría la información de cada fuente. En este ejemplo, los EMO autorizados llegan desde el sistema donde ya se registran y SIGMA los consulta junto con los registros de exposición.',y-2)
y=image(str(ROOT/'output/mockups/SIGMA_Salud_Brochure.png'),36,y-2,540,430)
y=label('Primero, los datos recibidos',y+11)
y=txt('La carga indicaría cuántos registros se recibieron, importaron y rechazaron, y mostraría los valores antes de usarlos.',48,y-3,516,9.5)+7
y=label('Después, el informe en Power BI',y)
y=txt('Un informe podría presentar primero higiene y ambiente, y después salud ocupacional, con gráficos por sede, turno, periodo o grupo etario.',48,y-3,516,9.5)+7
y=label('Integración opcional, según el proyecto',y)
y=txt('La conexión con Power BI se definiría según las fuentes disponibles, los permisos y las necesidades del cliente.',48,y-3,516,9.5)+7
txt('Mockup de una capacidad propuesta con datos ficticios. No constituye una evaluación médica ni establece relaciones causales entre exposición y salud.',48,y,516,8,MUTED)
print('fin pag 7',y)
end()
head(8);y=title('06. ¿Por qué Ceneris?',64)
y=para('Desarrollo a medida, integración de fuentes y acompañamiento técnico para validar formatos y reglas. SIGMA puede evolucionar con los procesos y entregables de cada organización.',y)
y=title('07. Conversemos sobre tu proyecto',y+22)
txt('Conoce SIGMA y exploremos su aplicación en tu operación.',48,y,516,12,INK)
box(48,250,516,152,PALE)
txt('PARA CLIENTES',66,268,480,9,TEAL,True)
txt('Solicita una demo de SIGMA',66,294,480,20,INK,True)
txt('Conoce el flujo del campo al informe y el módulo de Análisis de gases. Comparte tus formatos, equipos y necesidades para evaluar cómo adaptar la solución a tu operación.',66,332,472,11)
box(48,424,516,172,'#f1f4f8')
txt('PARA PROVEEDORES',66,444,480,9,TEAL,True)
txt('Conversemos sobre una integración',66,470,472,20,INK,True)
txt('Si provees equipos, servicios de laboratorio o software, exploremos la compatibilidad de tus archivos o interfaces y definamos un posible piloto de integración.',66,508,472,11)
txt('El primer paso',48,638,516,12,TEAL,True)
txt('Revisar una muestra autorizada de datos, sus campos y unidades, el método de intercambio y el resultado que necesita el cliente.',48,663,516,11)
txt('SIGMA · Una solución tecnológica desarrollada por Cervesoft',48,713,516,9,MUTED)
end();C.save()
d=fitz.open(str(OUT))
(ROOT/'tmp/brochure-v9/pag').mkdir(exist_ok=True)
for i,p in enumerate(d):p.get_pixmap(dpi=110).save(str(ROOT/f'tmp/brochure-v9/pag/v9-{i+1}.png'))
text=chr(10).join(p.get_text() for p in d)
for malo in ['Documento base editable','corchetes','[','Analítica','Informe de salud']:assert malo not in text,malo
print(OUT);print('Pages:',len(d))
