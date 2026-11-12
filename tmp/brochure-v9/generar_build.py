from pathlib import Path
s=Path('tmp/pdfs/build_brochure_v8.py').read_text(encoding='utf-8')
def rep(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
rep("import pypdfium2 as pdfium\nfrom pypdf import PdfReader\n","import fitz\n")
rep("Brochure_Comercial_SIGMA_Ceneris_v8.pdf","Brochure_Comercial_SIGMA_Ceneris_v9.pdf")
# Portada: captura editada del login
rep("image('p1-0.png',36,322,540,338)","image(str(ROOT/'output/mockups/SIGMA_Login_Brochure.png'),36,316,540,350)")
# Pág. 3: beneficios en 2x2 para que el Inicio entre a ancho casi completo
rep("""for a,b in benefits:
    y=label(a,y+4);y=para(b+' '+{'Menos digitación':'El equipo dedica más tiempo a revisar y analizar.','Datos centralizados':'La información queda disponible para consulta y exportación.','Más trazabilidad':'Los estados y versiones ayudan a reconstruir el proceso.','Entregables listos':'Las plantillas reducen el trabajo manual de preparación.'}[a],y)
y=para('El alcance de agentes, importaciones, formatos y catálogos se acuerda para cada operación.',y)
y=title('04. Así funciona el sistema',y+4)
y=label('Imagen 1: Pantalla principal / dashboard',y)
y=image('p3-0.png',48,y+3,516,265)
para('Visualiza el avance del monitoreo, el estado de las fichas y las alertas según los módulos activos. Captura del proyecto de demostración del brochure original.',y+12)
""","""extra={'Menos digitación':'El equipo dedica más tiempo a revisar y analizar.','Datos centralizados':'La información queda disponible para consulta y exportación.','Más trazabilidad':'Los estados y versiones ayudan a reconstruir el proceso.','Entregables listos':'Las plantillas reducen el trabajo manual de preparación.'}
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
""")
rep("head(1)\n","BEN_ALTO=52; INICIO_ALTO=430\nhead(1)\n")
# Próximas capacidades: una sola página con la imagen de Salud ocupacional y Power BI
ini=s.index("head(7);y=title('Próximas capacidades | Power BI en SIGMA'")
fin=s.index("head(9);y=title('06. ¿Por qué Ceneris?'")
s=s[:ini]+"""head(7);y=title('Próximas capacidades | Salud ocupacional y Power BI',60)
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
"""+s[fin:]
rep("head(9);y=title('06. ¿Por qué Ceneris?'","head(8);y=title('06. ¿Por qué Ceneris?'")
ini=s.index("d=pdfium.PdfDocument(str(OUT))")
s=s[:ini]+"""d=fitz.open(str(OUT))
(ROOT/'tmp/brochure-v9/pag').mkdir(exist_ok=True)
for i,p in enumerate(d):p.get_pixmap(dpi=110).save(str(ROOT/f'tmp/brochure-v9/pag/v9-{i+1}.png'))
text=chr(10).join(p.get_text() for p in d)
for malo in ['Documento base editable','corchetes','[','Analítica','Informe de salud']:assert malo not in text,malo
print(OUT);print('Pages:',len(d))
"""
Path('tmp/brochure-v9/build_brochure_v9.py').write_text(s,encoding='utf-8')
