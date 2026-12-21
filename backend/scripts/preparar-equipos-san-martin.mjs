/** Convierte las tres hojas del inventario a la importación existente de Equipos.
 * No conecta con ninguna base de datos y no realiza una importación.
 * Uso: node scripts/preparar-equipos-san-martin.mjs --entrada <xlsx> --salida <carpeta>
 * --incluir-historicos: incluir las cinco filas anotadas como CV o venta.
 * --incluir-sin-serie: asignar identificadores internos a artículos sin serie/código.
 * --incluir-muestras: incluir muestras por su código (no recomendado en Equipos).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const ExcelJS = require('exceljs');

export function texto(valor) {
  if (valor == null) return '';
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'object') {
    if (valor.richText) return valor.richText.map(t => t.text).join('').trim();
    if ('formula' in valor || 'sharedFormula' in valor) return texto(valor.result);
    if (valor.error) return valor.error;
    if (valor.text) return valor.text;
    return '';
  }
  return String(valor).trim();
}
const sinTildes = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const clave = s => sinTildes(s).toUpperCase().replace(/\s+/g, ' ').trim();
export const claveSerie = s => s.trim().toUpperCase();

export function fecha(valor, serie) {
  const s = texto(valor);
  if (!s || s === '-') return { valor: '', observacion: '' };
  if (serie === '99972' && s === '27-07-207') {
    return { valor: '2027-07-27', observacion: 'Fecha 27-07-207 corregida a 2027-07-27 por confirmación del solicitante.' };
  }
  let partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  let iso = partes ? s : '';
  if (!iso) {
    partes = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
    if (partes) iso = `${partes[3]}-${partes[2].padStart(2, '0')}-${partes[1].padStart(2, '0')}`;
  }
  if (iso && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso) {
    return { valor: iso, observacion: '' };
  }
  return { valor: '', observacion: `Fecha inválida sin corregir: «${s}». No se inventa su valor.` };
}

function tipoNormalizado(nombre) {
  const n = clave(nombre);
  if (n.startsWith('DOSIMETR')) return 'Dosímetro de ruido';
  if (n === 'BOMBAS' || n.startsWith('BOMBAS GR')) return 'Bomba gravimétrica';
  if (n === 'SONOMETRO') return 'Sonómetro';
  if (n === 'DINAMOMETRO') return 'Dinamómetro';
  if (n === 'TERMOANEMOMETRO') return 'Termoanemómetro';
  if (n.includes('CALIBRADOR') && n.includes('BOMBAS')) return 'Calibrador de bombas gravimétricas';
  return nombre.replace(/\s+/g, ' ').trim();
}

export function extraerIdentidad(tipo, serie, modelo, descripcion) {
  const avisos = [];
  if (clave(serie) === 'SENSORES') {
    const sensor = /\bP\d{5,}\b/i.exec(descripcion)?.[0];
    const modeloSensor = /\bSEN\s?\d+[A-Z]?\b/i.exec(descripcion)?.[0];
    if (!sensor) return { tipo, serie: '', modelo, avisos: ['Sensor sin serie identificable.'] };
    return {
      tipo: /mano\s*brazo/i.test(descripcion) ? 'Acelerómetro mano-brazo' : 'Acelerómetro cuerpo completo',
      serie: sensor.toUpperCase(), modelo: modeloSensor?.replace(/\s/g, '') ?? '',
      avisos: ['Serie y modelo del sensor extraídos de su descripción; no se usa «Sensores» como serie.'],
    };
  }
  if (clave(tipo).startsWith('DOSIMETR') && serie.includes('/')) {
    const posicion = serie.indexOf('/');
    modelo = serie.slice(posicion + 1).trim();
    serie = serie.slice(0, posicion).trim();
    avisos.push('Serie/modelo de dosímetro separados; el campo de micrófono no se usa como modelo.');
  }
  serie = serie.replace(/^s\/n\s*:?\s*/i, '').trim();
  if (clave(tipo).startsWith('LAPTOP')) {
    serie = /(?:s\/n|serie)\s*:?\s*([a-z0-9-]+)/i.exec(tipo)?.[1] ?? serie;
    modelo = /^Laptop Dell/i.test(tipo) ? 'Inspirion 15' : 'S145-15IWL I7-8565U, 16 GB';
    tipo = 'Laptop';
    avisos.push('Identificación de laptop extraída de la descripción original.');
  }
  return { tipo: tipoNormalizado(tipo), serie, modelo, avisos };
}

