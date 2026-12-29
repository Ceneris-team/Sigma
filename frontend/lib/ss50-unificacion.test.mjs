import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { endpointPendientePlantilla } from '../modules/fichas-plantilla/endpoints-pendientes.ts';

const root = path.resolve(import.meta.dirname, '../..');
const inventario = JSON.parse(fs.readFileSync(path.join(root, 'docs/arquitectura/SS-50_inventario.json'), 'utf8'));

test('SS-50: las quince plantillas auditadas conservan exactamente sus bytes', () => {
  const plantillas = inventario.movimientos.filter(m => m.nuevo.endsWith('.xlsx'));
  assert.equal(plantillas.length, 15);
  for (const m of plantillas) {
    assert.equal(fs.existsSync(path.join(root, m.anterior)), false, m.anterior);
    const hash = createHash('sha256').update(fs.readFileSync(path.join(root, m.nuevo))).digest('hex');
    assert.equal(hash, m.sha256, m.nuevo);
  }
});

test('SS-50: los servicios y las ocho rutas de exportación/importación son por formato', () => {
  for (const m of inventario.movimientos.filter(m => m.nuevo.endsWith('.ts'))) {
    assert.equal(fs.existsSync(path.join(root, m.anterior)), false, m.anterior);
    assert.ok(fs.existsSync(path.join(root, m.nuevo)), m.nuevo);
  }
  const controlador = fs.readFileSync(path.join(root, 'backend/src/modules/monitoreo/monitoreo.controller.ts'), 'utf8');
  assert.equal(inventario.rutasApi.length, 8);
  for (const { anterior, nuevo } of inventario.rutasApi) {
    assert.ok(!controlador.includes(`'${anterior.replace('/monitoreo/', '')}'`), anterior);
    assert.ok(controlador.includes(`'${nuevo.replace('/monitoreo/', '')}'`), nuevo);
  }
});

test('SS-50: un borrador antiguo conserva su destino al retirar la ruta anterior', () => {
  assert.equal(endpointPendientePlantilla('/monitoreo/fichas/vibracion-cv'), '/monitoreo/fichas/vibracion-plantilla');
  for (const endpoint of ['/monitoreo/fichas/vibracion-plantilla', '/monitoreo/fichas/polvo', '/monitoreo/fichas/dosimetria'])
    assert.equal(endpointPendientePlantilla(endpoint), endpoint);
});

test('SS-50: sincroniza una ficha antigua y reintenta fotos sin duplicar la ficha ni perder datos', async () => {
  let registro = {
    idLocal: 'local-ss50', endpoint: '/monitoreo/fichas/vibracion-cv',
    dto: { fichaId: 'local-ss50', proyectoId: 'proyecto-prueba', accion: 'generar', observaciones: 'Dato conservado' },
    fotos: [{ nombre: 'Foto 1', dataUrl: 'data:image/png;base64,eA==' }],
    fotosSubidas: [], fichaIdServidor: null,
  };
  const llamadas = [];
  let falloFoto = true;
  const almacen = {
    migrarDesdeLocalStorage: async () => {},
    migrarColeccionOffline: async (origen, destino) => {
      assert.equal(origen, 'campo-cv-fichas');
      assert.equal(destino, 'campo-plantilla-fichas');
    },
    obtenerOffline: async () => registro && ({ valor: structuredClone(registro) }),
    guardarOffline: async (_coleccion, _id, valor) => { registro = structuredClone(valor); },
    eliminarOffline: async () => { registro = null; },
  };
  const fuente = fs.readFileSync(path.join(root, 'frontend/modules/fichas-plantilla/plantilla-offline.ts'), 'utf8');
  const compilado = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modulo = {};
  new Function('require', 'exports', compilado)((nombre) => {
    if (nombre === '@/lib/api') return {
      ApiError: class extends Error {},
      apiFetch: async (ruta, opciones) => {
        llamadas.push({ ruta, opciones });
        if (ruta.endsWith('/fotos') && falloFoto) {
          falloFoto = false;
          throw new Error('Corte de red durante la foto');
        }
        return { fichaId: 'ficha-servidor' };
      },
    };
    if (nombre === '@/lib/offline/almacen-offline') return almacen;
    if (nombre === './endpoints-pendientes') return { endpointPendientePlantilla };
    if (nombre === './fotos-plantilla') return {};
    throw new Error(`Dependencia inesperada: ${nombre}`);
  }, modulo);
  const primer = await modulo.sincronizarPendientePlantilla('local-ss50');
  assert.equal(primer.ok, false);
  assert.equal(registro.fichaIdServidor, 'ficha-servidor');
  assert.equal(registro.dto.observaciones, 'Dato conservado');
  assert.equal(registro.fotos.length, 1);
  assert.equal(llamadas[0].ruta, '/monitoreo/fichas/vibracion-plantilla');
  assert.deepEqual(llamadas[0].opciones.body, { proyectoId: 'proyecto-prueba', accion: 'borrador', observaciones: 'Dato conservado' });
  assert.equal(llamadas[0].opciones.headers['Idempotency-Key'], 'local-ss50:ficha');
  assert.deepEqual(await modulo.sincronizarPendientePlantilla('local-ss50'), { ok: true, fichaId: 'ficha-servidor' });
  assert.equal(registro, null);
  assert.equal(llamadas.filter(l => l.ruta === '/monitoreo/fichas/vibracion-plantilla').length, 1);
  const fotos = llamadas.filter(l => l.ruta.endsWith('/fotos'));
  assert.equal(fotos.length, 2);
  assert.ok(fotos.every(l => l.opciones.headers['Idempotency-Key'] === 'local-ss50:foto:0'));
});
