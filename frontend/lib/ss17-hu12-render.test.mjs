import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { SIGLAS } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/siglas.ts';
import * as avisos from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/avisos-calidad.ts';
import { evaluarCalidad } from '../../backend/src/modules/analisis-gases/calidad-medicion.ts';

function vista(nombre, mocks, globales = {}) {
  const codigo = ts.transpileModule(readFileSync(new URL(`../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/${nombre}.tsx`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const real = createRequire(import.meta.url);
  const modulo = { exports: {} };
  runInNewContext(codigo, { exports: modulo.exports, require: k => k in mocks ? mocks[k] : real(k), ...globales });
  return modulo.exports;
}

test('DEF-40: el bloque real renderiza dos avisos y solo una advertencia de cobertura', () => {
  const { AvisosAgrupados } = vista('AvisosAgrupados', {
    './avisos-calidad': avisos,
    './ui': { Aviso: ({ children }) => createElement('p', null, children), Colapsable: ({ children }) => createElement('details', null, children) },
  });
  const calidad = evaluarCalidad(250, 94, 10, { intervaloMin: 60, cadenciaMaxMin: 5 });
  const lista = calidad.motivos.map((contenido, i) => ({ clave: `motivo-${i}`, tono: 'amber', contenido }));
  if (avisos.mostrarAvisoMuestreo(38, calidad.motivos)) lista.push({ clave: 'muestreo', tono: 'amber', contenido: 'Faltan lecturas en parte del periodo' });
  const html = renderToStaticMarkup(createElement(AvisosAgrupados, { avisos: lista }));
  assert.match(html, /Avisos sobre los datos \(2\)/);
  assert.equal((html.match(/Cobertura insuficiente:/g) ?? []).length, 1);
  assert.match(html, /Cadencia insuficiente:/);
  assert.doesNotMatch(html, /Faltan lecturas en parte del periodo/);
});

test('DEF-42: el glosario sin lecturas muestra las siglas, todas las fórmulas del selector y ACGIH completo', () => {
  // Fija la pestaña de glosario para probar su render, sin simular navegación de un navegador.
  const { PanelAyuda } = vista('PanelAyuda', {
    react: { useState: () => ['glosario', () => {}], useRef: () => ({ current: null }), useEffect: () => {} },
    'react-dom': { createPortal: contenido => contenido },
    './siglas': { SIGLAS },
    './Glosario': { GlosarioOrigenes: () => null, PreguntasFrecuentes: () => null },
  }, { document: { body: {}, querySelector: () => null } });
  const html = renderToStaticMarkup(createElement(PanelAyuda, { abierto: true, serie: null, onCerrar() {}, conGraficos: false, sinPuntosRojos: false }));
  for (const sigla of ['COV', 'PID', 'IA', 'O₂', 'H₂S', 'SO₂', 'CO', 'CO₂', 'NO₂', 'D.S.', 'ACGIH']) {
    assert(html.includes(`(${sigla})`), sigla);
    assert(html.includes(SIGLAS[sigla].nombre), sigla);
    assert(html.includes(SIGLAS[sigla].definicion), sigla);
  }
  assert.match(html, /American Conference of Governmental Industrial Hygienists/);
});
