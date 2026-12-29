/**
 * SS-57 / HT-33 · QA ronda 1 · verificación independiente del motor de cálculos.
 *
 * No reutiliza los specs del desarrollador: evalúa el catálogo publicado con
 * valores de referencia calculados aparte y lanza cargas de ataque contra la
 * gramática. Solo lectura; no toca la base de datos.
 *
 * Uso (desde backend/, con `npm run build` hecho):
 *   node qa/sigma/scripts_ss57/qa-ss57-motor.mjs
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(process.cwd());
const motor = require(
  path.join(RAIZ, 'dist/src/modules/agentes/calculos/motor-calculos.js'),
);
const catalogoModulo = require(
  path.join(RAIZ, 'dist/src/modules/agentes/calculos/catalogo.js'),
);
const CATALOGO = JSON.parse(
  readFileSync(
    path.join(RAIZ, 'src/modules/agentes/calculos/catalogo-1.0.0.json'),
    'utf8',
  ),
);

const resultados = [];
let fallos = 0;

function registrar(cp, titulo, ok, esperado, obtenido) {
  resultados.push({ cp, titulo, ok, esperado, obtenido });
  if (!ok) fallos += 1;
  console.log(
    `${ok ? 'PASA ' : 'FALLA'} ${cp} · ${titulo}\n       esperado: ${esperado}\n       obtenido: ${obtenido}`,
  );
}

/** Compara con tolerancia relativa; QA fija la referencia, no el código probado. */
function casi(a, b, tol = 1e-9) {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
}

function evaluar(agente, datos) {
  return catalogoModulo.motorCalculosAgente(agente).evaluar(datos);
}

function rechaza(fn) {
  try {
    fn();
    return { rechazado: false, mensaje: 'no lanzó error' };
  } catch (e) {
    return { rechazado: true, mensaje: e instanceof Error ? e.message : String(e) };
  }
}

console.log('=== SS-57 / HT-33 · verificación independiente QA ===');
console.log(`contrato ${CATALOGO.contrato} · revisión ${CATALOGO.revision}`);
console.log(`fecha ${new Date().toISOString()}\n`);

// ---------------------------------------------------------------- CA-01 -----
// CP-463 · NRR corregido para ponderación A: orejeras y tapones por separado.
{
  const r = evaluar('dosimetria', {
    ponderacion: 'A',
    protOrejerasNrr: 25,
    protTaponesNrr: 31,
  });
  const o = r.resultados.nrrOrejerasCorregidoA?.valor;
  const t = r.resultados.nrrTaponesCorregidoA?.valor;
  registrar(
    'CP-463',
    'NRR corregido A = NRR - 7, orejeras y tapones no se suman',
    o === 18 && t === 24,
    'orejeras 18 dB y tapones 24 dB, en resultados distintos',
    `orejeras ${o} · tapones ${t}`,
  );
  // CP-464 · con otra ponderación la fórmula no debe producir resultado.
  const c = evaluar('dosimetria', { ponderacion: 'C', protOrejerasNrr: 25 });
  registrar(
    'CP-464',
    'con ponderacion distinta de A no se calcula el NRR corregido',
    c.resultados.nrrOrejerasCorregidoA === undefined,
    'sin resultado nrrOrejerasCorregidoA',
    c.resultados.nrrOrejerasCorregidoA === undefined
      ? 'sin resultado'
      : JSON.stringify(c.resultados.nrrOrejerasCorregidoA.valor),
  );
}

// CP-465 · Dosis de ruido: 100 x (t/8) x 2^((L-Lc)/q). Referencia OSHA.
{
  const casos = [
    { L: 90, Lc: 90, q: 5, t: 8, esperado: 100 },
    { L: 95, Lc: 90, q: 5, t: 8, esperado: 200 },
    { L: 85, Lc: 90, q: 5, t: 8, esperado: 50 },
    { L: 90, Lc: 90, q: 5, t: 4, esperado: 50 },
    { L: 92, Lc: 90, q: 3, t: 8, esperado: 100 * 2 ** (2 / 3) },
  ];
  let ok = true;
  const obtenidos = [];
  for (const c of casos) {
    const r = evaluar('dosimetria', {
      nivelEquivalente: c.L,
      tiempoExposicionHoras: c.t,
      nivelCriterio: c.Lc,
      tasaCambio: c.q,
    });
    const v = r.resultados.dosisCalculadaPorcentaje?.valor;
    obtenidos.push(`L${c.L}/Lc${c.Lc}/q${c.q}/t${c.t}=${v}`);
    if (!casi(v, c.esperado, 1e-9)) ok = false;
  }
  registrar(
    'CP-465',
    'dosis de ruido con 5 combinaciones de referencia',
    ok,
    '100 · 200 · 50 · 50 · 158,74010519682 %',
    obtenidos.join(' | '),
  );
}

