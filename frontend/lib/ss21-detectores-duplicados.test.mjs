import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const real = createRequire(import.meta.url);
function cargar(nombre, mocks = {}) {
  const codigo = ts.transpileModule(readFileSync(new URL(`../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/${nombre}.tsx`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const modulo = { exports: {} };
  runInNewContext(codigo, { exports: modulo.exports, require: k => mocks[k] ?? real(k) });
  return modulo.exports;
}
const { DetectoresDuplicados } = cargar('DetectoresDuplicados');
const { IdentificarDetectores } = cargar('IdentificarDetectores', {
  './DetectoresDuplicados': { DetectoresDuplicados },
  './formato': { ORIGEN: { blackline: { nombre: 'Blackline' }, crowcon: { nombre: 'Crowcon' }, hanwei: { nombre: 'Hanwei' } } },
});
const a = { id: 'a', numeroSerie: 'SS21-X-AMB', marca: 'Blackline', nombreModelo: 'G7-A', activo: true };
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
  let elegido = null, revisiones = 0;
  const tree = DetectoresDuplicados({ ...props, onDesactivar: id => { elegido = id; }, onRevisar: () => revisiones++ });
  const botones = elementos(tree).filter(n => n.type === 'button');
  botones.find(n => n.props['aria-label']?.endsWith('(b)')).props.onClick();
  assert.equal(elegido, 'b'); assert.equal(revisiones, 0);
  botones.find(n => n.props.children === 'Volver a revisar').props.onClick();
  assert.equal(revisiones, 1);
});
test('SS-302: durante una operación las acciones quedan deshabilitadas', () => {
  const html = renderToStaticMarkup(createElement(DetectoresDuplicados, { ...props, deshabilitado: true }));
  assert.equal((html.match(/disabled=""/g) ?? []).length, 3);
});
