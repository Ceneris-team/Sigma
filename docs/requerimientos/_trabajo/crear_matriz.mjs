import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Workbook, SpreadsheetFile } from '@oai/artifact-tool';

const work=path.dirname(fileURLToPath(import.meta.url));
const out=path.dirname(work);
const d=JSON.parse(await fs.readFile(path.join(work,'contenido.json'),'utf8'));
const version=d.version;
const rfCount=d.requirements.filter(r=>r.type==='RF').length;
const rnfCount=d.requirements.length-rfCount;
const wb=Workbook.create();
const navy='#17324D',teal='#087E8B',ink='#243447',pale='#EDF4F7';
const names=['Resumen','Requisitos','Trazabilidad','Backlog SIG','Criterios SIG','Legado MIN','Fuentes','Divergencias','Pendientes'];
const sheets=Object.fromEntries(names.map(n=>[n,wb.worksheets.add(n)]));
function base(s,title,subtitle,last){
  s.showGridLines=false;s.tabColor=teal;
  s.getRange('A1:D1').merge();s.getRange('A1').values=[[title]];
  s.getRange('A1:D1').format={fill:navy,font:{name:'Calibri',size:21,bold:true,color:'#FFFFFF'},rowHeight:43};
  s.getRange('A2:D2').merge();s.getRange('A2').values=[[subtitle]];
  s.getRange('A2:D2').format={font:{name:'Calibri',size:11,color:'#52657A'},rowHeight:48,wrapText:true};
  s.freezePanes.freezeRows(5);
}
function dataSheet(name,title,subtitle,headers,rows,widths,tableName){
  const s=sheets[name],last=String.fromCharCode(64+headers.length),end=5+rows.length;
  base(s,title,subtitle,last);
  s.getRange(`A5:${last}${end}`).values=[headers,...rows];
  s.getRange(`A5:${last}${end}`).format={font:{name:'Calibri',size:11,color:ink},wrapText:true,verticalAlignment:'top',rowHeight:84};
  const table=s.tables.add(`A5:${last}${end}`,true,tableName);table.showFilterButton=true;
  s.getRange(`A5:${last}5`).format={fill:navy,font:{bold:true,color:'#FFFFFF',size:11},rowHeight:32};
  widths.forEach((v,i)=>s.getRange(`${String.fromCharCode(65+i)}5:${String.fromCharCode(65+i)}${end}`).format.columnWidth=v);
  for(let row=6;row<=end;row++)if(row%2===0)s.getRange(`A${row}:${last}${row}`).format.fill='#F3F7FA';
  return s;
}

const reqRows=d.requirements.map(r=>[r.id,r.type,r.domain,r.title,r.priority,r.status,r.statement,r.acceptance,r.sources.join(', '),r.verification,'Pendiente']);
const rs=dataSheet('Requisitos','Catálogo de requisitos',`${rfCount} RF y ${rnfCount} RNF · Prioridad propuesta · La decisión del equipo es editable y no expresa estado de implementación.`,
 ['ID','Tipo','Ámbito','Título','Prioridad propuesta','Respaldo o estado','Requisito','Criterio verificable','Fuentes','Verificación prevista','Decisión del equipo'],reqRows,[13,9,21,35,20,33,62,70,17,37,23],'CatalogoRF_RNF');
rs.getRange(`K6:K${5+reqRows.length}`).dataValidation={rule:{type:'list',values:['Pendiente','Aceptado','Requiere ajuste','Descartado']}};
rs.getRange(`K6:K${5+reqRows.length}`).format.font.color='#087E8B';
rs.getRange(`E6:E${5+reqRows.length}`).conditionalFormats.add('containsText',{text:'Crítica',format:{fill:'#FCE8E6',font:{color:'#9C2727',bold:true}}});

const trs=d.stories.map(s=>[s.key,s.label,s.kind,s.title,s.requirements.join(', '),s.source,s.note,s.requirements.length>0?'Con enlace':'Sin enlace',s.scope||'MIN legado']);
dataSheet('Trazabilidad','HU y HT relacionadas','Una fila por referencia de historia · Las etiquetas legadas sin clave no se equiparan automáticamente a tickets Jira.',
 ['Clave o contexto','Etiqueta','Tipo','Título o referencia','RF y RNF relacionados','Fuente','Alcance de la relación','Enlace documental','Ámbito de fuente'],trs,[26,19,9,55,46,14,74,23,25],'RelacionesHU_HT');
