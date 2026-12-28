import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const jsx = (type, props) => ({ type, props });
function cargar(nombre, dependencias = {}) {
  const fuente = readFileSync(new URL(nombre, import.meta.url), 'utf8');
  const compilado = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  const modulos = { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, ...dependencias };
  runInNewContext(compilado, { exports, require: nombre => {
    if (!(nombre in modulos)) throw Error(`Dependencia inesperada: ${nombre}`);
    return modulos[nombre];
  } });
  return exports;
}
function texto(n) {
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n !== 'object') return String(n);
  if (Array.isArray(n)) return n.map(texto).join('');
  return texto(n.props?.children);
}
function buscar(n, predicado) {
  if (!n || typeof n !== 'object') return null;
  if (Array.isArray(n)) { for (const hijo of n) { const r = buscar(hijo, predicado); if (r) return r; } return null; }
  return predicado(n) ? n : buscar(n.props?.children, predicado);
}
const formato = cargar('./formato.ts', { './siglas': { nombreSigla: s => s } });

test('Hanwei está habilitado en el selector y solicita el formato real .xls/.xlsx', () => {
  const { SelectorMarca } = cargar('./SelectorMarca.tsx', { './formato': formato, '@tabler/icons-react': { IconCheck: 'IconCheck' } });
  const elecciones = [];
  const arbol = SelectorMarca({ valor: null, onElegir: origen => elecciones.push(origen) });
  const boton = buscar(arbol, n => n.type === 'button' && texto(n).includes('Hanwei'));
  assert(boton); assert.equal(boton.props.disabled, false);
  boton.props.onClick(); assert.deepEqual(elecciones, ['hanwei']);
  assert.equal(formato.ORIGEN.hanwei.extension, '.xls,.xlsx');
  assert.equal(formato.EXPORTS_CONSOLA.hanwei[0].tipo, 'hanwei');
});

test('una serie ausente se puede resolver seleccionando un Hanwei activo del mismo catálogo', () => {
  const { IdentificarDetectores } = cargar('./IdentificarDetectores.tsx', { react: { useId: () => 'hanwei' }, './formato': formato, './DetectoresDuplicados': { DetectoresDuplicados: 'Duplicados' } });
  const cambios = [];
  const arbol = IdentificarDetectores({ revision: {
    pendientes: [{ clave: 'archivo:0', origen: 'hanwei', numeroSerie: null, archivos: ['DATOS_HANWEI.xls'] }],
    catalogo: [{ id: 'hw-1', numeroSerie: 'HW-001', marca: 'Hanwei', activo: true }, { id: 'bl-1', numeroSerie: 'BL-001', marca: 'Blackline', activo: true }],
  }, elecciones: {}, deshabilitado: false, onCambiar: e => cambios.push(e) });
  assert.match(texto(arbol), /Hanwei: identifica el detector/);
  assert.match(texto(arbol), /HW-001/); assert.doesNotMatch(texto(arbol), /BL-001/);
  const select = buscar(arbol, n => n.type === 'select');
  select.props.onChange({ target: { value: 'hw-1' } });
  assert.equal(cambios[0].equipoId, 'hw-1');
});

test('los avisos de filas omitidas se muestran también cuando sí hubo lecturas nuevas', () => {
  const { ResumenLote } = cargar('./ResumenLote.tsx', { './formato': formato });
  const arbol = ResumenLote({ archivos: [{ nombreArchivo: 'DATOS_HANWEI.xls', tipoExport: 'hanwei',
    error: null, nota: '10040 canales sin gas y 2 filas Alarm OL omitidas.',
    importacion: { filasTotal: 60240, filasImportadas: 50198, filasDuplicadas: 0 },
  }] });
  assert.match(texto(arbol), /10040 canales sin gas y 2 filas Alarm OL omitidas/);
  assert.match(texto(arbol), /DATOS_HANWEI.xls/);
});