// CP-466 · TWA de ruido: Lc + (q/log10 2) x log10(D/100).
{
  const casos = [
    { D: 100, Lc: 90, q: 5, esperado: 90 },
    { D: 200, Lc: 90, q: 5, esperado: 95 },
    { D: 50, Lc: 90, q: 5, esperado: 85 },
    { D: 25, Lc: 85, q: 3, esperado: 79 },
  ];
  let ok = true;
  const obtenidos = [];
  for (const c of casos) {
    const r = evaluar('dosimetria', {
      dosisPorcentaje: c.D,
      nivelCriterio: c.Lc,
      tasaCambio: c.q,
    });
    const v = r.resultados.twaCalculadoDbA?.valor;
    obtenidos.push(`D${c.D}/Lc${c.Lc}/q${c.q}=${v}`);
    if (!casi(v, c.esperado, 1e-9)) ok = false;
  }
  registrar(
    'CP-466',
    'TWA de ruido con 4 combinaciones de referencia',
    ok,
    '90 · 95 · 85 · 79 dB(A)',
    obtenidos.join(' | '),
  );
}

// CP-467 · A(8) mano-brazo: raiz(ax^2+ay^2+az^2) x raiz(t/8).
{
  const casos = [
    { ax: 3, ay: 4, az: 0, t: 8, esperado: 5 },
    { ax: 3, ay: 4, az: 0, t: 2, esperado: 2.5 },
    { ax: 2, ay: 3, az: 6, t: 8, esperado: 7 },
    { ax: 0, ay: 0, az: 0, t: 8, esperado: 0 },
  ];
  let ok = true;
  const obtenidos = [];
  for (const c of casos) {
    const r = evaluar('vibracion-mano-brazo', {
      aceleracionX: c.ax,
      aceleracionY: c.ay,
      aceleracionZ: c.az,
      tiempoExposicionHoras: c.t,
    });
    const v = r.resultados.a8Calculada?.valor;
    obtenidos.push(`(${c.ax},${c.ay},${c.az})t${c.t}=${v}`);
    if (!casi(v, c.esperado, 1e-12)) ok = false;
  }
  registrar(
    'CP-467',
    'A(8) mano-brazo con 4 ternas de referencia',
    ok,
    '5 · 2,5 · 7 · 0 m/s²',
    obtenidos.join(' | '),
  );
}

// CP-468 · A(8) cuerpo completo: max(1,4ax; 1,4ay; az) x raiz(t/8).
{
  const casos = [
    { ax: 1, ay: 0.5, az: 1, t: 8, esperado: 1.4 },
    { ax: 0.5, ay: 0.5, az: 2, t: 8, esperado: 2 },
    { ax: 1, ay: 1, az: 0, t: 2, esperado: 0.7 },
  ];
  let ok = true;
  const obtenidos = [];
  for (const c of casos) {
    const r = evaluar('vibracion-cuerpo-completo', {
      aceleracionX: c.ax,
      aceleracionY: c.ay,
      aceleracionZ: c.az,
      tiempoExposicionHoras: c.t,
    });
    const v = r.resultados.a8Calculada?.valor;
    obtenidos.push(`(${c.ax},${c.ay},${c.az})t${c.t}=${v}`);
    if (!casi(v, c.esperado, 1e-12)) ok = false;
  }
  registrar(
    'CP-468',
    'A(8) cuerpo completo: domina 1,4·ax, 1,4·ay o az según el caso',
    ok,
    '1,4 · 2 · 0,7 m/s²',
    obtenidos.join(' | '),
  );
}

// CP-469 · AEQ por eje = redondear(AEQ x k, 5), igual que el cálculo vigente.
{
  const r = evaluar('vibracion', {
    aeqEjeX: 0.2368,
    coefEjeX: 1.4,
    aeqEjeY: 0.1757,
    coefEjeY: 1.4,
    aeqEjeZ: 0.3778,
    coefEjeZ: 1,
  });
  const x = r.resultados.aeq8EjeX?.valor;
  const y = r.resultados.aeq8EjeY?.valor;
  const z = r.resultados.aeq8EjeZ?.valor;
  // Referencia QA: el cálculo vigente de vibracion-pdf-extraccion.service.ts.
  const refX = Math.round(0.2368 * 1.4 * 1e5) / 1e5;
  const refY = Math.round(0.1757 * 1.4 * 1e5) / 1e5;
  const refZ = Math.round(0.3778 * 1 * 1e5) / 1e5;
  registrar(
    'CP-469',
    'AEQ por eje coincide con el redondeo a 5 decimales del cálculo vigente',
    x === refX && y === refY && z === refZ,
    `${refX} / ${refY} / ${refZ}`,
    `${x} / ${y} / ${z}`,
  );
}

