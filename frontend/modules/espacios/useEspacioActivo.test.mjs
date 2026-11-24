import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const fuente = readFileSync(new URL('./useEspacioActivo.ts', import.meta.url), 'utf8');
const compilado = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const tick = () => new Promise(resolve => setImmediate(resolve));
function preparar(pedirInicial) {
  const cambios = [], listeners = {}, intervalos = new Map(), reintentos = [];
  let limpieza, pedir = pedirInicial;
  class ApiError extends Error { constructor(status) { super('API'); this.status = status; } }
  const storage = () => {
    const datos = new Map();
    return { getItem: k => datos.get(k) ?? null, setItem: (k,v) => datos.set(k,v), removeItem: k => datos.delete(k) };
  };
  const modulo = { exports: {} };
  const mocks = {
    react: { useState: inicial => [inicial, valor => cambios.push(valor)], useLayoutEffect: efecto => { limpieza = efecto(); } },
    'next/navigation': { useParams: () => ({ codigo: 'A' }) },
    '@/lib/api': { ApiError, apiFetch: (...args) => pedir(...args) },
    '@/lib/programa-activo': { getProgramaActivo: () => ({ codigo: 'A' }) },
    '@/lib/modulos-rutas': { MOTOR_POR_DEFECTO: 'pdf_descriptor' },
    '@/modules/auth/services/auth.service': { authService: { getUsuario: () => ({ id: 'u', rol: { nombre: 'owner' } }) } },
    '@/modules/auth/monitorista-access': { ROL_OWNER: 'owner' },
    '@/lib/navegacion-offline': { borrarNavegacionOffline() {}, esFalloDeConexion: () => false, guardarNavegacionOffline() {}, leerNavegacionOffline: () => null },
  };
  const window = { localStorage: storage(), sessionStorage: storage(),
    addEventListener: (k, cb) => { listeners[k] = cb; }, removeEventListener: k => { delete listeners[k]; } };
  const document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  runInNewContext(compilado, {
    exports: modulo.exports, require: k => { if (!mocks[k]) throw Error(k); return mocks[k]; },
    window, document, navigator: { onLine: true }, fetch: async () => ({ ok: true }),
    setTimeout: cb => { reintentos.push(cb); return reintentos.length; }, clearTimeout() {},
    setInterval: (cb, ms) => { intervalos.set(1, { cb, ms }); return 1; }, clearInterval: id => intervalos.delete(id),
  });
  modulo.exports.useEspacioActivo();
  return { api: modulo.exports, cambios, listeners, intervalos, reintentos, ApiError,
    cambiarApi: cb => { pedir = cb; }, limpiar: () => limpieza() };
}
const menu = claves => ({ codigo: 'A', nombre: 'A', icono: 'dashboard', colorRgb: '1,2,3',
  motorExport: 'pdf_descriptor', firmaFinal: false, modulosActivos: claves, modulos: claves.map(clave => ({ clave })) });

test('guardar un flag actualiza el menú montado sin recargar la página', async () => {
  const h = preparar(async () => menu(['personal']));
  await tick();
  assert.equal(h.cambios.at(-1).modulos.length, 1);
  h.cambiarApi(async () => menu([]));
  await h.api.invalidarEspacioActivo('A');
  assert.equal(h.cambios.at(-1).modulos.length, 0);
  h.limpiar();
});
test('una respuesta anterior al cambio no repone módulos desactivados', async () => {
  let resolverVieja;
  const vieja = new Promise(resolve => { resolverVieja = resolve; });
  const h = preparar(() => vieja);
  h.cambiarApi(async () => menu([]));
  await h.api.invalidarEspacioActivo('A');
  resolverVieja(menu(['personal']));
  await tick();
  assert.equal(h.cambios.at(-1).modulos.length, 0);
  assert.equal(h.cambios.some(e => e.modulos?.some(m => m.clave === 'personal')), false);
  h.limpiar();
});
test('otra sesión se refleja al recuperar foco y por revisión periódica', async () => {
  const h = preparar(async () => menu(['personal']));
  await tick();
  h.cambiarApi(async () => menu([]));
  h.listeners.focus();
  await tick();
  assert.equal(h.cambios.at(-1).modulos.length, 0);
  assert.equal(h.intervalos.get(1).ms, 15000);
  h.cambiarApi(async () => menu(['campo']));
  h.intervalos.get(1).cb();
  await tick();
  assert.equal(h.cambios.at(-1).modulos[0].clave, 'campo');
  h.limpiar();
  assert.equal(h.intervalos.size, 0);
});
test('un 403 deja de mostrar un menú guardado cuando se agotan los reintentos', async () => {
  const h = preparar(async () => menu(['personal']));
  await tick();
  h.cambiarApi(async () => { throw new h.ApiError(403); });
  h.listeners.focus();
  for (let i = 0; i < 4; i++) {
    await tick();
    h.reintentos.shift()?.();
  }
  await tick();
  assert.equal(h.cambios.at(-1).modulos.length, 0);
  h.limpiar();
});

