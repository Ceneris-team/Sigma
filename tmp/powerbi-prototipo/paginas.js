/* Contenido: 5 páginas de informe a 1280×720, su ficha y las secciones B y C. */
const Az=C.az,Ma=C.ma,Na=C.na;
const PAG={
 resumen:{n:'Resumen',t:'A1 · Resumen',sub:'Octubre 2026',vis:[
  {t:'',ti:'EMO registrados',tipo:'KPI',x:10,y:52,w:309,h:84,r:kpi('EMO registrados','96','90 (+6,67 %)',true,[74,84,85,96]),c:'Valor: [EMO registrados]. Tendencia: Calendario[Mes]. Objetivo: [Objetivo EMO]',f:'Dirección: más alto es mejor'},
  {t:'',ti:'Hemoglobina promedio',tipo:'Tarjeta',x:327,y:52,w:309,h:84,r:tarjeta('14,3','Hemoglobina promedio','g/dL'),c:'[Hemoglobina promedio]',f:'Un decimal, unidad en etiqueta'},
  {t:'',ti:'Con registro de exposición',tipo:'Tarjeta',x:644,y:52,w:309,h:84,r:tarjeta('84','Con registro de exposición'),c:'[EMO con exposición]',f:'Sin decimales'},
  {t:'',ti:'EMO por revisar',tipo:'KPI',x:961,y:52,w:309,h:84,r:kpi('EMO por revisar','8','5 (+60,00 %)',false,[3,5,6,8]),c:'Valor: [EMO por revisar]. Objetivo: [Objetivo por revisar]',f:'Dirección: más bajo es mejor'},
  {t:'EMO registrados: desglose por sede, tipo y grupo etario',tipo:'Árbol de descomposición',x:10,y:144,w:660,h:300,r:arbol,c:'Analizar: [EMO registrados]. Explicar por: Sede, Tipo de EMO, Grupo etario',f:'Niveles bloqueados en ese orden. Información sobre herramientas: [% del total]'},
  {t:'Posición de cada tipo de EMO por mes',tipo:'Gráfico de cintas',x:678,y:144,w:592,h:300,ley:[['Periódico',Az],['Ingreso',Ma],['Retiro',Na]],lt:'Tipo de EMO',r:cintas,c:'Eje X: MesesEje[Mes]. Leyenda: Tipo de EMO. Y: [EMO últimos 4 meses]',f:'Etiquetas activas. La medida ignora el filtro de periodo'},
  {t:'EMO por tipo y grupo etario',tipo:'Gráfico de rectángulos',x:10,y:452,w:370,h:258,r:(w,h)=>`<div style="height:5px"></div>`+treemap(w-20,h-14),c:'Categoría: Tipo de EMO. Detalles: Grupo etario. Valores: [EMO registrados]',f:'Etiquetas de categoría y datos activas'},
  {t:'De la carga al informe',tipo:'Embudo',x:388,y:452,w:270,h:258,r:embudo,c:'Categoría: Carga[Etapa]. Valores: [Registros por etapa]',f:'Un color. Texto inferior: tarjeta con [% validado de lo recibido]'},
  {t:'EMO por sede y turno',tipo:'Matriz',x:666,y:452,w:604,h:258,r:()=>`<div style="padding:0 6px">${matrizResumen()}</div>`,c:'Filas: Sede > Turno. Columnas: Tipo de EMO. Valores: [EMO registrados], [EMO con exposición], [% validado]',f:'Escala de color en tipos, barra en exposición, ícono en % validado (≥ 90 verde)'}]},
 vigencia:{n:'Vigencia',t:'A2 · Vigencia y aptitud',sub:'Padrón al 31/10/2026',vis:[
  {t:'',ti:'Trabajadores en padrón',tipo:'Tarjeta',x:10,y:52,w:309,h:84,r:tarjeta('420','Trabajadores en padrón'),c:'[Trabajadores]',f:'Sin decimales'},
  {t:'',ti:'EMO al día',tipo:'KPI',x:327,y:52,w:309,h:84,r:kpi('EMO al día','403','412 (−2,18 %)',false,[392,396,385,403]),c:'Valor: [Al día]. Objetivo: [Objetivo al día]',f:'Dirección: más alto es mejor'},
  {t:'',ti:'Por vencer en 30 días',tipo:'Tarjeta',x:644,y:52,w:309,h:84,r:tarjeta('31','Por vencer en 30 días'),c:'[Por vencer]',f:'Sin decimales'},
  {t:'',ti:'EMO vencidos',tipo:'Tarjeta',x:961,y:52,w:309,h:84,r:tarjeta('17','EMO vencidos'),c:'[Vencidos]',f:'Sin decimales'},
  {t:'Padrón con EMO al día',tipo:'Medidor',x:10,y:144,w:300,h:280,r:(w,h)=>medidor(w,h-4,{v:96,min:80,max:100,obj:98,fmt:v=>f1(v,0)+' %',fmtV:v=>f1(v,1)+' %'}),c:'Valor: [% al día]. Mínimo 80 %. Máximo 100 %. Destino: 98 %',f:'Etiqueta central con un decimal'},
  {t:'Aptitud de los EMO validados',tipo:'Gráfico de anillo',x:318,y:144,w:330,h:280,r:(w,h)=>anillo(w,h-4,{partes:[{n:'Apto',v:70,c:Az},{n:'Con restricciones',v:12,c:Ma},{n:'No apto',v:6,c:Na}],centro:'88',sub:'validados'}),c:'Leyenda: Aptitud. Valores: [EMO validados]',f:'Etiquetas: categoría, valor y porcentaje'},
  {t:'Vencimientos de los próximos seis meses',tipo:'Columnas apiladas',x:656,y:144,w:614,h:280,ley:[['Planta Norte',Az],['Planta Sur',Ma]],lt:'Sede',r:(w,h)=>columnas(w,h-2,{cats:['Nov','Dic','Ene','Feb','Mar','Abr'],max:60,apilado:true,total:true,series:[{c:Az,v:[18,25,22,30,16,24]},{c:Ma,v:[13,19,16,22,13,17]}]}),c:'Eje X: Vencimiento[Mes]. Leyenda: Sede. Y: [Vencen en el mes]',f:'Etiquetas de total activas'},
  {t:'Del cierre de setiembre al de octubre',tipo:'Cascada',x:10,y:432,w:520,h:278,r:(w,h)=>cascada(w,h-4,{min:320,max:480,pasos:[{n:'Setiembre',v:385,t:1},{n:'Renovados',v:58},{n:'Ingresos',v:18},{n:'Vencieron',v:-46},{n:'Retiros',v:-12},{n:'Octubre',v:403,t:1}]}),c:'Categoría: Movimiento[Tipo]. Y: [Movimiento de al día]',f:'Aumento azul, disminución marino, total naranja. Eje desde 320'},
  {t:'Vigencia y aptitud por sede',tipo:'Matriz',x:538,y:432,w:732,h:278,r:()=>`<div style="padding:4px 8px">${tabla(['Sede','Padrón','Vigente','Por vencer','Vencido','% al día','Apto','Con restr.','No apto'],[
   ['Planta Norte',240,211,18,11,{t:'95,4 %'+sem(false),s:''},38,7,'&lt;5'],['Planta Sur',180,161,13,6,{t:'96,7 %'+sem(false),s:''},32,5,'&lt;5'],{c:'tot',d:['Total',420,372,31,17,{t:'96,0 %'+sem(false),s:''},70,12,6]}],[126])}<p class="nota-v">Cuando una celda tiene entre 1 y 4 personas se muestra «&lt;5». Regla creada con la medida [Mostrar con mínimo].</p></div>`,c:'Filas: Sede. Valores: [Trabajadores], estados de vigencia, [% al día], aptitud con [Mostrar con mínimo]',f:'Ícono: triángulo bajo 98 %. Celdas pequeñas ocultas'}]},
 sede:{n:'Por sede',t:'A3 · Por sede',sub:'Octubre 2026',vis:[
  {t:'EMO realizados y programados',tipo:'Columnas y líneas',x:10,y:52,w:470,h:306,ley:[['Realizados',Az],['Programados',Na]],r:(w,h)=>columnas(w,h-2,{cats:['Jul','Ago','Set','Oct'],max:120,series:[{c:Az,v:[74,84,85,96]}],linea:{c:Na,v:[80,88,90,90]}}),c:'Eje X: Calendario[Mes]. Columna: [EMO registrados]. Línea: [EMO programados]',f:'Un solo eje Y: ambas medidas son EMO'},
  {t:'EMO por sede y tipo',tipo:'Columnas agrupadas',x:488,y:52,w:390,h:306,ley:[['Planta Norte',Az],['Planta Sur',Ma]],lt:'Sede',r:(w,h)=>columnas(w,h-2,{cats:['Periódico','Ingreso','Retiro'],max:40,series:[{c:Az,v:[36,11,7]},{c:Ma,v:[28,9,5]}]}),c:'Eje X: Tipo de EMO. Leyenda: Sede. Y: [EMO registrados]',f:'Etiquetas de datos activas'},
  {t:'Turno dentro de cada sede',tipo:'Barras 100 % apiladas',x:886,y:52,w:384,h:306,ley:[['Día',Az],['Noche',Ma]],lt:'Turno',r:(w,h)=>barras100(w,h-2,{cats:['Planta Norte','Planta Sur'],series:[{c:Az,v:[38,30]},{c:Ma,v:[16,12]}]}),c:'Eje Y: Sede. Leyenda: Turno. X: [EMO registrados]',f:'Etiquetas en porcentaje'},
  {t:'Áreas: EMO al día y validación',tipo:'Dispersión (burbujas)',x:10,y:366,w:610,h:344,r:(w,h)=>burbujas(w,h-2,{xr:[92,100],yr:[85,100],pts:[{n0:'Operación mina',n:132,x:95.5,y:90.6,c:Az,ax:-34,ay:-22},{n0:'Planta',n:118,x:96.6,y:92.3,c:Ma,ax:18},{n0:'Mantenimiento',n:84,x:95.2,y:88.9,c:Na,ax:-14,ay:24,a:'middle'},{n0:'Seguridad',n:28,x:100,y:100,c:C.mo,ax:-12,a:'end'},{n0:'Logística',n:36,x:94.4,y:88.9,c:C.ro,ax:-12,a:'end'},{n0:'Administración',n:22,x:95.5,y:100,c:C.vi,ax:10}]}),c:'X: [% al día]. Y: [% validado]. Tamaño: [Trabajadores]. Leyenda: Área',f:'Grupos con al menos 5 personas'},
  {t:'Detalle por área',tipo:'Tabla',x:628,y:366,w:642,h:344,r:()=>{const a=[['Operación mina',132,126,'95,5',32,29,'90,6'],['Planta',118,114,'96,6',26,24,'92,3'],['Mantenimiento',84,80,'95,2',18,16,'88,9'],['Logística',36,34,'94,4',9,8,'88,9'],['Seguridad',28,28,'100,0',6,6,'100,0'],['Administración',22,21,'95,5',5,5,'100,0']];
    return `<div style="padding:4px 8px">${tabla(['Área','Padrón','Al día','% al día','EMO oct.','Validados','% validado'],[...a.map(r=>[r[0],r[1],r[2],{t:r[3]+' %',s:barraTd(parseFloat(r[3].replace(',','.'))-85,15,'17,141,255')},r[4],r[5],{t:r[6]+' %'+sem(parseFloat(r[6].replace(',','.'))>=90),s:''}]),{c:'tot',d:['Total',420,403,{t:'96,0 %',s:''},96,88,{t:'91,7 %'+sem(true),s:''}]}],[150])}</div>`;},c:'Área, [Trabajadores], [Al día], [% al día], [EMO registrados], [EMO validados], [% validado]',f:'Barras en % al día. Ícono en % validado'}]},
 lab:{n:'Laboratorio',t:'A4 · Laboratorio',sub:'Octubre 2026',vis:[
  {t:'',ti:'Promedios del mes',tipo:'Tarjeta de varias filas',x:10,y:52,w:1260,h:66,r:(w,h)=>`<div class="multi" style="height:${h}px">${[['14,3 g/dL','Hemoglobina'],['7,1 ×10³/µL','Leucocitos'],['92 mg/dL','Glucosa'],['187 mg/dL','Colesterol'],['146 mg/dL','Triglicéridos']].map(([a,b])=>`<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>`,c:'[Hemoglobina promedio], [Leucocitos promedio], [Glucosa promedio], [Colesterol promedio], [Triglicéridos promedio]',f:'Solo agregados con 5 o más resultados'},
  {t:'Distribución de hemoglobina (g/dL)',tipo:'Columnas con grupos',x:10,y:126,w:420,h:296,r:(w,h)=>histograma(w,h-4,{cats:['<12','12-12,9','13-13,9','14-14,9','15-15,9','≥16'],v:[3,7,24,36,19,7],max:40}),c:'Eje X: Hemoglobina (grupos de 1 g/dL). Y: [Resultados]',f:'Espaciado interno 2 %. Equivale a histograma'},
  {t:'Hemoglobina promedio y desviación',tipo:'Líneas con barras de error',x:438,y:126,w:420,h:296,ley:[['Promedio',Az],['± 1 desviación estándar','#A9D6FF']],r:(w,h)=>lineas(w,h-2,{cats:['Jul','Ago','Set','Oct'],min:12,max:16,series:[{c:Az,v:[14.1,14.2,14.2,14.3]}],banda:{c:Az,a:[15.3,15.4,15.4,15.5],b:[12.9,13.0,13.0,13.1]}}),c:'Eje X: Calendario[Mes]. Y: [Hemoglobina promedio]. Barras de error: superior e inferior',f:'Barras de error en modo sombreado'},
  {t:'Colesterol promedio por sede (mg/dL)',tipo:'Múltiplos pequeños',x:866,y:126,w:404,h:296,r:(w,h)=>`<div style="display:grid;grid-template-columns:1fr 1fr;padding:0 6px">${[['Planta Norte',[189,188,190,188]],['Planta Sur',[184,186,185,186]]].map(([n,v])=>`<div><div class="mini">${n}</div>${lineas((w-14)/2,h-26,{cats:['Jul','Ago','Set','Oct'],min:175,max:195,series:[{c:Az,v}],dec:0})}</div>`).join('')}</div>`,c:'Eje X: Calendario[Mes]. Y: [Colesterol promedio]. Múltiplos pequeños: Sede',f:'Dos columnas, eje Y compartido'},
  {t:'Analitos por mes',tipo:'Tabla con minigráficos',x:10,y:430,w:830,h:280,r:()=>{const f=[['Hemoglobina','g/dL',[14.1,14.2,14.2,14.3],1,'8 (8,3 %)'],['Leucocitos','×10³/µL',[7.2,7.0,7.1,7.1],1,'&lt;5'],['Glucosa','mg/dL',[91,93,92,92],0,'6 (6,3 %)'],['Colesterol','mg/dL',[187,187,188,187],0,'18 (18,8 %)'],['Triglicéridos','mg/dL',[149,148,147,146],0,'21 (21,9 %)']];
    return `<div style="padding:4px 8px">${tabla(['Analito','Unidad','Jul','Ago','Set','Oct','Tendencia','Fuera de rango'],f.map(r=>[r[0],r[1],...r[2].map(v=>f1(v,r[3])),{t:chispa(r[2]),s:''},r[4]]),[120,70])}<p class="nota-v">«Fuera de rango» es la marca que envía el laboratorio. SIGMA y Power BI no la interpretan.</p></div>`;},c:'Filas: Analito, Unidad. Columnas: Mes. Valores: [Promedio analito]. Minigráfico por mes. [Fuera de rango con mínimo]',f:'Minigráfico nativo de tabla'},
  {t:'Resultados fuera del rango del laboratorio',tipo:'Barras agrupadas',x:848,y:430,w:422,h:280,r:(w,h)=>barras(w,h-20,{cats:['Triglicéridos','Colesterol','Hemoglobina','Glucosa'],series:[{c:Az,v:[21.9,18.8,8.3,6.3]}],max:25,l:84,fmt:v=>f1(v)+' %'})+'<p class="nota-v" style="padding:0 10px">Leucocitos no aparece porque su grupo es menor de 5.</p>',c:'Eje Y: Analito. X: [% fuera de rango con mínimo]',f:'Orden descendente. Sin colores de alarma clínica'}]},
 expo:{n:'Exposición',t:'A5 · Exposición y EMO',sub:'Vista operativa de cobertura',vis:[
  {t:'',ti:'EMO con registro de exposición',tipo:'Tarjeta',x:10,y:52,w:309,h:84,r:tarjeta('84 de 96','EMO de octubre con registro de exposición'),c:'[EMO con exposición], [EMO registrados]',f:'Texto con medida de formato'},
  {t:'',ti:'Trabajadores con exposición',tipo:'Tarjeta',x:327,y:52,w:309,h:84,r:tarjeta('236','Trabajadores con exposición registrada'),c:'[Trabajadores expuestos]',f:'Sin decimales'},
  {t:'',ti:'De ellos, EMO al día',tipo:'Tarjeta',x:644,y:52,w:309,h:84,r:tarjeta('226','De ellos, con EMO al día'),c:'[Expuestos al día]',f:'Sin decimales'},
  {t:'',ti:'Sin EMO al día',tipo:'Tarjeta',x:961,y:52,w:309,h:84,r:tarjeta('10','Requieren programar EMO'),c:'[Expuestos sin EMO al día]',f:'Sin decimales. Dato operativo'},
  {t:'Trabajadores por agente: exposición y EMO al día',tipo:'Barras agrupadas',x:10,y:144,w:630,h:320,ley:[['Con exposición registrada',Az],['Con EMO al día',Ma]],r:(w,h)=>barras(w,h-2,{cats:['Ruido','Polvo y sílice','Gases','Estrés térmico','Vibración'],series:[{c:Az,v:[142,96,74,41,28]},{c:Ma,v:[136,92,72,40,27]}],max:160,l:96}),c:'Eje Y: Agente. X: [Trabajadores expuestos], [Expuestos al día]',f:'Una persona puede tener varios agentes'},
  {t:'EMO del mes según registro de exposición',tipo:'Áreas apiladas',x:648,y:144,w:622,h:320,ley:[['Con registro',Az],['Sin registro',Na]],r:(w,h)=>areaApilada(w,h-2,{cats:['Jul','Ago','Set','Oct'],max:120,series:[{c:Az,v:[58,66,71,84]},{c:Na,v:[16,18,14,12]}]}),c:'Eje X: Calendario[Mes]. Leyenda: Registro. Y: [EMO registrados]',f:'Etiquetas de total'},
  {t:'Cobertura por agente y sede',tipo:'Matriz',x:10,y:472,w:880,h:238,r:()=>{const f=[['Ruido',84,58,142,'95,8'],['Polvo y sílice',55,41,96,'95,8'],['Gases',38,36,74,'97,3'],['Estrés térmico',24,17,41,'97,6'],['Vibración',16,12,28,'96,4']];
    return `<div style="padding:4px 8px">${tabla(['Agente','Planta Norte','Planta Sur','Total','% con EMO al día'],f.map(r=>[r[0],{t:r[1],s:calor(r[1]*.4)},{t:r[2],s:calor(r[2]*.4)},r[3],{t:r[4]+' %'+sem(false),s:''}]),[170])}</div>`;},c:'Filas: Agente. Columnas: Sede. Valores: [Trabajadores expuestos], [% expuestos al día]',f:'Escala de color azul. Ícono: triángulo bajo 98 %'},
  {t:'',ti:'Aviso de lectura',tipo:'Cuadro de texto',x:898,y:472,w:372,h:238,r:()=>`<div class="aviso"><b>Cómo leer esta página</b><p>Muestra si quien tiene exposición registrada cuenta con EMO al día. Sirve para programar exámenes.</p><p>No compara resultados clínicos con niveles de exposición y no establece causas.</p></div>`,c:'Texto fijo',f:'Se conserva en toda versión de esta página'}]}
};

const CATALOGO=[
 ['Tarjeta y tarjeta de varias filas','A1, A2, A4, A5','Totales y promedios'],['KPI','A1, A2','Valor, tendencia y objetivo'],['Medidor','A2','% con EMO al día'],['Árbol de descomposición','A1','Desglose por sede, tipo y edad'],
 ['Gráfico de cintas','A1','Cambio de posición por mes'],['Gráfico de rectángulos','A1','Tipo y grupo etario'],['Embudo','A1','De la carga al informe'],['Matriz','A1, A2, A5','Cruces con formato condicional'],
 ['Tabla con minigráficos','A3, A4','Detalle y tendencia en la celda'],['Columnas agrupadas y apiladas','A2, A3','Vencimientos, sedes y tipos'],['Barras agrupadas y 100 %','A3, A4, A5','Comparar categorías y proporciones'],['Líneas y barras de error','A4','Promedio mensual y dispersión'],
 ['Columnas y líneas','A3','Realizado frente a programado'],['Áreas apiladas','A5','Volumen mensual por condición'],['Anillo','A2','Aptitud (tres categorías)'],['Cascada','A2','Movimiento del padrón al día'],
 ['Dispersión y burbujas','A3','Áreas con tres medidas'],['Múltiplos pequeños','A4','Misma línea por sede'],['Columnas con grupos','A4','Equivale a histograma'],['Segmentador y panel de filtros','Todas','Sede, turno, periodo, edad y fuente'],
 ['Navegador de páginas','Todas','Pestañas superiores'],['Barras 100 % en columnas, áreas simples, circular','Disponible','Variantes si se necesitan'],['Mapa de Azure y mapa de formas','Disponible','Útil con muchas sedes; con dos no aporta'],['Personas influyentes clave','No usar','Sugiere causas; contradice la regla del informe']
];
const CAPAC=[
 ['Filtro cruzado','Al pulsar Planta Sur en un gráfico, los demás se filtran.'],['Obtención de detalles','Pasar de un área a una página de detalle agregado.'],['Información sobre herramientas','Globo con cifras propias al pasar el cursor.'],['Marcadores','Guardar vistas, como «Solo Planta Norte».'],
 ['Formato condicional','Colores, barras e íconos según reglas.'],['Líneas de análisis','Promedio, objetivo y pronóstico en líneas.'],['Seguridad por filas','Cada cliente y sede ve solo lo suyo.'],['Exportación a PDF, PPTX y PNG','Con capacidad, desde la API de exportación.'],
 ['Informe paginado','Para Excel, Word y formatos de impresión.'],['Actualización programada','El informe se refresca tras cada carga.']
];
const NONAT=[
 {t:'Caja y bigotes: hemoglobina por sede',r:cajaBigotes,d:'Muestra mínimo, cuartiles, mediana y máximo. Solo si cada caja tiene grupo suficiente.'},
 {t:'Sankey: aptitud anterior y actual',r:sankey,d:'60 EMO periódicos validados con EMO anterior. Es un dato administrativo; los flujos menores de 5 se agrupan.'},
 {t:'Calendario de vencimientos',r:calendario,d:'Cada celda es un día. Más azul indica más vencimientos. Ayuda a repartir la programación.'},
 {t:'Pirámide por grupo etario y sexo',r:piramide,d:'Requiere el campo sexo, que debe autorizarse. Usa 76 hombres y 20 mujeres del total de 96.'}
];
const COMPARA=[
 ['Tarjetas, KPI y medidor','Nativo','ECharts o componente propio','Alta'],['Columnas, barras, líneas y áreas','Nativo','ECharts o Recharts','Alta'],['Anillo y embudo','Nativo','ECharts','Alta'],['Rectángulos','Nativo','ECharts','Media: otro reparto de cajas'],
 ['Cascada','Nativo','ECharts con barras apiladas','Alta'],['Burbujas y múltiplos pequeños','Nativo','ECharts','Alta'],['Matriz con formato','Nativo','Tabla propia','Alta, con más trabajo'],['Cintas','Nativo','ECharts con series a medida','Media'],
 ['Árbol de descomposición','Nativo','Componente a medida','Media: es lo más laborioso'],['Filtro cruzado y panel de filtros','Nativo','Programar la lógica','Media'],['Caja, Sankey, calendario y pirámide','Terceros o truco','ECharts (sección B)','Alta en SIGMA']
];
const CAMPOS=[
 ['trabajador_id','Seudónimo, no DNI','Sí','Unir EMO, padrón y exposición'],['fecha_emision','Fecha','Sí','Periodos y tendencias'],['fecha_vencimiento','Fecha','Sí','Vigencia y calendario'],['tipo_emo','Ingreso, periódico, retiro','Sí','Resumen y cintas'],
 ['estado_aptitud','Apto, con restricciones, no apto','Sí','Anillo y matriz de aptitud'],['sede · turno · area','Texto','Sí','Filtros y comparaciones'],['edad o grupo etario','Número o rango','Sí','Árbol y rectángulos'],['fuente · archivo · estado_validacion','Texto','Sí','Embudo y control de carga'],
 ['analito · valor · unidad · fuera_de_rango','Resultado y marca del laboratorio','Solo para A4','Página Laboratorio'],['sexo','Texto','Opcional','Pirámide'],['restricciones','Texto médico','No enviar','No se muestra en ningún gráfico']
];
const DAX=`EMO registrados = DISTINCTCOUNT ( Hecho_EMO[emo_id] )

EMO validados = CALCULATE ( [EMO registrados], Hecho_EMO[estado_validacion] = "Validado" )

% validado = DIVIDE ( [EMO validados], [EMO registrados] )

Trabajadores = DISTINCTCOUNT ( Dim_Trabajador[trabajador_id] )

Al día =
VAR Corte = MAX ( Calendario[Fecha] )
RETURN
    CALCULATE (
        DISTINCTCOUNT ( Hecho_EMO[trabajador_id] ),
        REMOVEFILTERS ( Calendario ),
        Hecho_EMO[fecha_vencimiento] >= Corte
    )

% al día = DIVIDE ( [Al día], [Trabajadores] )

EMO últimos 4 meses =
VAR Fin = MAX ( Calendario[Fecha] )
VAR Mes = SELECTEDVALUE ( MesesEje[InicioMes] )
RETURN
    IF (
        Mes > Fin || Mes <= EDATE ( Fin, -4 ),
        BLANK (),
        CALCULATE (
            [EMO registrados],
            REMOVEFILTERS ( Calendario ),
            Calendario[InicioMes] = Mes
        )
    )

Mostrar con mínimo =
VAR N = [EMO validados]
RETURN IF ( N >= 1 && N < 5, "<5", FORMAT ( N, "0" ) )`;
const TEMA=`{
  "name": "SIGMA Salud ocupacional",
  "dataColors": ["#118DFF","#12239E","#E66C37","#6B007B",
                 "#E044A7","#744EC2","#D9B300","#D64550"],
  "background": "#FFFFFF",
  "foreground": "#252423",
  "tableAccent": "#118DFF",
  "good": "#107C10",
  "bad": "#A4262C",
  "textClasses": {
    "title":   {"fontFace":"Segoe UI Semibold","fontSize":13},
    "label":   {"fontFace":"Segoe UI","fontSize":10},
    "callout": {"fontFace":"Segoe UI Semibold","fontSize":30}
  }
}`;
