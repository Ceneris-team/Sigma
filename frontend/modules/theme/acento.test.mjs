import assert from 'node:assert/strict';
import test from 'node:test';
import { acento, COLORES_PROYECTO, variablesAcento } from './acento.ts';

function luminancia(hex) {
  const canales = hex.slice(1).match(/../g).map(par => {
    const c = parseInt(par, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return canales[0] * 0.2126 + canales[1] * 0.7152 + canales[2] * 0.0722;
}

for (const color of COLORES_PROYECTO) {
  test(color.nombre + ' conserva la paleta y el contraste en ambos modos', () => {
    for (const claro of [true, false]) {
      const variables = variablesAcento(color.rgb.replaceAll(' ', ''), claro);
      const fondo = variables['--lg-primary'];
      assert.equal(fondo, claro ? color.claro : color.oscuro);
      assert.equal(acento(color.rgb, claro).solido, fondo);
      const a = luminancia(fondo);
      const b = luminancia(variables['--lg-on-primary']);
      assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5);
    }
  });
}

test('el acento se resuelve por espacio sin reutilizar el último proyecto', () => {
  const verde = variablesAcento('98, 220, 201', true);
  assert.equal(variablesAcento(null, true), undefined);
  assert.equal(variablesAcento('232,179,255', true)['--lg-primary'], '#74428a');
  assert.equal(verde['--lg-primary'], '#006b62');
});
