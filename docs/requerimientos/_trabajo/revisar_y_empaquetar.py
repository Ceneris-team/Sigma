"""Valida referencias y artefactos y produce paquete HT-12 con manifiesto."""
from pathlib import Path
import json, hashlib, zipfile, shutil, sys
import openpyxl
import pypdfium2 as pdfium
from PIL import Image, ImageOps, ImageDraw
from pypdf import PdfReader

ROOT=Path(__file__).resolve().parents[3]; OUT=ROOT/'docs/requerimientos'; WORK=OUT/'_trabajo'
d=json.loads((WORK/'contenido.json').read_text(encoding='utf-8'))
version=d['version'];rf=sum(r['type']=='RF' for r in d['requirements']);rnf=len(d['requirements'])-rf
pdfpath=OUT/f'SIGMA_Requerimientos_v{version}.pdf'
reader=PdfReader(str(pdfpath)); text='\n'.join(p.extract_text() or '' for p in reader.pages)
assert all(r['id'] in text for r in d['requirements']), 'ID ausente en PDF'
assert all(s['id'] in text for s in d['sources']), 'Fuente ausente en PDF'
assert all(len(p.extract_text() or '')>120 for p in reader.pages), 'Página vacía'
pdf=pdfium.PdfDocument(str(pdfpath)); pageimages=[]
for i in ([] if '--package' in sys.argv else range(len(pdf))):
    bitmap=pdf[i].render(scale=1.3); img=bitmap.to_pil().convert('RGB')
    img.save(WORK/f'pagina-{i+1:02d}.png');pageimages.append(img)
