import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function cargar(ruta, modulos = {}, extras = {}) {
  const fuente = readFileSync(new URL(ruta, import.meta.url), 'utf8');
  const compilado = ts.transpileModule(fuente, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  runInNewContext(compilado, { exports, URLSearchParams, console, process: { env: {} },
    require: k => { if (!(k in modulos)) throw Error(`Módulo no simulado: ${k}`); return modulos[k]; }, ...extras });
  return exports;
}

const plano = obj => JSON.parse(JSON.stringify(obj));

test('el servicio envía página y límite para acceder a más de los primeros 20 equipos', async () => {
  const peticiones = [];
  const api = cargar('./equipos.service.ts', {}, { window: {}, fetch: async (url, opciones) => {
    peticiones.push({ url, opciones }); return { ok: true, json: async () => ({ data: [], page: 2, total: 155 }) };
  } }).equiposService;
  await api.listar({ page: 2, limit: 20, estadoCalibracion: 'sin_certificado' });
  const url = new URL(peticiones[0].url, 'https://sigma.test');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(url.searchParams.get('estadoCalibracion'), 'sin_certificado');
  assert.equal(peticiones[0].opciones.credentials, 'include');
});

test('exportar todo no envía filtros y exportar filtrados conserva la selección sin paginar', async () => {
  const peticiones = [];
  const api = cargar('./equipos.service.ts', {}, { window: {}, fetch: async (url, opciones) => {
    peticiones.push({ url, opciones }); return { ok: true, blob: async () => ({}) };
  } }).equiposService;
  await api.exportar({ estadoCalibracion: 'vigente' });
  await api.exportar();
  assert.equal(peticiones[0].url, '/api/equipos/exportar?estadoCalibracion=vigente');
  assert.equal(peticiones[1].url, '/api/equipos/exportar');
  assert(peticiones.every(p => p.opciones.credentials === 'include'));
});

function prepararStore(listar) {
  return cargar('./hooks.ts', {
    react: { useSyncExternalStore: (_s, get) => get(), useCallback: f => f, useState: x => [x, () => {}], useEffect() {} },
    './equipos.service': { equiposService: { listar } },
    '@/lib/api-url': { getApiUrl: () => '/api' },
  });
}

test('el store conserva los totales de la API y refresca la misma página y filtros tras editar', async () => {
  const peticiones = [];
  const api = prepararStore(async params => {
    peticiones.push(plano(params));
    return { data: [{ id: 'P368967' }], page: 2, limit: 20, totalPages: 4, total: 72 };
  });
  await api.useEquipos().refresh({ estadoCalibracion: 'sin_certificado', page: 2, limit: 20 });
  await api.useEquipos().refresh();
  assert.deepEqual(peticiones, Array(2).fill({ estadoCalibracion: 'sin_certificado', page: 2, limit: 20 }));
  const estado = api.useEquipos();
  assert.equal(estado.total, 72); assert.equal(estado.page, 2); assert.equal(estado.totalPages, 4);
  assert.equal(estado.equipos[0].id, 'P368967');
});

test('una respuesta antigua filtrada no sustituye el inventario completo solicitado después', async () => {
  const pendientes = [];
  const api = prepararStore(() => new Promise(resolve => pendientes.push(resolve)));
  const anterior = api.useEquipos().refresh({ estadoCalibracion: 'vigente' });
  const actual = api.useEquipos().refresh({ page: 1, limit: 20 });
  pendientes[1]({ data: [{ id: 'P368967' }], total: 155, page: 1, limit: 20, totalPages: 8 });
  await actual;
  pendientes[0]({ data: [], total: 82, page: 1, limit: 20, totalPages: 5 });
  await anterior;
  assert.equal(api.useEquipos().total, 155);
  assert.equal(api.useEquipos().equipos[0].id, 'P368967');
});

test('al borrar el último equipo de una página se consulta la última página disponible', async () => {
  const peticiones = [];
  let total = 21;
  const api = prepararStore(async params => {
    peticiones.push(plano(params));
    return { data: params.page === 1 ? [{ id: 'equipo-importado' }] : [], total, page: params.page, limit: 20, totalPages: Math.ceil(total / 20) };
  });
  await api.useEquipos().refresh({ page: 2, limit: 20 });
  total = 20;
  await api.useEquipos().refresh();
  assert.deepEqual(peticiones.map(p => p.page), [2, 2, 1]);
  assert.equal(api.useEquipos().page, 1);
  assert.equal(api.useEquipos().equipos[0].id, 'equipo-importado');
});

function texto(nodo) {
  if (nodo == null || typeof nodo === 'boolean') return '';
  if (typeof nodo !== 'object') return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(texto).join('');
  return texto(nodo.props?.children);
}

function buscar(nodo, predicado) {
  if (!nodo || typeof nodo !== 'object') return null;
  if (Array.isArray(nodo)) {
    for (const hijo of nodo) { const encontrado = buscar(hijo, predicado); if (encontrado) return encontrado; }
    return null;
  }
  return predicado(nodo) ? nodo : buscar(nodo.props?.children, predicado);
}

function prepararPantalla() {
  const estados = new Map(), exportaciones = [], refrescos = [], urls = [], efectos = [], temporizadores = [];
  let estadoActual, cursor;
  const inventario = { equipos: [], total: 155, page: 1, limit: 20, totalPages: 8, loading: false, error: null,
    refresh: async params => { refrescos.push(plano(params)); } };
  const resumen = { vigente: 82, por_vencer: 0, vencida: 1, sin_certificado: 72, total: 155 };
  const react = {
    useState(inicial) {
      const i = cursor++, registro = estadoActual;
      if (!(i in registro)) registro[i] = typeof inicial === 'function' ? inicial() : inicial;
      return [registro[i], v => { registro[i] = typeof v === 'function' ? v(registro[i]) : v; }];
    },
    useMemo: f => f(), useCallback: f => f,
    useSyncExternalStore: (_s, get) => get(), useEffect: f => { efectos.push(f); },
  };
  const jsx = (type, props) => ({ type, props });
  const stubs = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-dom': { createPortal: n => n },
    'next/navigation': { useRouter: () => ({ replace: url => urls.push(url) }), useSearchParams: () => new URLSearchParams() },
    '@tabler/icons-react': new Proxy({}, { get: (_o, k) => String(k) }),
    '@/modules/equipos/ModalRegistrarEquipo': { ModalRegistrarEquipo: 'Registrar' },
    '@/modules/equipos/hooks': { useEquipos: () => inventario, useResumenCalibracion: () => ({ resumen, recargar() {} }), useCargarCertificado() {} },
    '@/modules/equipos/equipos.service': { equiposService: {
      exportar: async params => { exportaciones.push(params && plano(params)); return {}; },
      importar: async () => ({ creados: 0, omitidos: 112, vacias: 0, errores: [], detalles: [] }),
    } },
    '@/modules/equipos/constants': { UBICACION_OPTS: [], UBICACION_LABEL: {}, UBICACION_COLOR: {} },
    './_components/PanelDetalle': { PanelDetalle: 'Detalle' },
    '@/modules/auth/hooks/useAuth': { useAuth: () => ({ usuario: { rol: { nombre: 'owner' } } }) },
    '@/modules/auth/monitorista-access': { ROL_MONITORISTA: 'monitorista', ROL_OWNER: 'owner' },
    '@/modules/espacios/useRutaEspacio': { enEspacio: r => `/espacios/SM${r}` },
    '@/lib/api-url': { getApiUrl: () => '/api' },
  };
  const api = cargar('../../app/(espacios)/espacios/[codigo]/(app)/equipos/page.tsx', stubs, {
    window: { URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } },
    document: { body: { appendChild() {}, removeChild() {} }, createElement: () => ({ click() {} }) },
    fetch: async () => ({ ok: true, json: async () => [] }),
    setTimeout: f => { temporizadores.push(f); return temporizadores.length; }, clearTimeout() {},
  });
  function render(componente = api.EquiposPageContent, props) {
    if (!estados.has(componente)) estados.set(componente, []);
    estadoActual = estados.get(componente); cursor = 0; efectos.length = 0;
    return componente(props);
  }
  function boton(arbol, etiqueta) {
    const encontrado = buscar(arbol, n => n.type === 'button' && texto(n).includes(etiqueta));
    assert(encontrado, `Falta botón ${etiqueta}`); return encontrado;
  }
  return { render, boton, exportaciones, refrescos, inventario, urls,
    ejecutarEfectos() { efectos.forEach(f => f()); temporizadores.splice(0).forEach(f => f()); } };
}

