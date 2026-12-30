import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const carpeta = '../../app/(espacios)/espacios/[codigo]/(app)/campo/';
const trabajador = { id: 'persona-sm', dni: '12345678', nombres: 'Luis', apellidos: 'Gonzáles Pérez', cargo: 'Operador', area: 'Operaciones' };

function cargar(ruta, modulos, extras = {}, base = carpeta) {
  const fuente = readFileSync(new URL(base + ruta, import.meta.url), 'utf8');
  const compilado = ts.transpileModule(fuente, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  runInNewContext(compilado, { exports, console, process: { env: {} }, URLSearchParams,
    require: nombre => { assert(nombre in modulos, `Módulo no simulado: ${nombre}`); return modulos[nombre]; }, ...extras });
  return exports;
}

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function harness(api = async () => [trabajador]) {
  const slots = [], referencias = [], dependencias = [], limpiezas = [], pendientes = [];
  const cache = new Map(), peticiones = [], seleccionados = [];
  let cursor = 0, refCursor = 0, effectCursor = 0;
  const jsx = (type, props) => ({ type, props });
  const react = {
    useState(inicial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof inicial === 'function' ? inicial() : inicial;
      return [slots[i], valor => { slots[i] = typeof valor === 'function' ? valor(slots[i]) : valor; }];
    },
    useRef(valor) { return referencias[refCursor++] ??= { current: valor }; },
    useEffect(fn, deps) {
      const i = effectCursor++;
      if (!deps || !dependencias[i] || deps.some((valor, j) => !Object.is(valor, dependencias[i][j]))) {
        pendientes.push(() => { limpiezas[i]?.(); limpiezas[i] = fn(); });
        dependencias[i] = deps;
      }
    },
  };
  const modulos = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@tabler/icons-react': { IconSearch: 'Search', IconX: 'Close' },
    '@/lib/api': { ApiError, getErrorMessage: (error, fallback) => error.message || fallback, apiFetch: async url => {
      peticiones.push(url); return api(url);
    } },
    '../campo-offline': {
      getRosterProyectoCached: id => cache.get(id) ?? [],
      cacheRosterProyecto: (id, filas) => cache.set(id, filas),
    },
  };
  const hook = cargar('components/useTrabajadoresProyecto.ts', modulos);
  const componente = cargar('components/NombreTrabajadorBuscador.tsx', {
    ...modulos, './useTrabajadoresProyecto': hook,
  }, { document: { addEventListener() {}, removeEventListener() {} } });
  const datos = { proyectoId: 'proyecto-sm', nombre: '', dni: '', puesto: '', area: '' };
  const props = {
    onNombreChange: nombre => { datos.nombre = nombre; },
    onSeleccionar: persona => { seleccionados.push(persona); datos.dni = persona.dni; datos.puesto = persona.cargo; datos.area = persona.area; },
    onLimpiar: () => { datos.nombre = ''; datos.dni = ''; datos.puesto = ''; datos.area = ''; },
  };
  return {
    cache, datos, seleccionados, peticiones, filtrar: hook.filtrarTrabajadores,
    render() { cursor = 0; refCursor = 0; effectCursor = 0; return componente.NombreTrabajadorBuscador({ ...props, ...datos }); },
    async flush() { pendientes.splice(0).forEach(fn => fn()); await new Promise(resolve => setImmediate(resolve)); },
  };
}

function texto(nodo) {
  if (nodo == null || typeof nodo === 'boolean') return '';
  if (Array.isArray(nodo)) return nodo.map(texto).join('');
  return typeof nodo === 'object' ? texto(nodo.props?.children) : String(nodo);
}

function buscar(nodo, criterio) {
  if (!nodo || typeof nodo !== 'object') return null;
  if (Array.isArray(nodo)) return nodo.map(hijo => buscar(hijo, criterio)).find(Boolean) ?? null;
  return criterio(nodo) ? nodo : buscar(nodo.props?.children, criterio);
}

async function escribir(h, nombre) {
  const arbol = h.render();
  buscar(arbol, n => n.type === 'input').props.onChange({ target: { value: nombre } });
  h.render(); await h.flush(); return h.render();
}

