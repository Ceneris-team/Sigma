import { test } from "node:test";
import assert from "node:assert/strict";
import { posicionAyuda } from "./posicion-ayuda.ts";

test("abre arriba cerca del borde inferior", () => {
  const p = posicionAyuda(
    { left: 600, top: 650, bottom: 675 },
    { width: 320, height: 240 },
    { width: 1024, height: 700 },
  );
  assert.equal(p.lado, "arriba");
  assert.ok(p.top + 240 < 650);
});
test("abre abajo si cabe y conserva margen a la derecha", () => {
  const p = posicionAyuda(
    { left: 1000, top: 30, bottom: 50 },
    { width: 320, height: 180 },
    { width: 1024, height: 700 },
  );
  assert.equal(p.lado, "abajo");
  assert.ok(p.left + p.width <= 1016);
  assert.ok(p.top >= 50);
});
test("en móvil reduce ancho y permite scroll de textos largos", () => {
  const p = posicionAyuda(
    { left: 250, top: 310, bottom: 330 },
    { width: 320, height: 900 },
    { width: 280, height: 400 },
  );
  assert.equal(p.width, 264);
  assert.ok(p.left >= 8);
  assert.ok(p.top >= 8);
  assert.ok(p.top + p.maxHeight <= 392);
  assert.ok(p.maxHeight < 900);
});
test("respeta el área visible cuando aparece el teclado o hay zoom", () => {
  const p = posicionAyuda(
    { left: 65, top: 330, bottom: 350 },
    { width: 320, height: 200 },
    { width: 360, height: 300, left: 40, top: 100 },
  );
  assert.ok(p.top >= 108);
  assert.ok(p.top + Math.min(200, p.maxHeight) <= 392);
  assert.ok(p.left >= 48);
  assert.ok(p.left + p.width <= 392);
});