test('la pantalla distingue los 155 equipos del total de 82 vigentes y permite exportar ambos alcances', async () => {
  const h = prepararPantalla();
  let arbol = h.render();
  assert.match(texto(h.boton(arbol, 'Todos los equipos')), /155/);
  h.boton(arbol, 'Vigente').props.onClick(); arbol = h.render();
  assert.match(texto(arbol), /Filtro de calibración: Vigente/);
  await h.boton(arbol, 'Exportar filtrados').props.onClick();
  await h.boton(arbol, 'Exportar todo').props.onClick();
  assert.deepEqual(h.exportaciones, [{ estadoCalibracion: 'vigente' }, undefined]);
  h.boton(arbol, 'Todos los equipos').props.onClick(); arbol = h.render();
  assert.equal(h.boton(arbol, 'Todos los equipos').props['aria-pressed'], true);
});

test('Siguiente solicita la página dos y cambiar el filtro vuelve a la primera', () => {
  const h = prepararPantalla();
  let arbol = h.render(); h.boton(arbol, 'Siguiente').props.onClick();
  arbol = h.render(); h.ejecutarEfectos();
  assert.deepEqual(h.refrescos.at(-1), { page: 2, limit: 20 });
  h.boton(arbol, 'Sin certificado').props.onClick(); h.render(); h.ejecutarEfectos();
  assert.deepEqual(h.refrescos.at(-1), { estadoCalibracion: 'sin_certificado', page: 1, limit: 20 });
});