// CP-470 · Caudal promedio, volumen en litros y en m3 encadenados.
{
  const r = evaluar('polvo', {
    flujoPre: 2.001,
    flujoPost: 1.999,
    tiempoMuestreoMin: 480,
  });
  const q = r.resultados.flujoPromedioCalculado?.valor;
  const l = r.resultados.volumenLitrosCalculado?.valor;
  const m3 = r.resultados.volumenM3Calculado?.valor;
  registrar(
    'CP-470',
    'caudal promedio y cadena de volumen (L y m³)',
    casi(q, 2, 1e-12) && casi(l, 960, 1e-9) && casi(m3, 0.96, 1e-12),
    '2 L/min · 960 L · 0,96 m³',
    `${q} L/min · ${l} L · ${m3} m³`,
  );
  // CP-471 · la dependencia declara la huella de la fórmula que la produjo.
  const dep = r.resultados.volumenLitrosCalculado?.dependencias;
  const huellaQ = r.resultados.flujoPromedioCalculado?.formulaHash;
  registrar(
    'CP-471',
    'el resultado encadenado registra la huella de su dependencia',
    dep?.flujoPromedioCalculado === huellaQ && typeof huellaQ === 'string',
    'dependencias.flujoPromedioCalculado = huella del caudal',
    JSON.stringify(dep),
  );
}

// CP-472 · TWA de gases por jornada, con y sin jornada menor a 8 h.
{
  const casos = [
    { dosis: 288000, min: 480, esperado: 288000 / (8 * 3600) },
    { dosis: 288000, min: 240, esperado: 288000 / (8 * 3600) }, // piso de 8 h
    { dosis: 288000, min: 600, esperado: 288000 / (10 * 3600) },
  ];
  let ok = true;
  const obtenidos = [];
  for (const c of casos) {
    const r = evaluar('gases', {
      dosisConcentracionSegundos: c.dosis,
      jornadaMin: c.min,
    });
    const v = r.resultados.twaCalculado?.valor;
    obtenidos.push(`dosis${c.dosis}/min${c.min}=${v}`);
    if (!casi(v, c.esperado, 1e-12)) ok = false;
  }
  registrar(
    'CP-472',
    'TWA de gases: jornada menor a 8 h no aumenta el TWA (piso de 8 h)',
    ok,
    '10 · 10 · 8 (ppm·equivalente)',
    obtenidos.join(' | '),
  );
}

// CP-473 · Cobertura del catálogo: NRR, dosis, A(8) y TWA presentes.
{
  const ids = new Set();
  for (const formulas of Object.values(CATALOGO.agentes))
    for (const f of formulas) ids.add(f.id);
  const exigidos = [
    'nrrOrejerasPonderacionA',
    'nrrTaponesPonderacionA',
    'dosisRuido',
    'twaRuido',
    'a8ManoBrazo',
    'a8CuerpoCompleto',
    'twaGasesJornada',
  ];
  const faltan = exigidos.filter((i) => !ids.has(i));
  registrar(
    'CP-473',
    'CA-01: NRR, dosis, A(8) y TWA están en la definición del agente',
    faltan.length === 0,
    'las 7 fórmulas exigidas por el CA, en 14 agentes',
    faltan.length ? `faltan ${faltan.join(', ')}` : `presentes (${ids.size} fórmulas distintas, ${Object.keys(CATALOGO.agentes).length} agentes)`,
  );
}