const sig=d.stories.filter(s=>s.scope==='SIG exportado');
function criteriaBlocks(s){
 if(!s.criteria)return [];
 return s.criteria.split(/(?:^|\n)(?:\d+\.\s+|#\s*)/).map(x=>x.trim()).filter(Boolean);
}
dataSheet('Backlog SIG','Backlog SIG reconciliado','843 actividades recibidas · 68 HU y 92 HT principales · El estado Jira es el del archivo y no constituye una nueva verificación.',
 ['Clave Jira','Etiqueta','Tipo lógico','Tipo Jira','Título','Estado exportado','Prioridad Jira','RF RNF','CA en fuente','Número CA'],
 sig.map(s=>[s.key,s.label,s.kind,s.jira_type,s.title,s.jira_status,s.jira_priority,s.requirements.join(', '),s.criteria?'Sí':'No',criteriaBlocks(s).length]),[17,17,15,17,65,24,21,52,18,17],'BacklogSIG');
const cas=sig.flatMap(s=>criteriaBlocks(s).map((text,i)=>[s.key,s.label,`${s.key}:CA-${i+1}`,text,s.requirements.join(', '),'F39 / '+s.key,'Enlace a nivel de historia; cumplimiento no verificado']));
const cs=dataSheet('Criterios SIG','Criterios originales del backlog','Texto de aceptación preservado por clave · Los enlaces se heredan de la historia y no acreditan cobertura de prueba por criterio.',
 ['Clave Jira','Etiqueta','Referencia CA','Criterio de aceptación fuente','RF RNF de la historia','Localizador','Límite de la relación'],cas,[17,17,26,115,52,28,62],'CriteriosSIG');
cas.forEach((row,i)=>{const lines=String(row[3]).split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(l.length/105)),0);cs.getRange(`A${i+6}:G${i+6}`).format.rowHeight=Math.max(75,Math.min(380,lines*16+22));});
dataSheet('Legado MIN','Equivalencia de la RTM histórica','34 registros de la RTM original · Se conservan sus identificadores · Los casos citados no se ejecutaron en HT-12.',
 ['ID legado','Texto histórico original','HU HT del legado','Casos históricos','RF RNF actuales','Fuente','Localizador','Observación'],
 d.legacy.map(l=>[l.id,l.original,l.backlog,l.cases,l.requirements.join(', '),l.source,l.locator,l.note]),[17,78,27,34,34,12,25,73],'EquivalenciasMIN');
dataSheet('Fuentes','Inventario de fuentes','Rutas y huellas de los archivos consultados · Los enlaces de código fijan el commit base · F01 es la entrada de usuario incorporada localmente.',
 ['ID','Fuente','Naturaleza','Ruta del repositorio','Localizador','Línea base','SHA256','Enlace permanente'],
 d.sources.map(s=>[s.id,s.title,s.kind,s.path,s.locator,s.baseline,s.sha256,s.url||'Entrada del usuario conservada en insumos']),[11,47,37,80,65,48,72,90],'InventarioFuentes');
const ps=dataSheet('Pendientes','Revisión pendiente del equipo','Los roles son sugeridos · Registrar la decisión con fecha y evidencia antes de cambiar un pendiente a resuelto.',
 ['ID','Tema','Motivo','Rol de revisión propuesto','Acción necesaria','Estado','Decisión y evidencia'],
d.gaps.map(g=>[...g,g[0]==='P-01'?'Resuelto':'Pendiente','']),[13,38,76,40,80,23,65],'ValidacionesPendientes');
ps.getRange(`F6:F${5+d.gaps.length}`).dataValidation={rule:{type:'list',values:['Pendiente','En revisión','Resuelto']}};
dataSheet('Divergencias','Divergencias de fuentes','Distinguir conflictos pendientes de correcciones documentales resueltas · No se reescriben los tickets originales.',
 ['ID','Claves','Asunto','Detalle','Acción'],d.conflicts.map(x=>[x.id,x.keys,x.subject,x.detail,x.action]),[13,36,46,100,84],'DivergenciasFuentes');