function registro(hoja, fila, c, opciones) {
  let tipo, marca, modelo, serie, codigo, detalle, notas, vence, ultima, estadoFuente, lugar;
  const cel = n => texto(c(n));
  if (hoja === 'SMCG-2026') {
    tipo = cel(7); marca = cel(8); modelo = cel(9); serie = cel(10);
    codigo = ''; detalle = [cel(11), cel(12)].filter(Boolean).join(' | ');
    notas = [cel(15), cel(16)].filter(Boolean).join(' | ');
    vence = c(13); ultima = ''; estadoFuente = cel(14); lugar = '';
  } else if (hoja === 'EQUIPOS POR CAMBIO TECNOLOGICO') {
    tipo = cel(4); marca = cel(5); modelo = cel(6); serie = cel(7); codigo = cel(3);
    detalle = [cel(8), cel(9)].filter(Boolean).join(' | '); notas = cel(16);
    vence = c(11); ultima = c(10); estadoFuente = cel(13); lugar = cel(14);
  } else {
    tipo = cel(3); marca = cel(4); modelo = cel(5); serie = cel(6); codigo = cel(12);
    detalle = [cel(7), cel(8), cel(13)].filter(Boolean).join(' | '); notas = cel(16);
    vence = c(11); ultima = c(10); estadoFuente = cel(15); lugar = cel(14);
  }
  const identidad = extraerIdentidad(tipo, serie, modelo, detalle);
  ({ tipo, serie, modelo } = identidad);
  if (tipo === 'Laptop') marca = /Dell/i.test(cel(3)) ? 'Dell' : 'Lenovo';
  const avisos = [...identidad.avisos];
  const esMuestra = hoja === 'codigos' && fila >= 52 && fila <= 55;
  const historicoOtroDestino = hoja === 'EQUIPOS POR CAMBIO TECNOLOGICO' && fila >= 31 && fila <= 35;
  let pendiente = '';
  if (historicoOtroDestino) {
    avisos.push('Origen histórico indica venta o derivación a Cerro Verde. No acredita traslado de propiedad.');
    if (!opciones.incluirHistoricos) pendiente = 'Destino histórico CV/venta: falta confirmación para incluir en SM.';
  }
  let identidadTipo = 'Serie fabricante';
  if (!serie && codigo) { serie = codigo; identidadTipo = 'Código interno (sin serie fabricante)'; }
  if (!serie) {
    if (opciones.incluirSinSerie) {
      serie = `SM-CODIGOS-${String(fila).padStart(4, '0')}`;
      identidadTipo = 'Identificador interno asignado (no es serie fabricante)';
      avisos.push(`Identificador interno asignado: ${serie}. Una fila equivale a un artículo/lote, sin multiplicar cantidades agrupadas.`);
    } else pendiente = 'Sin serie ni código interno; requiere identificación antes de importar.';
  }
  if (esMuestra) {
    avisos.push('Muestra microbiológica; no es un instrumento de medición.');
    if (!opciones.incluirMuestras) pendiente = 'Muestra microbiológica separada del inventario de equipos.';
  }
  if (identidadTipo !== 'Serie fabricante') avisos.push(identidadTipo);
  const vencimiento = fecha(vence, serie);
  const emision = fecha(ultima, serie);
  if (vencimiento.observacion) avisos.push(vencimiento.observacion);
  if (emision.observacion) avisos.push(emision.observacion);
  if (estadoFuente === '#REF!') avisos.push('Fórmula de estado #REF! en origen; no se importa como estado válido.');
  // No convertir una fecha declarada sin certificado en evidencia de calibración vigente.
  const estadoCalibracion = /VENCIDA/.test(clave(estadoFuente)) ? 'vencida' : 'sin_certificado';
  const estadoOperatividad = /INOPERATIVO|FALLA EN CAMPO/.test(clave(notas)) ? 'inoperativo' : 'pendiente_revision';
  const ubicacion = /LABORATORIO/.test(clave(notas + ' ' + lugar)) ? 'LABORATORIO' : 'ALMACEN';
  if (ubicacion === 'ALMACEN' && !/ALMACEN/.test(clave(lugar))) avisos.push('Ubicación técnica ALMACEN; ubicación física pendiente de confirmar.');
  return {
    hoja, fila, tipo, serie, marca, modelo, codigo, identidadTipo, detalle, notas,
    vencimiento: vencimiento.valor, vencimientoOriginal: texto(vence), ultima: emision.valor,
    estadoFuente, estadoCalibracion, estadoOperatividad, ubicacion, pendiente, avisos, esMuestra,
    prioridad: { 'SMCG-2026': 0, 'EQUIPOS POR CAMBIO TECNOLOGICO': 1, codigos: 2 }[hoja],
  };
}