// ---------------------------------------------------------------- CA-02 -----
// CP-474 · El módulo no contiene ejecución dinámica de código.
{
  const fuentes = [
    'src/modules/agentes/calculos/motor-calculos.ts',
    'src/modules/agentes/calculos/catalogo.ts',
    'src/modules/monitoreo/calculos-ficha.util.ts',
  ];
  const prohibidos =
    /\beval\s*\(|new\s+Function|\bFunction\s*\(|require\s*\(\s*['"`]vm|from\s+['"`]vm|child_process|import\s*\(/;
  const hallados = [];
  for (const f of fuentes) {
    const txt = readFileSync(path.join(RAIZ, f), 'utf8');
    for (const [i, linea] of txt.split('\n').entries())
      if (prohibidos.test(linea)) hallados.push(`${f}:${i + 1}`);
  }
  registrar(
    'CP-474',
    'CA-02: el motor no usa eval, Function, vm, shell ni import dinámico',
    hallados.length === 0,
    'ninguna coincidencia en los 3 archivos del motor',
    hallados.length ? hallados.join(', ') : 'sin coincidencias',
  );
}

// CP-475 · Cargas de ataque contra la gramática.
{
  const base = {
    id: 'x',
    version: '1.0.0',
    destino: 'y',
    unidad: 'u',
    fuente: 'QA',
    variables: { a: { unidad: 'u' } },
    expresion: { campo: 'a' },
  };
  const ataques = [
    ['cadena de código como expresión', { ...base, expresion: '1+1' }],
    [
      'llamada a función en la expresión',
      { ...base, expresion: { operacion: 'require', entradas: [1] } },
    ],
    [
      'ruta de propiedad en el campo',
      { ...base, expresion: { campo: 'a.constructor' } },
    ],
    ['clave __proto__ como destino', { ...base, destino: '__proto__' }],
    [
      'variable reservada constructor',
      { ...base, variables: { constructor: { unidad: 'u' } }, expresion: { campo: 'constructor' } },
    ],
    ['versión no semántica', { ...base, version: 'ultima' }],
    [
      'aridad incorrecta en resta',
      { ...base, expresion: { operacion: 'resta', entradas: [{ campo: 'a' }] } },
    ],
    ['propiedad fuera del contrato', { ...base, script: 'rm -rf /' }],
    ['campo no declarado', { ...base, expresion: { campo: 'z' } }],
    ['sin fuente documentada', { ...base, fuente: '' }],
  ];
  let ok = true;
  const detalle = [];
  for (const [nombre, formula] of ataques) {
    const r = rechaza(() => motor.validarFormulas([formula]));
    if (!r.rechazado) ok = false;
    detalle.push(`${nombre}: ${r.rechazado ? 'rechazada' : 'ACEPTADA'}`);
  }
  registrar(
    'CP-475',
    'CA-02: la gramática rechaza 10 cargas de ataque distintas',
    ok,
    'las 10 rechazadas con error de validación',
    detalle.join(' | '),
  );
}

// CP-476 · Getter en la definición: no debe ejecutarse al validar.
{
  let ejecutado = false;
  const trampa = {
    id: 'x',
    version: '1.0.0',
    destino: 'y',
    unidad: 'u',
    fuente: 'QA',
    variables: { a: { unidad: 'u' } },
  };
  Object.defineProperty(trampa, 'expresion', {
    enumerable: true,
    get() {
      ejecutado = true;
      return { campo: 'a' };
    },
  });
  const r = rechaza(() => motor.validarFormulas([trampa]));
  registrar(
    'CP-476',
    'CA-02: un accesor en la definición se rechaza sin ejecutarse',
    r.rechazado && !ejecutado,
    'rechazada y getter nunca invocado',
    `${r.rechazado ? 'rechazada' : 'aceptada'} · getter ${ejecutado ? 'EJECUTADO' : 'no ejecutado'} · ${r.mensaje}`,
  );
}

// CP-477 · Contaminación de prototipos a través de los datos.
{
  const formulas = [
    {
      id: 'x',
      version: '1.0.0',
      destino: 'y',
      unidad: 'u',
      fuente: 'QA',
      variables: { a: { unidad: 'u' } },
      expresion: { campo: 'a' },
    },
  ];
  const compilado = motor.compilarCalculos(formulas);
  const r = rechaza(() =>
    compilado.evaluar(JSON.parse('{"a":1,"__proto__":{"contaminado":true}}')),
  );
  const contaminado = {}.contaminado !== undefined;
  registrar(
    'CP-477',
    'CA-02: datos con __proto__ no contaminan Object.prototype',
    !contaminado,
    'Object.prototype intacto',
    `${r.rechazado ? 'entrada rechazada' : 'entrada admitida'} · prototipo ${contaminado ? 'CONTAMINADO' : 'intacto'}`,
  );
}

// CP-478 · Límites de complejidad.
{
  const profunda = (n) => {
    let e = { campo: 'a' };
    for (let i = 0; i < n; i += 1) e = { operacion: 'suma', entradas: [e] };
    return e;
  };
  const conExpresion = (e) => [
    {
      id: 'x',
      version: '1.0.0',
      destino: 'y',
      unidad: 'u',
      fuente: 'QA',
      variables: { a: { unidad: 'u' } },
      expresion: e,
    },
  ];
  const r30 = rechaza(() => motor.validarFormulas(conExpresion(profunda(30))));
  const r600 = rechaza(() =>
    motor.validarFormulas(
      conExpresion({
        operacion: 'suma',
        entradas: Array.from({ length: 600 }, () => ({ campo: 'a' })),
      }),
    ),
  );
  const muchas = Array.from({ length: 101 }, (_, i) => ({
    id: `f${i}`,
    version: '1.0.0',
    destino: `d${i}`,
    unidad: 'u',
    fuente: 'QA',
    variables: { a: { unidad: 'u' } },
    expresion: { campo: 'a' },
  }));
  const r101 = rechaza(() => motor.validarFormulas(muchas));
  registrar(
    'CP-478',
    'CA-02: se rechazan profundidad 30, 600 operandos y 101 fórmulas',
    r30.rechazado && r600.rechazado && r101.rechazado,
    'los 3 rechazados',
    `profundidad ${r30.rechazado ? 'ok' : 'ACEPTADA'} · operandos ${r600.rechazado ? 'ok' : 'ACEPTADOS'} · cantidad ${r101.rechazado ? 'ok' : 'ACEPTADAS'}`,
  );
}

// CP-479 · Dominios matemáticos inválidos en tiempo de evaluación.
{
  const conExpresion = (e, vars) => [
    {
      id: 'x',
      version: '1.0.0',
      destino: 'y',
      unidad: 'u',
      fuente: 'QA',
      variables: vars,
      expresion: e,
    },
  ];
  const division = motor.compilarCalculos(
    conExpresion(
      { operacion: 'division', entradas: [{ campo: 'a' }, { campo: 'b' }] },
      { a: { unidad: 'u' }, b: { unidad: 'u' } },
    ),
  );
  const raiz = motor.compilarCalculos(
    conExpresion({ operacion: 'raiz', entradas: [{ campo: 'a' }] }, { a: { unidad: 'u' } }),
  );
  const log = motor.compilarCalculos(
    conExpresion({ operacion: 'log10', entradas: [{ campo: 'a' }] }, { a: { unidad: 'u' } }),
  );
  const potencia = motor.compilarCalculos(
    conExpresion(
      { operacion: 'potencia', entradas: [{ campo: 'a' }, { campo: 'b' }] },
      { a: { unidad: 'u' }, b: { unidad: 'u' } },
    ),
  );
  const d0 = rechaza(() => division.evaluar({ a: 1, b: 0 }));
  const rneg = rechaza(() => raiz.evaluar({ a: -4 }));
  const l0 = rechaza(() => log.evaluar({ a: 0 }));
  const over = rechaza(() => potencia.evaluar({ a: 1e308, b: 2 }));
  const textos = [d0, rneg, l0, over]
    .map((r) => (r.rechazado ? r.mensaje : 'ACEPTADO'))
    .join(' | ');
  const sinFiltracion = ![d0, rneg, l0, over].some(
    (r) => /\bat\s+\w+.*\.(ts|js):\d+|SELECT |INSERT /i.test(r.mensaje),
  );
  registrar(
    'CP-479',
    'CA-02: división por cero, raíz y log fuera de dominio y desbordamiento se rechazan sin filtrar interno',
    d0.rechazado && rneg.rechazado && l0.rechazado && over.rechazado && sinFiltracion,
    'los 4 rechazados, con mensaje entendible y sin traza ni SQL',
    textos,
  );
}

// CP-480 · Validación de rangos declarados por variable.
{
  const r = rechaza(() =>
    evaluar('dosimetria', {
      nivelEquivalente: 90,
      tiempoExposicionHoras: 48, // máximo declarado: 24
      nivelCriterio: 90,
      tasaCambio: 5,
    }),
  );
  const rNeg = rechaza(() =>
    evaluar('dosimetria', {
      dosisPorcentaje: -5, // declarada positiva
      nivelCriterio: 90,
      tasaCambio: 5,
    }),
  );
  const rTexto = rechaza(() =>
    evaluar('dosimetria', {
      nivelEquivalente: '90',
      tiempoExposicionHoras: 8,
      nivelCriterio: 90,
      tasaCambio: 5,
    }),
  );
  registrar(
    'CP-480',
    'rangos y tipos por variable: fuera de máximo, no positivo y texto numérico se rechazan',
    r.rechazado && rNeg.rechazado && rTexto.rechazado,
    'los 3 rechazados antes de calcular',
    `48 h ${r.rechazado ? 'ok' : 'ACEPTADO'} · dosis -5 ${rNeg.rechazado ? 'ok' : 'ACEPTADA'} · "90" ${rTexto.rechazado ? 'ok' : 'ACEPTADO'}`,
  );
}

// ---------------------------------------------------------------- CA-03 -----
// CP-481 · Cada resultado registra id, versión, huella, unidad y entradas.
{
  const r = evaluar('dosimetria', {
    nivelEquivalente: 95,
    tiempoExposicionHoras: 8,
    nivelCriterio: 90,
    tasaCambio: 5,
  });
  const res = r.resultados.dosisCalculadaPorcentaje;
  const completo =
    res?.formulaId === 'dosisRuido' &&
    res?.formulaVersion === '1.0.0' &&
    /^[0-9a-f]{64}$/.test(res?.formulaHash ?? '') &&
    res?.unidad === '%' &&
    res?.entradas?.nivelEquivalente === 95;
  registrar(
    'CP-481',
    'CA-03: el resultado registra formulaId, formulaVersion, huella SHA-256, unidad y entradas',
    completo,
    'los 5 campos presentes y la huella de 64 hex',
    JSON.stringify({
      formulaId: res?.formulaId,
      formulaVersion: res?.formulaVersion,
      huella: res?.formulaHash?.slice(0, 16) + '…',
      unidad: res?.unidad,
      entradas: res?.entradas,
    }),
  );
}

// CP-482 · Huella estable ante reordenamiento de claves del JSON.
{
  const f = {
    id: 'x',
    version: '1.0.0',
    destino: 'y',
    unidad: 'u',
    fuente: 'QA',
    variables: { a: { unidad: 'u', minimo: 0 } },
    expresion: { operacion: 'suma', entradas: [{ campo: 'a' }, 1] },
  };
  const reordenada = {
    expresion: { entradas: [{ campo: 'a' }, 1], operacion: 'suma' },
    variables: { a: { minimo: 0, unidad: 'u' } },
    fuente: 'QA',
    unidad: 'u',
    destino: 'y',
    version: '1.0.0',
    id: 'x',
  };
  const h1 = motor.huellaFormula(f);
  const h2 = motor.huellaFormula(reordenada);
  const distinta = motor.huellaFormula({ ...f, version: '1.0.1' });
  registrar(
    'CP-482',
    'CA-03: la huella no cambia con el orden de las claves y sí con la versión',
    h1 === h2 && h1 !== distinta,
    'misma huella reordenada, distinta al cambiar la versión',
    `reordenada ${h1 === h2 ? 'igual' : 'DISTINTA'} · versión ${h1 !== distinta ? 'cambia' : 'NO CAMBIA'}`,
  );
}

// CP-483 · Entradas incompletas: no se inventa cero y se listan pendientes.
{
  const r = evaluar('dosimetria', {
    nivelEquivalente: 95,
    nivelCriterio: 90,
    // falta tiempoExposicionHoras y tasaCambio
    dosisCalculadaPorcentaje: 999, // derivado falsificado por el cliente
  });
  const sinResultado = r.resultados.dosisCalculadaPorcentaje === undefined;
  const borrado = r.datos.dosisCalculadaPorcentaje === undefined;
  const pendiente = r.pendientes.find(
    (p) => p.destino === 'dosisCalculadaPorcentaje',
  );
  registrar(
    'CP-483',
    'faltan entradas: no se calcula, se borra el derivado enviado y se enumera lo que falta',
    sinResultado && borrado && pendiente?.faltantes?.length === 2,
    'sin resultado, dato 999 descartado y 2 faltantes listados',
    `resultado ${sinResultado ? 'ausente' : 'PRESENTE'} · dato ${borrado ? 'descartado' : 'CONSERVADO (' + r.datos.dosisCalculadaPorcentaje + ')'} · faltantes ${JSON.stringify(pendiente?.faltantes)}`,
  );
}

// CP-484 · El catálogo no se comparte por referencia (no es mutable desde fuera).
{
  const a = motor.validarFormulas(CATALOGO.agentes.dosimetria);
  a[0].version = '9.9.9';
  const b = motor.validarFormulas(CATALOGO.agentes.dosimetria);
  registrar(
    'CP-484',
    'mutar la definición devuelta no altera el catálogo publicado',
    b[0].version === '1.0.0',
    'la segunda lectura devuelve la versión 1.0.0',
    `segunda lectura: ${b[0].version}`,
  );
}

// ---------------------------------------------------------------- CA-04 -----
// CP-485 · Paridad entre el catálogo TypeScript y el que publica la migración.
{
  const sql = readFileSync(
    path.join(RAIZ, 'drizzle/0150_ss57_motor_calculos.sql'),
    'utf8',
  );
  const idsJson = new Set();
  for (const formulas of Object.values(CATALOGO.agentes))
    for (const f of formulas) idsJson.add(f.id);
  const faltanEnSql = [...idsJson].filter((id) => !sql.includes(id));
  const agentesFaltan = Object.keys(CATALOGO.agentes).filter(
    (a) => !sql.includes(a),
  );
  registrar(
    'CP-485',
    'CA-04: la migración 0150 publica las mismas fórmulas y agentes del catálogo',
    faltanEnSql.length === 0 && agentesFaltan.length === 0,
    'cada id de fórmula y cada agente del JSON aparece en el SQL',
    faltanEnSql.length || agentesFaltan.length
      ? `faltan fórmulas [${faltanEnSql}] agentes [${agentesFaltan}]`
      : `${idsJson.size} fórmulas y ${Object.keys(CATALOGO.agentes).length} agentes presentes`,
  );
}

// CP-486 · Determinismo: la misma entrada da siempre el mismo resultado y huella.
{
  const entrada = {
    nivelEquivalente: 93.7,
    tiempoExposicionHoras: 7.25,
    nivelCriterio: 85,
    tasaCambio: 3,
  };
  const a = evaluar('dosimetria', entrada).resultados.dosisCalculadaPorcentaje;
  const b = evaluar('dosimetria', entrada).resultados.dosisCalculadaPorcentaje;
  registrar(
    'CP-486',
    'determinismo: dos evaluaciones de la misma entrada dan igual valor y huella',
    a.valor === b.valor && a.formulaHash === b.formulaHash,
    'mismo valor y misma huella',
    `${a.valor} === ${b.valor} · huellas ${a.formulaHash === b.formulaHash ? 'iguales' : 'DISTINTAS'}`,
  );
}


// --------------------------------- Re-testing del arreglo (ronda 2) --------
// El servicio decide con esto (develop 5790454c, monitoreo-vibracion-plantilla
// .service.ts, líneas 205-208, commit e3c3884f):
//   const ejes = ['X','Y','Z'].map((e) => datosAgente['aeq8Eje'+e])
//     .filter((v) => typeof v === 'number' && Number.isFinite(v));
//   const valorTwaCalculado = ejes.length ? Math.max(...ejes) : dto.valorTwa;
// Se reproduce esa selección con los ejes que devuelve el motor de verdad, no
// con el mock de identidad que usa el spec del desarrollador.
function seleccionDelServicio(datosAgente, valorTwaDto) {
  const ejes = ['X', 'Y', 'Z']
    .map((e) => datosAgente['aeq8Eje' + e])
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  return ejes.length ? Math.max(...ejes) : valorTwaDto;
}

function ejesCalculados(entrada) {
  const r = evaluar('vibracion', entrada);
  const salida = {};
  for (const eje of ['X', 'Y', 'Z']) {
    const res = r.resultados['aeq8Eje' + eje];
    if (res) salida['aeq8Eje' + eje] = res.valor;
  }
  return { salida, pendientes: r.pendientes.map((p) => p.destino) };
}

// CP-487 · Re-testing de DEF-66 con los mismos datos y pasos de la ronda 1.
{
  const { salida } = ejesCalculados({
    aeqEjeX: 0.2368,
    coefEjeX: 1.4,
    aeqEjeY: 0.1757,
    coefEjeY: 1.4,
    aeqEjeZ: 0.3778,
    coefEjeZ: 1,
  });
  const lmp = 0.35;
  const elegido = seleccionDelServicio(salida, 0.36);
  const maximo = Math.max(...Object.values(salida));
  registrar(
    'CP-487',
    're-testing DEF-66: la plantilla de vibración compara contra el LMP el eje dominante',
    elegido === maximo && elegido === 0.3778 && elegido > lmp,
    'valorTwa = 0,3778 (eje Z, el dominante) y superaLimite = true con LMP 0,35',
    `el servicio toma ${elegido} · ejes ${JSON.stringify(salida)} · con LMP ${lmp}: superaLimite=${elegido > lmp}`,
  );
}

// CP-627 · El eje dominante manda sea cual sea su posición (Y y luego X).
{
  const casos = [
    {
      nombre: 'domina Y',
      entrada: { aeqEjeX: 0.1, coefEjeX: 1, aeqEjeY: 0.4, coefEjeY: 1, aeqEjeZ: 0.2, coefEjeZ: 1 },
      esperado: 0.4,
    },
    {
      nombre: 'domina X',
      entrada: { aeqEjeX: 0.35, coefEjeX: 1, aeqEjeY: 0.2, coefEjeY: 1, aeqEjeZ: 0.1, coefEjeZ: 1 },
      esperado: 0.35,
    },
    {
      nombre: 'los tres iguales',
      entrada: { aeqEjeX: 0.3, coefEjeX: 1, aeqEjeY: 0.3, coefEjeY: 1, aeqEjeZ: 0.3, coefEjeZ: 1 },
      esperado: 0.3,
    },
  ];
  let ok = true;
  const obtenidos = [];
  for (const c of casos) {
    const { salida } = ejesCalculados(c.entrada);
    const elegido = seleccionDelServicio(salida, 0.36);
    obtenidos.push(`${c.nombre}=${elegido}`);
    if (elegido !== c.esperado) ok = false;
  }
  registrar(
    'CP-627',
    'el eje dominante se toma esté donde esté (Y, X o empate)',
    ok,
    '0,4 · 0,35 · 0,3',
    obtenidos.join(' | '),
  );
}

// CP-628 · Sin ningún eje calculado se conserva el valor del formulario.
{
  const { salida, pendientes } = ejesCalculados({});
  const elegido = seleccionDelServicio(salida, 0.36);
  registrar(
    'CP-628',
    'sin ejes calculados la ficha conserva el valor enviado por el formulario',
    Object.keys(salida).length === 0 && elegido === 0.36,
    'valorTwa = 0,36, el del formulario; ningún eje calculado',
    `ejes calculados ${JSON.stringify(salida)} · pendientes ${JSON.stringify(pendientes)} · valorTwa=${elegido}`,
  );
}

// CP-629 · Ejes parciales: solo se calcula uno y el formulario traía otro valor.
// Riesgo 2 del plan de reprueba. No es un cálculo incorrecto, pero decide si el
// resultado se queda corto frente a lo que capturó el formulario.
{
  const { salida, pendientes } = ejesCalculados({
    aeqEjeX: 0.1,
    coefEjeX: 1,
    // Y y Z sin entradas: sus fórmulas quedan pendientes.
  });
  const valorFormulario = 0.36;
  const elegido = seleccionDelServicio(salida, valorFormulario);
  const lmp = 0.35;
  registrar(
    'CP-629',
    'ejes parciales: el único eje calculado desplaza al valor del formulario',
    elegido >= valorFormulario,
    `no quedar por debajo de los ${valorFormulario} que trae el formulario, o dejar constancia del pendiente`,
    `se calculó solo ${JSON.stringify(salida)} y se toma ${elegido}; el formulario traía ${valorFormulario} · con LMP ${lmp}: superaLimite=${elegido > lmp} (con el valor del formulario sería ${valorFormulario > lmp}) · pendientes ${JSON.stringify(pendientes)}`,
  );
}

// CP-630 · El código del servicio ya no selecciona por posición.
{
  const fuente = readFileSync(
    path.join(RAIZ, 'src/modules/monitoreo/monitoreo-vibracion-plantilla.service.ts'),
    'utf8',
  );
  const usaMaximo = /Math\.max\(\.\.\.ejes\)/.test(fuente);
  const quedaFind = /\.find\(\(v\)[^)]*=>\s*typeof v === 'number'\)/.test(fuente);
  registrar(
    'CP-630',
    'el servicio usa Math.max y ya no queda la selección por posición',
    usaMaximo && !quedaFind,
    'Math.max sobre los ejes finitos y ningún .find por posición',
    `Math.max ${usaMaximo ? 'presente' : 'AUSENTE'} · .find por posición ${quedaFind ? 'TODAVÍA PRESENTE' : 'retirado'}`,
  );
}

console.log('\n=== Resumen ===');
console.log(
  `${resultados.length} casos · ${resultados.length - fallos} aprobados · ${fallos} fallidos`,
);
for (const r of resultados)
  if (!r.ok) console.log(`  FALLA ${r.cp} · ${r.titulo}`);
process.exitCode = fallos ? 1 : 0;
