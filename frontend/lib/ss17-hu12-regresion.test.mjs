import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { seleccionarSerie, serieDeSeleccion } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/seleccion-serie.ts';
import { mostrarAvisoMuestreo, agruparAvisos } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/avisos-calidad.ts';
import { SIGLAS } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/siglas.ts';
import { nombreSigla } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/siglas.ts';
import { evaluarCalidad } from '../../backend/src/modules/analisis-gases/calidad-medicion.ts';

const series = [
  { equipo: 'A', gas: 'O2', lecturas: 1000 },
  { equipo: 'A', gas: 'PID', lecturas: 50 },
  { equipo: 'B', gas: 'PID', lecturas: 80 },
  { equipo: 'B', gas: 'H2S', lecturas: 200 },
];
test('DEF-41: ?gas=PID sin equipo conserva PID pese a tener O2 más lecturas', () => {
  assert.deepEqual(seleccionarSerie(series, '', 'PID'), series[1]);
});
test('DEF-41: cambiar solo el gas cambia la serie, su equipo y la fuente que se consultará', () => {
  assert.equal(seleccionarSerie(series, '', 'O2').gas, 'O2');
  assert.equal(seleccionarSerie(series, '', 'PID').gas, 'PID');
  assert.equal(seleccionarSerie(series, '', 'H2S').gas, 'H2S');
});
test('DEF-41: un equipo explícito tiene prioridad; sin gas compatible usa el disponible en él', () => {
  assert.deepEqual(seleccionarSerie(series, 'A', 'PID'), series[1]);
  assert.deepEqual(seleccionarSerie(series, 'A', 'H2S'), series[0]);
  assert.deepEqual(seleccionarSerie(series, 'ausente', 'PID'), series[1]);
});
test('DEF-41: cambiar de gas conserva el detector predeterminado aunque otro tenga más lecturas de ese gas', () => {
  const inicial = seleccionarSerie(series, '', '');
  const elegida = seleccionarSerie(series, '', 'PID');
  assert.equal(elegida.equipo, inicial.equipo);
  assert.equal(elegida.gas, 'PID');
  assert.equal(elegida.lecturas, 50);
});
test('DEF-41: con igual número de lecturas cambia O2 por PID sin exigir equipo en la URL', () => {
  const iguales = [
    { equipo: 'A', gas: 'O2', lecturas: 91 },
    { equipo: 'A', gas: 'PID', lecturas: 91 },
  ];
  assert.deepEqual(seleccionarSerie(iguales, '', ''), iguales[0]);
  assert.deepEqual(seleccionarSerie(iguales, '', 'PID'), iguales[1]);
});
test('DEF-41: un enlace a un gas ausente del detector predeterminado encuentra un detector compatible', () => {
  assert.deepEqual(seleccionarSerie(series, '', 'H2S'), series[3]);
});
test('DEF-41: selección predeterminada, gases desconocidos y lista vacía sin mutar entradas', () => {
  const antes = JSON.stringify(series);
  assert.deepEqual(seleccionarSerie(series, '', ''), series[0]);
  assert.deepEqual(seleccionarSerie(series, '', 'desconocido'), series[0]);
  assert.equal(seleccionarSerie([], '', 'PID'), undefined);
  assert.equal(JSON.stringify(series), antes);
});
test('DEF-41: no muestra datos/fuente/avisos del gas anterior durante la carga ni tras un error', () => {
  assert.equal(serieDeSeleccion(series[0], 'A|O2', 'A|PID', false), null);
  assert.equal(serieDeSeleccion(series[0], 'A|O2', 'A|O2', true), null);
  assert.equal(serieDeSeleccion(series[1], 'A|PID', 'A|PID', false), series[1]);
});
test('DEF-40: 94/250 min y cadencia deficiente producen dos motivos distintos, sin tercer aviso duplicado', () => {
  const calidad = evaluarCalidad(250, 94, 10, { intervaloMin: 60, cadenciaMaxMin: 5 });
  assert.equal(calidad.motivos.length, 2);
  assert.equal(mostrarAvisoMuestreo(38, calidad.motivos), false);
  assert.equal(calidad.motivos.filter(m => m.startsWith('Cobertura insuficiente:')).length, 1);
  const r = agruparAvisos(calidad.motivos.map((contenido, i) => ({ clave: `motivo-${i}`, tono: 'amber', contenido })));
  assert.equal(r.visibles.length + r.agrupados.length, 2);
});
test('DEF-40: cobertura muy corta/no disponible tampoco se repite; la cadencia se conserva', () => {
  for (const min of [0, 30, 59]) {
    const calidad = evaluarCalidad(250, min, 10, { intervaloMin: 60, cadenciaMaxMin: 5 });
    assert.equal(mostrarAvisoMuestreo(Math.round(min / 250 * 100), calidad.motivos), false);
    assert(calidad.motivos.some(m => m.startsWith('Cadencia insuficiente:')));
  }
});
test('DEF-40: conserva el respaldo de cobertura cuando no llega ese diagnóstico del backend', () => {
  assert.equal(mostrarAvisoMuestreo(38, []), true);
  assert.equal(mostrarAvisoMuestreo(38, ['Cadencia insuficiente: lectura cada 10 min']), true);
  assert.equal(mostrarAvisoMuestreo(50, []), false);
  assert.equal(mostrarAvisoMuestreo(null, []), false);
});
test('DEF-40: el redondeo de 49,5 a 50 % no elimina ni duplica el motivo del backend', () => {
  for (const porcentaje of [49.5, 49.9, 50]) {
    const calidad = evaluarCalidad(250, 250 * porcentaje / 100, 1, { intervaloMin: 60, cadenciaMaxMin: 5 });
    const motivos = calidad.motivos.filter(m => m.startsWith('Cobertura insuficiente:'));
    assert.equal(motivos.length, porcentaje < 50 ? 1 : 0);
    assert.equal(mostrarAvisoMuestreo(Math.round(porcentaje), calidad.motivos), false);
  }
});
test('DEF-42: todas las siglas reportadas tienen nombre y definición accesibles al glosario', () => {
  for (const clave of ['COV', 'PID', 'IA', 'O₂', 'D.S.', 'ACGIH']) {
    assert(SIGLAS[clave].nombre.length > 3, clave);
    assert(SIGLAS[clave].definicion.length > 20, clave);
  }
});
test('DEF-42: el glosario explica las fórmulas de todos los gases del selector y sus alias de archivo', () => {
  for (const [formula, alias] of [['O₂', 'O2'], ['H₂S', 'H2S'], ['SO₂', 'SO2'], ['CO₂', 'CO2'], ['NO₂', 'NO2']]) {
    assert(SIGLAS[formula].nombre.length > 3, formula);
    assert(SIGLAS[formula].definicion.includes(alias), alias);
  }
  assert.match(SIGLAS.CO.nombre, /Monóxido de carbono/);
});
test('OBS-205: el promedio medido se distingue del límite STEL', () => {
  assert.match(SIGLAS.STEL.definicion, /se compara con el límite STEL/);
  assert.match(SIGLAS.STEL.definicion, /no la medición/);
});