test('busca nombre y apellidos en ambos órdenes, sin distinguir tildes ni mayúsculas', () => {
  const h = harness();
  for (const consulta of ['Luis Gonzales', 'Gonzales Luis', '  LUIS   GONZÁLES ', 'Pérez Luis', '123456']) {
    assert.equal(h.filtrar([trabajador], consulta)[0]?.id, trabajador.id, consulta);
  }
  assert.equal(h.filtrar([trabajador], 'Luis desconocido').length, 0);
});

test('carga el personal sin depender de equipos y selecciona DNI, puesto y área desde la lista', async () => {
  const h = harness(); h.render(); await h.flush();
  const arbol = await escribir(h, 'Luis Gonzales');
  const opcion = buscar(arbol, n => n.type === 'button' && texto(n).includes('Gonzáles Pérez'));
  assert(opcion, 'La búsqueda debe mostrar el trabajador registrado');
  opcion.props.onMouseDown({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(h.seleccionados[0])), trabajador);
  assert.equal(h.datos.dni, '12345678'); assert.equal(h.datos.puesto, 'Operador'); assert.equal(h.datos.area, 'Operaciones');
  assert.equal(h.peticiones.length, 1);
  assert.match(h.peticiones[0], /personal-proyecto\?proyecto_id=proyecto-sm$/);
  assert.equal(h.cache.get('proyecto-sm')[0].id, trabajador.id);
  const nueva = await escribir(h, 'Otra persona');
  assert.equal(h.datos.dni, ''); assert.equal(h.datos.puesto, ''); assert.equal(h.datos.area, '');
  assert.match(texto(nueva), /No se encontraron trabajadores/);
});

test('el campo indica Nombre del trabajador o DNI y permite completar los datos buscando el DNI', async () => {
  const h = harness(); h.render(); await h.flush();
  const arbol = await escribir(h, '12345678');
  assert.match(texto(arbol), /Nombre del trabajador o DNI/);
  const opcion = buscar(arbol, n => n.type === 'button' && texto(n).includes('12345678'));
  assert(opcion); opcion.props.onMouseDown({ preventDefault() {} });
  assert.equal(h.datos.dni, '12345678'); assert.equal(h.datos.puesto, 'Operador'); assert.equal(h.datos.area, 'Operaciones');
});

test('una carga tardía actualiza la lista aunque el nombre se haya escrito antes', async () => {
  let completar;
  const h = harness(() => new Promise(resolve => { completar = resolve; }));
  h.render(); await h.flush();
  let arbol = await escribir(h, 'Luis Gonzales');
  assert.match(texto(arbol), /Cargando trabajadores/);
  completar([trabajador]); await h.flush(); h.render(); await h.flush(); arbol = h.render();
  assert(buscar(arbol, n => n.type === 'button' && texto(n).includes('Gonzáles Pérez')));
});

test('al cambiar de proyecto ignora la respuesta anterior y no ofrece trabajadores del otro proyecto', async () => {
  const resolver = new Map();
  const h = harness(url => new Promise(resolve => resolver.set(url, resolve)));
  h.render(); await h.flush();
  h.datos.proyectoId = 'otro-proyecto'; h.render(); await h.flush();
  resolver.get('/monitoreo/personal-proyecto?proyecto_id=otro-proyecto')([]); await h.flush();
  resolver.get('/monitoreo/personal-proyecto?proyecto_id=proyecto-sm')([trabajador]); await h.flush();
  const arbol = await escribir(h, 'Luis Gonzales');
  assert(!buscar(arbol, n => n.type === 'button' && texto(n).includes('Gonzáles Pérez')));
  assert(!h.cache.has('proyecto-sm'), 'Una respuesta descartada no debe escribir en el caché');
});

test('usa el personal guardado sin red y muestra el problema sin ocultarlo', async () => {
  const h = harness(async () => { throw new ApiError(0, 'Sin conexión'); });
  h.cache.set('proyecto-sm', [trabajador]); h.render(); await h.flush();
  const arbol = await escribir(h, 'Luis Gonzales');
  assert.match(texto(arbol), /Sin conexión: se muestra el personal guardado/);
  assert(buscar(arbol, n => n.type === 'button' && texto(n).includes('Gonzáles Pérez')));
});

