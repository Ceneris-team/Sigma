import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const real = createRequire(import.meta.url);
function cargar(nombre, mocks = {}, ventana = {}) {
  const codigo = ts.transpileModule(readFileSync(new URL(`../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/${nombre}.tsx`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const modulo = { exports: {} };
  runInNewContext(codigo, { window: ventana, exports: modulo.exports, require: k => mocks[k] ?? real(k) });
  return modulo.exports;
}
const { DetectoresDuplicados } = cargar('DetectoresDuplicados');
const { BarraFiltros } = cargar('BarraFiltros', {
  './ui': {},
  './formato': { ORIGEN: { blackline: {} }, fmtEntero: String, gasLabel: String },
});
const { IdentificarDetectores } = cargar('IdentificarDetectores', {
  './DetectoresDuplicados': { DetectoresDuplicados },
  './formato': { ORIGEN: { blackline: { nombre: 'Blackline' }, crowcon: { nombre: 'Crowcon' }, hanwei: { nombre: 'Hanwei' } } },
});
const a = { id: 'a', numeroSerie: 'SS21-X-AMB', marca: 'Blackline', nombreModelo: 'G7-A', activo: true };

function verificarEtiqueta(html, nombre, cantidad) {
  const etiquetas = [...html.matchAll(/<label[^>]* for="([^"]+)"[^>]*>([^<]+)<\/label>/g)]
    .filter(([, , texto]) => texto.trim() === nombre);
  assert.equal(etiquetas.length, cantidad);
  const ids = etiquetas.map(([, id]) => id);
  assert.equal(new Set(ids).size, cantidad);
  return ids.map(id => {
    const campos = html.match(/<select\b[^>]*>/g).filter(campo => campo.includes(`id="${id}"`));
    assert.equal(campos.length, 1);
    assert.doesNotMatch(campos[0], /aria-label(?:ledby)?=/);
    return campos[0];
  });
}

test('SS-16 CP-440: Equipo y Gas conservan su rótulo al cambiar las opciones', () => {
  for (const equipo of ['QA-SS16-CROWCON-001', 'BL-002']) {
    const html = renderToStaticMarkup(createElement(BarraFiltros, {
      equipo, equipos: [{ equipo }], gas: 'CO', gases: [{ gas: 'CO', lecturas: 360 }],
    }));
    verificarEtiqueta(html, 'Equipo', 1);
    verificarEtiqueta(html, 'Gas', 1);
  }
});

test('SS-16 CP-440: cada selector de catálogo describe su propio archivo en un lote', () => {
  const archivos = ['turno1.csv', 'turno2.csv'];
  const pendientes = archivos.map((archivo, i) => ({
    clave: `archivo:${i}`, origen: 'crowcon', numeroSerie: null, archivos: [archivo],
  }));
  const html = renderToStaticMarkup(createElement(IdentificarDetectores, {
    revision: { pendientes, catalogo: [{ ...a, marca: 'Crowcon' }] }, elecciones: {},
  }));
  verificarEtiqueta(html, 'Detector del catálogo', 2).forEach((campo, i) => {
    const [, id] = campo.match(/aria-describedby="([^"]+)"/);
    const descripcion = html.match(/<p\b[^>]*>[^<]*<\/p>/g).find(p => p.includes(`id="${id}"`));
    assert.ok(descripcion?.endsWith(`>${archivos[i]}</p>`));
  });
});
const b = { ...a, id: 'b', numeroSerie: 'ss21-x-amb ', nombreModelo: 'G7-B' };
const props = { detectores: [a, b], puedeEditar: true, deshabilitado: false, onDesactivar() {}, onRevisar() {} };
function elementos(n) {
  if (!n || typeof n !== 'object') return [];
  return [n, ...[n.props?.children].flat(Infinity).flatMap(elementos)];
}

test('SS-302: la alerta real muestra los dos equipos del inventario y su estado', () => {
  const html = renderToStaticMarkup(createElement(IdentificarDetectores, {
    revision: { catalogo: [a, b], pendientes: [{ clave: 'blackline:SS21-X-AMB', numeroSerie: a.numeroSerie, origen: 'blackline', motivo: 'ambiguo', archivos: ['STEL.xlsx'] }] },
    elecciones: {}, deshabilitado: false, onCambiar() {}, puedeEditarDuplicados: true, onDesactivarDuplicado() {}, onRevisarDuplicados() {},
  }));
  assert.match(html, /G7-A/); assert.match(html, /G7-B/);
  assert.match(html, /Blackline/); assert.match(html, /Activo/);
  assert.match(html, /Desactivar este duplicado/); assert.match(html, /Volver a revisar/);
  assert.doesNotMatch(html, /href=.*equipos/);
});
test('SS-302: quien no puede editar ve los duplicados y cómo solicitar su resolución', () => {
  const html = renderToStaticMarkup(createElement(DetectoresDuplicados, { ...props, puedeEditar: false }));
  assert.match(html, /G7-A/); assert.match(html, /G7-B/);
  assert.doesNotMatch(html, /Desactivar este duplicado/);
  assert.match(html, /permiso para editar equipos/);
  assert.match(html, /Volver a revisar/);
});
test('SS-302: desactivar envía el identificador correcto y revisar es una acción separada', () => {
  let aceptar = false;
  const { DetectoresDuplicados } = cargar('DetectoresDuplicados', {}, {
    confirm(mensaje) {
      assert.match(mensaje, /G7-B/);
      assert.match(mensaje, /reiniciará la selección/);
      return aceptar;
    },
  });
  let elegido = null, revisiones = 0;
  const tree = DetectoresDuplicados({ ...props, onDesactivar: id => { elegido = id; }, onRevisar: () => revisiones++ });
  const botones = elementos(tree).filter(n => n.type === 'button');
  botones.find(n => n.props['aria-label']?.endsWith('(b)')).props.onClick();
  assert.equal(elegido, null); assert.equal(revisiones, 0);
  aceptar = true;
  botones.find(n => n.props['aria-label']?.endsWith('(b)')).props.onClick();
  assert.equal(elegido, 'b'); assert.equal(revisiones, 0);
  botones.find(n => n.props.children === 'Volver a revisar').props.onClick();
  assert.equal(revisiones, 1);
});
test('SS-302: durante una operación las acciones quedan deshabilitadas', () => {
  const html = renderToStaticMarkup(createElement(DetectoresDuplicados, { ...props, deshabilitado: true }));
  assert.equal((html.match(/disabled=""/g) ?? []).length, 3);
});
