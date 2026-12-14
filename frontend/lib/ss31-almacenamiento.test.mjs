import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const real = createRequire(import.meta.url);
const codigo = ts.transpileModule(readFileSync(new URL('../components/espacios/panel/AlmacenamientoPanel.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const modulo = { exports: {} };
runInNewContext(codigo, { exports: modulo.exports, require: k => k.startsWith('@/') || k.includes('/ui/') ? {} : real(k) });
const { ResumenAlmacenamiento, mostrarBytes } = modulo.exports;
const MIB = 1024 * 1024;
const dato = { nombre: 'Minsur', tenantId: 'tenant-a', usadosBytes: MIB, cuotaBytes: 10 * MIB, disponiblesBytes: 9 * MIB, porcentaje: 10,
  discoBytes: MIB, originalesBytes: 0, imagenesBytes: 0, cuarentenaBytes: 0, archivosEnCuarentena: 0, archivosNoDisponibles: 0,
  maxArchivoBytes: 25 * MIB, maxPeticionBytes: 100 * MIB, medidoEn: '2026-12-14T16:00:00Z' };
const render = cambios => renderToStaticMarkup(createElement(ResumenAlmacenamiento, { dato: { ...dato, ...cambios } }));

test('SS-31: muestra organización, consumo, disponibles, límites y unidad de medida', () => {
  const html = render({});
  assert.match(html, /Minsur/); assert.match(html, /1 MiB/); assert.match(html, /9 MiB disponibles/);
  assert.match(html, /25 MiB por archivo/); assert.match(html, /100 MiB por solicitud/);
  assert.doesNotMatch(html, /role="alert"/);
});
test('SS-31: avisa cerca del límite y al agotarlo sin desbordar la barra', () => {
  assert.match(render({ porcentaje: 91 }), /menos del 10 %/);
  const lleno = render({ porcentaje: 110, disponiblesBytes: 0 });
  assert.match(lleno, /Almacenamiento agotado/); assert.match(lleno, /value="100"/);
});
test('SS-31: cuarentena informa aislamiento y no ofrece descargar el archivo peligroso', () => {
  const html = render({ archivosEnCuarentena: 2, cuarentenaBytes: 2000 });
  assert.match(html, /2 archivo\(s\) aislado/); assert.match(html, /No se pueden abrir ni descargar/);
  assert.doesNotMatch(html, /href=|<a\b/);
});
test('SS-31: explica referencias ausentes y conserva unidades legibles en cero y GiB', () => {
  assert.match(render({ archivosNoDisponibles: 3 }), /3 referencia\(s\)/);
  assert.equal(mostrarBytes(0), '0 KiB'); assert.equal(mostrarBytes(1024 * MIB), '1 GiB');
});