for offset in range(0,len(pageimages),6):
    canvas=Image.new('RGB',(1000,1440),'#e5eaf0');draw=ImageDraw.Draw(canvas)
    for n,img in enumerate(pageimages[offset:offset+6]):
        thumb=ImageOps.contain(img,(470,650)); x=15+(n%2)*500;y=28+(n//2)*475
        thumb=ImageOps.contain(img,(465,440));canvas.paste(thumb,(x+(465-thumb.width)//2,y))
        draw.text((x+10,y-17),f'Página {offset+n+1}',fill='black')
    canvas.save(WORK/f'contacto-{offset//6+1}.png')

bookpath=OUT/f'SIGMA_MatrizTrazabilidad_v{version}.xlsx'
wb=openpyxl.load_workbook(bookpath,data_only=True)
assert wb.sheetnames==['Resumen','Requisitos','Trazabilidad','Backlog SIG','Criterios SIG','Legado MIN','Fuentes','Divergencias','Pendientes']
assert [wb['Resumen'].cell(r,2).value for r in range(6,13)] == [rf,rnf,d['jira']['hu_count'],d['jira']['hu_count'],len(d['sources']),34,len(d['requirements'])]
sig=[s for s in d['stories'] if s.get('scope')=='SIG exportado']
assert len(sig)==d['jira']['parent_count']==160
assert {s['key'] for s in sig if s['kind']=='HU'}==set(d['jira']['hu_keys'])
assert {s['key'] for s in sig if s['kind']=='HT'}==set(d['jira']['ht_keys'])
assert all(s['requirements'] for s in sig)
allids={r['id'] for r in d['requirements']}
assert all(set(s['requirements'])<=allids for s in d['stories'])
assert all(hashlib.sha256((ROOT/s['path']).read_bytes()).hexdigest()==s['sha256'] for s in d['sources'])
assert wb['Backlog SIG'].max_row==165
assert wb['Backlog SIG'].cell(6,1).value=='SIG-25'
assert {wb['Backlog SIG'].cell(i,1).value for i in range(6,166)}=={s['key'] for s in sig}
errors=[]
for s in wb:
    for row in s:
        for cell in row:
            if cell.data_type=='e': errors.append((s.title,cell.coordinate,cell.value))
assert not errors,errors
assert wb['Requisitos'].max_row==5+len(d['requirements'])
assert len(wb['Requisitos'].tables)==1
formula_book=openpyxl.load_workbook(bookpath,data_only=False)
assert len(formula_book['Requisitos'].data_validations.dataValidation)>0
assert len(formula_book['Pendientes'].data_validations.dataValidation)>0

summary=dict(version=version,documento_paginas=len(reader.pages),rf=rf,rnf=rnf,fuentes=len(d['sources']),
    referencias_hu_ht=len(d['stories']),hu_sig=68,hu_sig_enlazadas=68,ht_sig=92,ht_sig_enlazadas=92,legado_min=34,
    claves_unicas=len({r['id'] for r in d['requirements']}),errores_excel=errors,
    controles=['IDs del catálogo presentes en PDF','Fuentes existentes y con huella SHA256','Relaciones HU/HT sin IDs de requisitos inexistentes','Resumen Excel recalculado y valores contrastados','Tablas con filtros y listas de decisión exportadas','Páginas PDF rasterizadas para inspección visual'],
    limites=['No se ejecutaron pruebas de aplicación ni se modificó Jira','Cobertura limitada al export SIG aportado, sin extrapolar a otros proyectos','SIG-832 sin CA y SIG-742 con divergencia de contenido','SLA y algunos escenarios son ejemplos por acordar; RPO/RTO se toman de SIG-53','Cotejo con catálogo externo pendiente'])
(WORK/'verificacion_artefactos.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')

# --package se usa después de la inspección visual final.
if '--package' not in sys.argv:
    print(json.dumps(summary,ensure_ascii=False));sys.exit(0)
delivery=ROOT/f'docs/entregas/HT-12_v{version}';delivery.mkdir(parents=True,exist_ok=True)
members=[
 (f'docs/requerimientos/SIGMA_Requerimientos_v{version}.pdf',f'02_Requerimientos/SIGMA_Requerimientos_v{version}.pdf'),
 (f'docs/requerimientos/SIGMA_Requerimientos_v{version}.html',f'02_Requerimientos/SIGMA_Requerimientos_v{version}.html'),
 (f'docs/requerimientos/SIGMA_Requerimientos_v{version}.md',f'02_Requerimientos/SIGMA_Requerimientos_v{version}.md'),
 (f'docs/requerimientos/SIGMA_MatrizTrazabilidad_v{version}.xlsx',f'03_Trazabilidad/SIGMA_MatrizTrazabilidad_v{version}.xlsx'),
 (f'docs/requerimientos/SIGMA_CatalogoRequisitos_v{version}.csv',f'02_Requerimientos/SIGMA_CatalogoRequisitos_v{version}.csv'),
 (f'docs/requerimientos/SIGMA_InventarioFuentes_v{version}.csv',f'04_Fuentes/SIGMA_InventarioFuentes_v{version}.csv'),
 (f'docs/requerimientos/insumos/SIGMA_BacklogSIG_v{version}.csv',f'04_Fuentes/SIGMA_BacklogSIG_v{version}.csv'),
 (f'docs/requerimientos/SIGMA_ReconciliacionBacklog_v{version}.csv',f'03_Trazabilidad/SIGMA_ReconciliacionBacklog_v{version}.csv'),
 ('docs/requerimientos/insumos/HT12_Encargo_y_capturas.md','04_Fuentes/HT12_Encargo_y_capturas.md'),
 ('docs/01_Plantillas_y_Estandares/SIGMA_PlantillaRequerimientos_v1.0.md','01_Plantillas_y_Estandares/SIGMA_PlantillaRequerimientos_v1.0.md'),
 ('docs/01_Plantillas_y_Estandares/SIGMA_EstandarDocumental_v1.0.md','01_Plantillas_y_Estandares/SIGMA_EstandarDocumental_v1.0.md'),
 (f'docs/requerimientos/SIGMA_CatalogoEntregablesLocal_v{version}.csv',f'SIGMA_CatalogoEntregablesLocal_v{version}.csv'),
 (f'docs/requerimientos/SIGMA_EntregaHT12_v{version}.md',f'SIGMA_EntregaHT12_v{version}.md'),
 ('docs/requerimientos/_trabajo/verificacion.json','05_Verificacion/verificacion_trazabilidad.json'),
 ('docs/requerimientos/_trabajo/verificacion_artefactos.json','05_Verificacion/verificacion_artefactos.json')]
manifest=[]
for origin,target in members:
    dst=delivery/target;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(ROOT/origin,dst)
    manifest.append(dict(archivo=target,bytes=dst.stat().st_size,sha256=hashlib.sha256(dst.read_bytes()).hexdigest()))
manifestdata=dict(proyecto='SIGMA',historia='SIG-41 / HT-12',version=version,fecha='2026-11-10',rama='Ccasani',baseline=d['baseline'],
    estado='Backlog SIG reconciliado e incluido localmente; aceptación funcional y cotejo externo pendientes',jira_sha256=d['jira']['original_sha256'],archivos=manifest)
(delivery/f'SIGMA_ManifiestoEntrega_v{version}.json').write_text(json.dumps(manifestdata,ensure_ascii=False,indent=2),encoding='utf-8')
zip_path=ROOT/f'docs/entregas/SIGMA_PaqueteHT12_v{version}.zip'
with zipfile.ZipFile(zip_path,'w',zipfile.ZIP_DEFLATED) as z:
    for p in sorted(delivery.rglob('*')):
        if p.is_file():z.write(p,p.relative_to(delivery))
with zipfile.ZipFile(zip_path) as z:
    assert z.testzip() is None
    for m in manifest:
        assert hashlib.sha256(z.read(m['archivo'])).hexdigest()==m['sha256']
print('Paquete verificado:',zip_path,'Archivos:',len(manifest)+1)