export function consolidar(registros) {
  const mapa = new Map();
  const conflictos = [];
  for (const r of [...registros].sort((a, b) => a.prioridad - b.prioridad || a.fila - b.fila)) {
    if (r.pendiente) continue;
    const k = claveSerie(r.serie);
    if (!mapa.has(k)) { mapa.set(k, { ...r, fuentes: [r] }); continue; }
    const ganador = mapa.get(k);
    ganador.fuentes.push(r);
    for (const campo of ['tipo', 'marca', 'modelo']) {
      if (ganador[campo] && r[campo] && clave(ganador[campo]) !== clave(r[campo])) {
        conflictos.push({ serie: ganador.serie, campo, valorElegido: ganador[campo], valorAlterno: r[campo], fuenteElegida: `${ganador.hoja}:${ganador.fila}`, fuenteAlterna: `${r.hoja}:${r.fila}` });
      }
    }
    // Campos ausentes no se completan con fechas/estados históricos obsoletos.
    if (!ganador.codigo && r.codigo) ganador.codigo = r.codigo;
  }
  return { equipos: [...mapa.values()], conflictos };
}

function estilo(s, anchos) {
  s.views = [{ state: 'frozen', ySplit: 1 }];
  s.autoFilter = { from: { row: 1, column: 1 }, to: { row: s.rowCount, column: s.columnCount } };
  s.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF173A52' } };
  s.getRow(1).height = 30;
  s.columns.forEach((c, i) => { c.width = anchos?.[i] ?? 25; c.alignment = { vertical: 'top', wrapText: true }; });
}