const s=sheets.Resumen;base(s,'SIGMA   Requisitos y trazabilidad',`SIG-41 / HT-12 · Versión ${version} · 10 de noviembre de 2026 · Rama Ccasani`,'F');
s.getRange('A4:F24').format={font:{name:'Calibri',size:12,color:ink},rowHeight:31,wrapText:true};
s.getRange('A4:F4').merge();s.getRange('A4').values=[['BASE DOCUMENTAL PARA REVISIÓN']];s.getRange('A4:F4').format={fill:pale,font:{bold:true,color:teal,size:12}};
const summaryRows=[['Requisitos funcionales',null],['Requisitos no funcionales',null],['Referencias HU inventariadas',null],['Referencias HU con enlace',null],['Fuentes registradas',null],['Requisitos MIN legados',null],['Decisiones de requisitos pendientes',null]];
s.getRange('A6:B12').values=summaryRows;
const reqEnd=5+d.requirements.length,stEnd=5+d.stories.length;
s.getRange('B6:B12').formulas=[
 [`=COUNTIFS(Requisitos!B6:B${reqEnd},"RF")`],
 [`=COUNTIFS(Requisitos!B6:B${reqEnd},"RNF")`],
 [`=COUNTIFS(Trazabilidad!C6:C${stEnd},"HU",Trazabilidad!I6:I${stEnd},"SIG exportado")`],
 [`=COUNTIFS(Trazabilidad!C6:C${stEnd},"HU",Trazabilidad!I6:I${stEnd},"SIG exportado",Trazabilidad!H6:H${stEnd},"Con enlace")`],
 [`=COUNTA(Fuentes!A6:A${5+d.sources.length})`],
 [`=COUNTA('Legado MIN'!A6:A${5+d.legacy.length})`],
 [`=COUNTIFS(Requisitos!K6:K${reqEnd},"Pendiente")`]
];
s.getRange('B6:B12').format={font:{size:19,bold:true,color:teal},numberFormat:'0'};
for(const [row,text] of [[15,'Cobertura comprobada: 68/68 HU y 92/92 HT del proyecto SIG presentes en Jira.csv. Las referencias MIN son antecedentes aparte.'],[17,'CA1 verificado documentalmente para la exportación recibida. SIG-832 carece de CA y SIG-742 tiene título y criterios divergentes.'],[19,'CA2 documentado. RPO ≤15 min y RTO ≤4 h proceden de SIG-53. Disponibilidad y carga contienen ejemplos por acordar, no SLA firmados.'],[21,'CA3 incluido en paquete local. CA4 aplica plantilla y estructura locales revisadas por el usuario; cotejo externo #34 pendiente.'],[23,'Uso: consultar Requisitos y Trazabilidad, revisar Backlog SIG y Criterios SIG, resolver Divergencias y registrar decisiones en Pendientes.']]){
 s.getRange(`A${row}:F${row+1}`).merge();s.getRange(`A${row}`).values=[[text]];s.getRange(`A${row}:F${row+1}`).format={fill:row===15?'#FFF4DE':pale,font:{size:12,color:ink},wrapText:true,verticalAlignment:'center'};
}
s.getRange('A26:F26').merge();s.getRange('A26').values=[['Línea base técnica: '+d.baseline]];s.getRange('A26:F26').format.font={name:'Calibri',size:10,color:'#52657A'};
s.getRange('A6:A12').format.columnWidth=44;s.getRange('B6:B12').format.columnWidth=12;s.getRange('C6:F12').format.columnWidth=17;

wb.recalculate();
const check=await wb.inspect({kind:'table',range:'Resumen!A6:B12',include:'values,formulas',tableMaxRows:8,tableMaxCols:2,maxChars:3500});
await fs.writeFile(path.join(work,'matriz_inspeccion.ndjson'),check.ndjson);
console.log(check.ndjson);
for(const name of names){
 const range=name==='Resumen'?'A1:F26':name==='Requisitos'?'A1:F9':name==='Fuentes'?'A1:D9':name==='Pendientes'?'A1:D9':'A1:E9';
 const preview=await wb.render({sheetName:name,range,scale:1,format:'png'});
 await fs.writeFile(path.join(work,'vista_'+name.replaceAll(' ','_')+'.png'),new Uint8Array(await preview.arrayBuffer()));
}
const exported=await SpreadsheetFile.exportXlsx(wb);
await exported.save(path.join(out,`SIGMA_MatrizTrazabilidad_v${version}.xlsx`));
console.log('Matriz exportada');
