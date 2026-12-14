import test from 'node:test';
import assert from 'node:assert/strict';
import { cambiosLint } from './cambios-lint.mjs';

test('lint mantiene el archivo base al mover un servicio con cambios', () => {
  assert.deepEqual(cambiosLint('R096\0src/cadena-cv.ts\0src/cadena-plantilla.ts\0M\0src/controlador.ts\0'), [
    { archivo: 'src/cadena-plantilla.ts', anterior: 'src/cadena-cv.ts' },
    { archivo: 'src/controlador.ts', anterior: 'src/controlador.ts' },
  ]);
});
test('archivos nuevos mantienen su nombre y los borrados no se lintean', () => {
  assert.deepEqual(cambiosLint('A\0nuevo.ts\0D\0borrado.ts\0'), [{ archivo: 'nuevo.ts', anterior: 'nuevo.ts' }]);
  assert.deepEqual(cambiosLint(''), []);
});
test('un renombre acepta espacios, tabuladores y acentos sin partir el nombre', () => {
  assert.deepEqual(cambiosLint('R100\0src/formulario anterior.ts\0src/formulario\tnuevo-é.ts\0'), [
    { archivo: 'src/formulario\tnuevo-é.ts', anterior: 'src/formulario anterior.ts' },
  ]);
});
test('una salida incompleta falla en vez de omitir el archivo', () => {
  assert.throws(() => cambiosLint('R095\0origen.ts\0'), /sin destino/);
});
