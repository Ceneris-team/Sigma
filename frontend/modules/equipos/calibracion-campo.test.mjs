import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function selector(datos) {
  const slots = [], efectos = [], seleccionados = [];
  let indice = 0;
  const jsx = (type, props) => ({ type, props });
  const modulos = {
    react: {
      useState(inicial) {
        const i = indice++;
        if (!(i in slots)) slots[i] = inicial;
        return [slots[i], valor => { slots[i] = typeof valor === 'function' ? valor(slots[i]) : valor; }];
      },
      useRef(valor) { const i = indice++; return slots[i] ??= { current: valor }; },
      useEffect: fn => efectos.push(fn), useMemo: fn => fn(),
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/lib/api': { apiFetch: async () => datos },
    '../campo-offline': { getEquiposProyectoCached: () => datos, cacheEquiposProyecto() {} },
  };
  const fuente = readFileSync(new URL('../../app/(espacios)/espacios/[codigo]/(app)/campo/components/EquipoSelector.tsx', import.meta.url), 'utf8');
  const compilado = ts.transpileModule(fuente, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  runInNewContext(compilado, { exports, require: nombre => {
    assert(nombre in modulos, `Módulo no simulado: ${nombre}`); return modulos[nombre];
  } });
  const props = { titulo: 'Equipo de medición', proyectoId: 'proyecto-sm', value: '', onChange: equipo => seleccionados.push(equipo) };
  return {
    seleccionados,
    render(cambios = {}) { indice = 0; return exports.EquipoSelector({ ...props, ...cambios }); },
    async cargar() { efectos.splice(0).forEach(fn => fn()); await new Promise(resolve => setImmediate(resolve)); },
  };
}

function buscar(nodo, predicado) {
  if (!nodo || typeof nodo !== 'object') return null;
  if (Array.isArray(nodo)) return nodo.map(hijo => buscar(hijo, predicado)).find(Boolean) ?? null;
  return predicado(nodo) ? nodo : buscar(nodo.props?.children, predicado);
}

function texto(nodo) {
  if (nodo == null || typeof nodo === 'boolean') return '';
  if (Array.isArray(nodo)) return nodo.map(texto).join('');
  return typeof nodo === 'object' ? texto(nodo.props?.children) : String(nodo);
}

const equipo = estado => ({ id: estado, numeroSerie: `SM-${estado}`, marca: 'Marca', modelo: 'Modelo', tipoNombre: 'Dosímetro', estadoCalibracion: estado });

for (const estado of ['vigente', 'por_vencer', 'vencida', 'sin_certificado']) {
  test(`la ficha permite seleccionar un equipo ${estado} y muestra su estado real`, async () => {
    const h = selector([equipo(estado)]); h.render(); await h.cargar();
    const arbol = h.render();
    const opcion = buscar(arbol, nodo => nodo.type === 'option' && nodo.props.value === estado);
    assert(opcion, `El estado ${estado} no debe ocultar el equipo`);
    const select = buscar(arbol, nodo => nodo.type === 'select' && buscar(nodo, n => n === opcion));
    select.props.onChange({ target: { value: estado } });
    assert.equal(h.seleccionados.at(-1).estadoCalibracion, estado);
    const seleccionado = h.render({ value: estado });
    assert(buscar(seleccionado, nodo => nodo.type === 'input' && nodo.props.readOnly &&
      nodo.props.value === ({ vigente: 'Vigente', por_vencer: 'Por vencer', vencida: 'Vencida', sin_certificado: 'Sin certificado' })[estado]));
    if (estado === 'vencida' || estado === 'sin_certificado') assert.match(texto(seleccionado), /Puedes registrar la ficha/);
  });
}

test('conserva el filtro por tipo y no ofrece equipos cuando falta el proyecto', async () => {
  const h = selector([equipo('sin_certificado'), { ...equipo('vencida'), tipoNombre: 'Luxómetro' }]);
  h.render(); await h.cargar();
  const filtrado = h.render({ filtroTipo: 'dosimet' });
  assert(buscar(filtrado, n => n.type === 'option' && n.props.value === 'sin_certificado'));
  assert(!buscar(filtrado, n => n.type === 'option' && n.props.value === 'vencida'));
  const sinProyecto = h.render({ proyectoId: undefined });
  assert.match(texto(sinProyecto), /Seleccione el proyecto/);
  assert(!buscar(sinProyecto, n => n.type === 'select'));
});

test('el selector conserva y muestra el estado real de un equipo pendiente de revisión del catálogo del espacio', async () => {
  const h = selector([{ ...equipo('sin_certificado'), estadoOperatividad: 'pendiente_revision' }]);
  h.render(); await h.cargar();
  const arbol = h.render({ value: 'sin_certificado' });
  assert(buscar(arbol, n => n.type === 'option' && n.props.value === 'sin_certificado'));
  assert.match(texto(arbol), /Operatividad: Pendiente de revisión/);
  assert.match(texto(arbol), /Sin certificado de calibración registrado/);
});
