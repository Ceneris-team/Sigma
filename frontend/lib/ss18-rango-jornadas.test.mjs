import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { fechasCalendarioDeJornadas, paginaDeJornadas } from '../modules/monitoreo/rango-agrupacion.ts';
import { errorRangoAnalisis } from '../modules/monitoreo/rango-analisis.ts';

const requireReal = createRequire(import.meta.url);
function cargar(ruta, mocks) {
  const code = ts.transpileModule(readFileSync(new URL(ruta, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const modulo = { exports: {} };
  runInNewContext(code, { exports: modulo.exports, require: k => mocks[k] ?? requireReal(k), URLSearchParams });
  return modulo.exports;
}

test('OBS-224: el rango invertido muestra un único aviso antes de montar la tabla', () => {
  const desde = '2026-05-01', hasta = '2026-01-01';
  const { default: pagina } = cargar('../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/jornadas/page.tsx', {
    react: { useState: valor => [valor], useMemo: fn => fn() },
    '@/lib/api': {}, '@/modules/monitoreo/analisis-datos.api': {},
    '@/components/fichas-plantilla/PlantillaPanelUi': { PlantillaError: 'alert' },
    '../TablaHoras': {}, '../SeguridadJornadas': {}, '../JornadasAgrupadas': {}, '../ui': {},
    '../ModuloGases': { useModuloGases: () => ({ desde, hasta, resumen: { series: [{}] } }) },
    '@/modules/monitoreo/AccesoAnalisisDatos': { useSoloConsultaGases: () => false },
    '@/modules/monitoreo/rango-analisis': { errorRangoAnalisis },
  });
  const aviso = pagina();
  assert.equal(aviso.type, 'alert');
  assert.equal(aviso.props.children, errorRangoAnalisis(desde, hasta));
});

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
test('CP-410: 121 fechas abren en las últimas 93 y las 28 anteriores siguen disponibles', () => {
  const rango = ['2026-01-01T00:00', '2026-05-01T23:59'];
  assert.deepEqual(paginaDeJornadas(...rango), { desde: '2026-01-29', hasta: '2026-05-01', paginas: 2 });
  assert.deepEqual(paginaDeJornadas(...rango, 1), { desde: '2026-01-01', hasta: '2026-01-28', paginas: 2 });
});

test('DEF-53: los periodos cubren exactamente el rango, incluido el 29 de febrero', () => {
  const fecha = dia => new Date(Date.UTC(2024, 0, dia)).toISOString().slice(0, 10);
  for (const dias of [1, 92, 93, 94, 186, 187, 366]) {
    const paginas = Math.ceil(dias / 93);
    for (let i = 0; i < paginas; i++) {
      assert.deepEqual(paginaDeJornadas(fecha(1), fecha(dias), i), {
        desde: fecha(Math.max(1, dias - 93 * i - 92)), hasta: fecha(dias - 93 * i), paginas,
      });
    }
  }
});

test('DEF-53: un rango inválido no se convierte en un periodo válido', () => {
  for (const desde of ['2026-02-30', '2027-01-01', '']) {
    assert.deepEqual(paginaDeJornadas(desde, '2026-12-31'), { desde, hasta: '2026-12-31', paginas: 1 });
  }
});

test('DEF-48 y CP-410: el componente y el cliente envían fechas de calendario por periodo', async () => {
  for (const agrupacion of ['dia', 'turno']) {
    const solicitudes = [], efectos = [];
    const api = cargar('../modules/monitoreo/analisis-datos.api.ts', {
      '@/lib/api': { apiFetch: async url => { solicitudes.push(url); return []; } },
      './export.api': {}, './rango-agrupacion': { fechasCalendarioDeJornadas },
    });
    let valores;
    let seleccion;
    const { JornadasAgrupadas } = cargar('../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/JornadasAgrupadas.tsx', {
      react: { useState: inicial => [valores.shift() ?? inicial, valor => { seleccion = valor; }], useEffect: fn => efectos.push(fn) },
      'next/navigation': { useParams: () => ({ codigo: 'SS18' }) },
      '@/lib/api': { getErrorMessage: String },
      '@/modules/monitoreo/rango-agrupacion': { paginaDeJornadas },
      '@/modules/monitoreo/analisis-datos.api': api, './ui': {},
    });
    const render = (hasta, equipo = 'A') => {
      valores = [agrupacion, '06:00', 12, null, seleccion];
      const vista = JornadasAgrupadas({ desde: '2026-01-01', hasta, equipo, gas: 'CO' });
      for (const efecto of efectos.splice(0)) efecto();
      return vista.props.children.find(hijo => hijo?.type === 'nav');
    };
    assert.equal(render('2026-01-31T23:59'), undefined);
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
    const ultimaConsulta = () => new URL(solicitudes.at(-1), 'http://localhost').searchParams;
    const nav = render('2026-05-01');
    assert.equal(ultimaConsulta().get('desde'), '2026-01-29');
    assert.equal(nav.props.children[2].props.disabled, true);
    nav.props.children[0].props.onClick();
    const anterior = render('2026-05-01');
    assert.equal(ultimaConsulta().get('hasta'), '2026-01-28');
    assert.equal(anterior.props.children[0].props.disabled, true);
    render('2026-05-01', 'B');
    assert.equal(ultimaConsulta().get('desde'), '2026-01-29');
    assert.equal(ultimaConsulta().get('equipo'), 'B');
  }
});