test('DEF-44: la pregunta frecuente real dirige a Configuración y no ofrece alternar bajo indicadores', () => {
  const codigo = ts.transpileModule(readFileSync(new URL('../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/Glosario.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const real = createRequire(import.meta.url);
  const mocks = {
    './formato': { fmtMinutos: String, fmtValor: String, gasLabel: String },
    './destacar': {}, './grafico-exposicion': { idGraficoTrazo: x => x, ID_GRAFICO_COMBINADO: 'grafico' },
    './ui': {}, './siglas': { nombreSigla },
    // SS-17: el glosario posiciona su ayuda con este módulo; aquí solo se leen
    // las preguntas frecuentes, que no lo usan, y el alias @/ no resuelve con require.
    '@/lib/posicion-ayuda': { posicionAyuda: () => ({}) },
  };
  const modulo = { exports: {} };
  runInNewContext(codigo, { exports: modulo.exports, require: k => k in mocks ? mocks[k] : real(k) });
  const texto = modulo.exports.preguntasFrecuentes().find(p => p.clave === 'limites').respuesta;
  assert.match(texto, /usuarios autorizados para configurar.*Configuración.*Límites del equipo/);
  assert.match(texto, /Si no tienes acceso, solicita esta información al responsable del espacio/);
  assert.doesNotMatch(texto, /Debajo de los indicadores|puedes alternar|juego elegido/);
});
