import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { fechasCalendarioDeJornadas } from '../modules/monitoreo/rango-agrupacion.ts';

const requireReal = createRequire(import.meta.url);
function cargar(ruta, mocks) {
  const code = ts.transpileModule(readFileSync(new URL(ruta, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const modulo = { exports: {} };
  runInNewContext(code, { exports: modulo.exports, require: k => mocks[k] ?? requireReal(k), URLSearchParams });
  return modulo.exports;
}

test('DEF-48: fechas de calendario no cambian y el objeto original se conserva', () => {
  const params = { desde: '2026-01-01', hasta: '2026-01-31', agrupacion: 'dia', equipo: 'A', gas: 'CO' };
  assert.deepEqual(fechasCalendarioDeJornadas(params), params);
  assert.notEqual(fechasCalendarioDeJornadas(params), params);
});
test('DEF-48: extrae el día local en ambos extremos sin convertir huso horario', () => {
  const params = { desde: '2026-01-01T00:01', hasta: '2026-01-31T23:59', agrupacion: 'turno', inicioTurno: '06:00', horasTurno: 12 };
  assert.deepEqual(fechasCalendarioDeJornadas(params), { ...params, desde: '2026-01-01', hasta: '2026-01-31' });
  assert.equal(params.hasta, '2026-01-31T23:59');
  assert.equal(fechasCalendarioDeJornadas({ desde: '2026-01-01T00:00:00.000', hasta: '2026-01-31T23:59:59' }).hasta, '2026-01-31');
});
test('DEF-48: no inventa fechas para entradas vacías o mal formadas', () => {
  for (const valor of ['', 'no-es-fecha', '31/01/2026', '2026-01-31T24:00', '2026-01-31T23:69']) {
    assert.equal(fechasCalendarioDeJornadas({ desde: valor, hasta: valor }).hasta, valor);
  }
});
test('DEF-48: el componente real envía fechas de calendario mediante el cliente real en día y turno', async () => {
  for (const agrupacion of ['dia', 'turno']) {
    const solicitudes = [], efectos = [];
    const api = cargar('../modules/monitoreo/analisis-datos.api.ts', {
      '@/lib/api': { apiFetch: async url => { solicitudes.push(url); return []; } },
      './export.api': {}, './rango-agrupacion': { fechasCalendarioDeJornadas },
    });
    const valores = [agrupacion, '06:00', 12, null];
    const { JornadasAgrupadas } = cargar('../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/JornadasAgrupadas.tsx', {
      react: { useState: () => [valores.shift(), () => {}], useEffect: fn => efectos.push(fn) },
      'next/navigation': { useParams: () => ({ codigo: 'SS18' }) },
      '@/lib/api': { getErrorMessage: String },
      '@/modules/monitoreo/analisis-datos.api': api, './ui': {},
    });
    JornadasAgrupadas({ desde: '2026-01-01', hasta: '2026-01-31T23:59', equipo: 'A', gas: 'CO' });
    for (const efecto of efectos) efecto();
    await Promise.resolve();
    assert.equal(solicitudes.length, 1);
    const query = new URL(solicitudes[0], 'http://localhost').searchParams;
    assert.equal(query.get('desde'), '2026-01-01');
    assert.equal(query.get('hasta'), '2026-01-31');
    assert.equal(query.get('agrupacion'), agrupacion);
    assert.equal(query.get('inicioTurno'), '06:00');
    assert.equal(query.get('horasTurno'), '12');
    assert.equal(query.get('equipo'), 'A');
    assert.equal(query.get('gas'), 'CO');
  }
});