export async function preparar(entrada, salida, opciones = {}) {
  const fuente = new ExcelJS.Workbook();
  const bytes = await fs.readFile(entrada);
  await fuente.xlsx.load(bytes);
  const nombres = ['SMCG-2026', 'EQUIPOS POR CAMBIO TECNOLOGICO', 'codigos'];
  if (fuente.worksheets.length !== nombres.length || nombres.some(n => !fuente.getWorksheet(n))) throw Error('La estructura del libro cambió: se esperaban las tres hojas conocidas. Revisar antes de generar.');
  const registros = [], filasNoEquipo = [];
  for (const hoja of fuente.worksheets) {
    const primerDato = hoja.name === 'EQUIPOS POR CAMBIO TECNOLOGICO' ? 3 : 4;
    for (let fila = primerDato; fila <= hoja.rowCount; fila++) {
      const r = hoja.getRow(fila);
      const c = n => r.getCell(n).value;
      const tipo = texto(c(hoja.name === 'SMCG-2026' ? 7 : hoja.name === 'codigos' ? 3 : 4));
      if (hoja.name === 'EQUIPOS POR CAMBIO TECNOLOGICO' && fila === 30) {
        if (clave(tipo) !== 'EQUIPO') throw Error('La fila 30 ya no es un encabezado: revisar estructura del inventario.');
        filasNoEquipo.push({ hoja: hoja.name, fila, motivo: 'Encabezado repetido' });
        continue;
      }
      if (hoja.name === 'EQUIPOS POR CAMBIO TECNOLOGICO' && fila >= 36 && ![3, 6, 7, 9, 10, 11, 14, 15, 16].some(n => texto(c(n)))) {
        filasNoEquipo.push({ hoja: hoja.name, fila, motivo: 'Plantilla sin serie, código ni modelo: no representa un equipo identificable' });
        continue;
      }
      if (!tipo) { filasNoEquipo.push({ hoja: hoja.name, fila, motivo: 'Fila vacía, no contiene artículo' }); continue; }
      registros.push(registro(hoja.name, fila, c, opciones));
    }
  }
  const { equipos, conflictos } = consolidar(registros);
  const pendientes = registros.filter(r => r.pendiente);
  const duplicadas = registros.length - pendientes.length - equipos.length;
  const resumen = {
    destino: 'SM - San Martín (seleccionar este espacio en la aplicación)',
    archivoFuente: path.basename(entrada), sha256Fuente: createHash('sha256').update(bytes).digest('hex'),
    opciones, hojas: nombres.map(hoja => ({ hoja, registros: registros.filter(r => r.hoja === hoja).length })),
    registrosOrigen: registros.length, equiposUnicos: equipos.length, filasDuplicadasConsolidadas: duplicadas,
    filasPendientes: pendientes.length, filasSinEquipo: filasNoEquipo.length, conflictos: conflictos.length,
    equiposPendientes: pendientes.filter(r => !r.esMuestra).length,
    muestrasSeparadas: pendientes.filter(r => r.esMuestra).length,
    identificadoresInternos: equipos.filter(r => r.identidadTipo !== 'Serie fabricante').length,
    series: equipos.map(r => r.serie), pendientes: pendientes.map(r => ({ hoja: r.hoja, fila: r.fila, serie: r.serie, tipo: r.tipo, motivo: r.pendiente })),
  };
  if (resumen.registrosOrigen !== equipos.length + duplicadas + pendientes.length) throw Error('No se concilian las filas.');
  if (new Set(equipos.map(r => claveSerie(r.serie))).size !== equipos.length) throw Error('Hay series duplicadas en la salida.');
  const destino = new ExcelJS.Workbook();
  destino.creator = 'SIGMA';
  const s = destino.addWorksheet('Equipos');
  s.addRow(['Numero de serie', 'Tipo de equipo', 'Marca', 'Modelo', 'Estado calibracion', 'Estado operatividad', 'Ubicacion', 'Codigo interno de origen', 'Detalle', 'Programa destino (referencia)', 'Vencimiento fuente (solo referencia)', 'Ultimo servicio fuente (referencia)', 'Origen y fila']);
  equipos.forEach(r => s.addRow([r.serie, r.tipo, r.marca, r.modelo, r.estadoCalibracion, r.estadoOperatividad, r.ubicacion, r.codigo, [r.detalle, r.notas].filter(Boolean).join(' | '), 'SM', r.vencimiento, r.ultima, r.fuentes.map(f => `${f.hoja}:${f.fila}`).join(' | ')]));
  estilo(s, [25, 42, 24, 28, 24, 24, 22, 25, 65, 24, 26, 26, 62]);
  // Las series se escriben como texto, no como números; se preservan ceros, puntos y guiones.
  s.getColumn(1).numFmt = '@';
  s.getColumn(1).eachCell((c, i) => { if (i > 1 && typeof c.value !== 'string') throw Error('Serie no textual'); });
  const rs = destino.addWorksheet('LEEME');
  const instrucciones = [
    ['Concepto', 'Detalle'], ['Destino EXCLUSIVO', 'San Martín, código SM. El Excel NO impone el espacio: la aplicación usa el espacio activo de la sesión. NO subir desde CV, MINSUR ni un contexto global.'],
    ['Carga', 'Ingresar como owner a San Martín → Equipos → Importar Excel. Seleccionar este archivo; el importador lee solamente la primera hoja (Equipos).'],
    ['Resumen', `${registros.length} filas de artículos de 3 hojas = ${equipos.length} identificadores únicos + ${duplicadas} repeticiones consolidadas + ${pendientes.length} filas pendientes.`],
    ['Estado del entregable', resumen.equiposPendientes ? 'Hay equipos pendientes: revisar la pestaña Pendientes. No declarar que todo el inventario quedó cargado.' : `Todos los equipos y accesorios están representados; las repeticiones se consolidan. ${resumen.muestrasSeparadas} muestras microbiológicas se separaron del catálogo de equipos. Verificar después el resultado real de importación.`],
    ['Equipos existentes', 'El importador omite cualquier serie que ya exista en SM, incluso desactivada. No actualiza ni reactiva equipos existentes. No mueve equipos de otros espacios.'],
    ['Calibración', 'El importador actual NO guarda fechas ni certificados. No se inventan certificados ni se marca vigente solo por una fecha. Se conserva vencimiento/último servicio como referencia en este archivo. Revisar y cargar los certificados por el flujo de la aplicación.'],
    ['Operatividad', 'Inoperativo solo cuando la fuente prioritaria informa una falla o inoperatividad; el resto queda pendiente_revision, sin afirmar que está operativo.'],
    ['Ubicación', 'LABORATORIO cuando está indicado; el resto ALMACEN como clasificación técnica de importación, pendiente de confirmación física. No equivale a un traslado.'],
    ['Prioridad de duplicados', 'SMCG-2026 > EQUIPOS POR CAMBIO TECNOLOGICO > codigos. No se sobreescriben modelos/marcas actuales con históricos. Conflictos conserva las diferencias.'],
    ['Identificación', 'Se deduplica por serie sin distinguir mayúsculas y recortando extremos. No se eliminan guiones, puntos ni espacios internos. Serie/modelo se separa SOLO en dosímetros. Sensores usan su serie Pxxxxxx.'],
    ['Artículos sin serie', opciones.incluirSinSerie ? 'Morral SKC: SM-CODIGOS-0042. Maletas: SM-CODIGOS-0044. Son identificadores internos asignados para importar, NO números de serie del fabricante. Cada uno representa la fila/lote original; el Excel no detalla cantidades individuales.' : 'Los artículos sin serie ni código quedan separados hasta identificarlos.'],
    ['Accesorios y cantidades', 'Las filas con accesorios se incluyen; accesorios descritos dentro de un equipo se conservan como detalle, no se duplican como equipos nuevos. Las cantidades agrupadas/mezcladas no se multiplican sin identificadores individuales.'],
    ['Limitación de plantilla', 'Código, detalle, fechas, origen y destino son de referencia: el importador no los persiste. Sí importa serie, tipo, marca, modelo y estados/ubicación. Guardar este libro como inventario de respaldo.'],
    ['Fecha 99972', '27-07-207 corregida a 27/07/2027 por confirmación del solicitante.'],
    ['Fecha 6652', '402/2027 es inválida y no fue corregida sin confirmación. Serie incluida sin vencimiento confirmado.'],
    ['Control posterior', `Guardar resultado de importación. creados + omitidos deben sumar ${equipos.length}, sin errores. Exportar SM para contrastar las series; los omitidos se revisan porque pueden estar inactivos.`],
    ['SHA256 origen', resumen.sha256Fuente], ['No ejecutado', 'Este archivo se preparó sin conexión a producción ni cambios en ninguna base de datos.'],
  ];
  instrucciones.forEach(r => rs.addRow(r)); estilo(rs, [32, 135]);
  const tr = destino.addWorksheet('Trazabilidad');
  tr.addRow(['Hoja origen', 'Fila origen', 'Serie resuelta', 'Tipo', 'Marca', 'Modelo', 'Código', 'Vencimiento fuente', 'Vencimiento interpretado', 'Último servicio', 'Estado original', 'Notas', 'Detalle accesorios', 'Resultado', 'Avisos']);
  registros.forEach(r => tr.addRow([r.hoja, r.fila, r.serie, r.tipo, r.marca, r.modelo, r.codigo, r.vencimientoOriginal, r.vencimiento, r.ultima, r.estadoFuente, r.notas, r.detalle, r.pendiente || (equipos.find(e => claveSerie(e.serie) === claveSerie(r.serie))?.hoja === r.hoja && equipos.find(e => claveSerie(e.serie) === claveSerie(r.serie))?.fila === r.fila ? 'Incluido' : 'Duplicado consolidado'), r.avisos.join(' | ')]));
  estilo(tr);
  const ps = destino.addWorksheet('Pendientes');
  ps.addRow(['Hoja', 'Fila', 'Tipo', 'Serie/código', 'Motivo']);
  pendientes.forEach(r => ps.addRow([r.hoja, r.fila, r.tipo, r.serie || r.codigo, r.pendiente])); estilo(ps, [42, 12, 52, 25, 110]);
  const cs = destino.addWorksheet('Conflictos');
  cs.addRow(['Serie', 'Campo', 'Valor elegido', 'Valor alterno', 'Fuente elegida', 'Fuente alterna']);
  conflictos.forEach(r => cs.addRow(Object.values(r))); estilo(cs, [25, 20, 45, 45, 52, 52]);
  const vs = destino.addWorksheet('Filas sin equipo');
  vs.addRow(['Hoja', 'Fila', 'Motivo']); filasNoEquipo.forEach(r => vs.addRow(Object.values(r))); estilo(vs, [42, 12, 110]);
  fuente.worksheets.forEach((original, i) => {
    const copia = destino.addWorksheet(`Origen ${i + 1}`);
    for (let fila = 1; fila <= original.rowCount; fila++) copia.addRow(Array.from({ length: original.columnCount }, (_, col) => texto(original.getRow(fila).getCell(col + 1).value)));
    copia.columns.forEach(c => { c.width = 28; c.alignment = { wrapText: true, vertical: 'top' }; });
  });
  await fs.mkdir(salida, { recursive: true });
  const archivo = path.join(salida, 'SAN_MARTIN_EQUIPOS_IMPORTAR.xlsx');
  await destino.xlsx.writeFile(archivo);
  await fs.writeFile(path.join(salida, 'resumen-san-martin.json'), JSON.stringify(resumen, null, 2) + '\n');
  return { archivo, resumen };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const valor = k => args[args.indexOf(k) + 1];
  if (!args.includes('--entrada') || !args.includes('--salida') || !valor('--entrada') || !valor('--salida')) {
    console.error('Uso: node scripts/preparar-equipos-san-martin.mjs --entrada "archivo.xlsx" --salida "carpeta" [--incluir-historicos] [--incluir-sin-serie]');
    process.exitCode = 1;
  } else {
    try {
      const { archivo, resumen } = await preparar(path.resolve(valor('--entrada')), path.resolve(valor('--salida')), { incluirHistoricos: args.includes('--incluir-historicos'), incluirSinSerie: args.includes('--incluir-sin-serie'), incluirMuestras: args.includes('--incluir-muestras') });
      console.log(JSON.stringify({ archivo, ...resumen }, null, 2));
    } catch (error) { console.error(`No se generó la plantilla: ${error.message}`); process.exitCode = 1; }
  }
}