test('una denegación de permisos no se oculta reutilizando sugerencias guardadas', async () => {
  const h = harness(async () => { throw new ApiError(403, 'Sin acceso al proyecto'); });
  h.cache.set('proyecto-sm', [trabajador]); h.render(); await h.flush();
  const arbol = await escribir(h, 'Luis Gonzales');
  assert.match(texto(arbol), /Sin acceso al proyecto/);
  assert(!buscar(arbol, n => n.type === 'button' && texto(n).includes('Gonzáles Pérez')));
});

function offline() {
  const memoria = new Map();
  return cargar('campo-offline.ts', {
    '@/lib/api-url': { getApiUrl: () => '' }, './envio-offline': {}, './firmas-predefinidas': {}, '@/lib/uuid': {}, '@/lib/programa-activo': { getProgramaActivo: () => 'SM' }, '@/lib/offline/almacen-offline': {},
  }, { window: {}, localStorage: { getItem: key => memoria.get(key) ?? null, setItem: (key, valor) => memoria.set(key, valor) },
    setTimeout, fetch: async () => ({ ok: false }) });
}

test('la precarga conserva personal y DNI aunque falle el catálogo de equipos', async () => {
  const api = offline();
  await api.precargarRosterProyecto('proyecto-sm', async () => [trabajador], async () => { throw new Error('Equipos no disponibles'); });
  assert.equal(api.getRosterProyectoCached('proyecto-sm')[0]?.dni, trabajador.dni);
  assert.equal(api.getPersonalCached(trabajador.dni)?.area, 'Operaciones');
});

test('la precarga conserva equipos aunque falle el catálogo de personal', async () => {
  const api = offline();
  await api.precargarRosterProyecto('proyecto-sm', async () => { throw new Error('Personal no disponible'); }, async () => [
    { id: 'equipo-sm', estadoOperatividad: 'operativo' },
    { id: 'equipo-inoperativo', estadoOperatividad: 'inoperativo' },
  ]);
  assert.equal(api.getEquiposProyectoCached('proyecto-sm').length, 1);
  assert.equal(api.getEquiposProyectoCached('proyecto-sm')[0]?.id, 'equipo-sm');
});

test('las plantillas SAP también encuentran nombre y apellidos juntos sin cambiar la búsqueda por prefijo', () => {
  const jsx = (type, props) => ({ type, props });
  const api = cargar('components/fichas-plantilla/PersonalSapCampos.tsx', {
    react: { useState: () => [true, () => {}], useRef: () => ({ current: null }), useEffect() {}, useMemo: fn => fn() },
    'react/jsx-runtime': { jsx, jsxs: jsx }, '@/modules/catalogos/campos-catalogo': {}, '@/modules/catalogos/api': {}, '@/modules/personal/personal-sap.api': {},
  }, {}, '../../');
  assert(api.coincidePorPrefijo('Gonzáles Pérez Luis', 'Luis Gonzales'));
  assert(api.coincidePorPrefijo('Gonzáles Pérez Luis', 'Gonzales Luis'));
  assert(api.coincidePorPrefijo('Técnico V Palas', 'tecnico pal'));
  assert(!api.coincidePorPrefijo('Técnico V Palas', 'ecnico'));
  assert(!api.coincidePorPrefijo('Gonzáles Pérez Luis', 'Luis otro'));
  let seleccionado;
  const persona = { ...trabajador, codSap: '22001', superintendencia: 'Operaciones' };
  const render = nombre => api.ColaboradorBuscador({ roster: [persona], nombre, inputCls: '', onNombreChange() {},
    onSeleccionar: p => { seleccionado = p; }, onLimpiar() {} });
  const opcion = buscar(render('Luis Gonzales'), n => n.type === 'button' && texto(n).includes('22001'));
  assert(opcion);
  opcion.props.onMouseDown({ preventDefault() {} });
  assert.equal(seleccionado.dni, trabajador.dni); assert.equal(seleccionado.cargo, trabajador.cargo); assert.equal(seleccionado.area, trabajador.area);
  assert(buscar(render('22'), n => n.type === 'button' && texto(n).includes('22001')));
  assert(!buscar(render('200'), n => n.type === 'button' && texto(n).includes('22001')));
});