test('quitar el filtro desde su tarjeta tampoco recupera la página anterior', () => {
  const h = prepararPantalla();
  let arbol = h.render();
  h.boton(arbol, 'Siguiente').props.onClick();
  arbol = h.render();
  h.ejecutarEfectos();
  assert.equal(h.refrescos.at(-1).page, 2);
  h.boton(arbol, 'Vigente').props.onClick();
  arbol = h.render();
  h.ejecutarEfectos();
  assert.equal(h.refrescos.at(-1).page, 1);
  h.boton(arbol, 'Vigente').props.onClick();
  h.render();
  h.ejecutarEfectos();
  assert.deepEqual(h.refrescos.at(-1), { page: 1, limit: 20 });
});

test('reimportar 112 existentes sin crear equipos quita los filtros y refresca el inventario', async () => {
  const h = prepararPantalla();
  let arbol = h.render(); h.boton(arbol, 'Vigente').props.onClick();
  arbol = h.render(); h.boton(arbol, 'Importar').props.onClick(); arbol = h.render();
  const modal = buscar(arbol, n => typeof n.type === 'function' && n.type.name === 'ModalImportarEquipos');
  assert(modal);
  let resultado = h.render(modal.type, modal.props);
  buscar(resultado, n => n.type === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ name: 'equipos.xlsx' }] } });
  resultado = h.render(modal.type, modal.props);
  await h.boton(resultado, 'Importar').props.onClick();
  resultado = h.render(modal.type, modal.props);
  assert.match(texto(resultado), /Omitidos: 112/);
  assert(h.boton(resultado, 'Ver inventario completo'));
  assert.deepEqual(h.refrescos.at(-1), { page: 1, limit: 20 });
  arbol = h.render();
  assert.equal(h.boton(arbol, 'Todos los equipos').props['aria-pressed'], true);
});
