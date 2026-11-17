import test from "node:test";
import assert from "node:assert/strict";
import {
  actualizarCampo,
  claveCampo,
  claveLibre,
  crearCampo,
  erroresPorElemento,
  insertarCampo,
  mover,
  moverCampo,
  mismoFormulario,
  quitarCampo,
} from "./editor-agentes.ts";

const campo = (clave) => ({ id: `c_${clave}`, clave, etiqueta: clave, tipo: "texto", obligatorio: false });
const form = () => ({
  version: 1,
  secciones: [
    { id: "s1", titulo: "A", campos: [campo("a"), campo("b"), campo("c")] },
    { id: "s2", titulo: "B", campos: [campo("d")] },
  ],
});
const claves = (f) => f.secciones.map((s) => s.campos.map((c) => c.clave).join(""));

test("mover reordena sin mutar", () => {
  const l = [1, 2, 3, 4];
  assert.deepEqual(mover(l, 0, 3), [2, 3, 4, 1]);
  assert.deepEqual(mover(l, 3, 0), [4, 1, 2, 3]);
  assert.deepEqual(l, [1, 2, 3, 4]);
  assert.equal(mover(l, 9, 0), l);
});

test("moverCampo dentro de una sección (soltar ANTES del índice)", () => {
  assert.deepEqual(claves(moverCampo(form(), { seccion: 0, campo: 0 }, { seccion: 0, campo: 3 })), ["bca", "d"]);
  assert.deepEqual(claves(moverCampo(form(), { seccion: 0, campo: 0 }, { seccion: 0, campo: 2 })), ["bac", "d"]);
  assert.deepEqual(claves(moverCampo(form(), { seccion: 0, campo: 2 }, { seccion: 0, campo: 0 })), ["cab", "d"]);
});

test("moverCampo entre secciones", () => {
  assert.deepEqual(claves(moverCampo(form(), { seccion: 0, campo: 1 }, { seccion: 1, campo: 0 })), ["ac", "bd"]);
  assert.deepEqual(claves(moverCampo(form(), { seccion: 1, campo: 0 }, { seccion: 0, campo: 3 })), ["abcd", ""]);
});

test("insertar y quitar campos", () => {
  const f = form();
  const nuevo = crearCampo("numero", f);
  assert.deepEqual(claves(insertarCampo(f, nuevo, { seccion: 1, campo: 1 })), ["abc", `d${nuevo.clave}`]);
  assert.deepEqual(claves(quitarCampo(f, { seccion: 0, campo: 1 })), ["ac", "d"]);
});

test("crearCampo no repite claves y da opciones a una lista", () => {
  let f = form();
  const a = crearCampo("lista", f);
  f = insertarCampo(f, a, { seccion: 0, campo: 0 });
  const b = crearCampo("lista", f);
  assert.notEqual(a.clave, b.clave);
  assert.equal(a.opciones.length, 2);
});

test("cambiar de tipo quita propiedades que ya no aplican", () => {
  let f = form();
  f = actualizarCampo(f, { seccion: 0, campo: 0 }, { tipo: "numero", unidad: "ppm" });
  f = actualizarCampo(f, { seccion: 0, campo: 0 }, { min: 0, max: 10 });
  assert.equal(f.secciones[0].campos[0].unidad, undefined);
  assert.equal(f.secciones[0].campos[0].max, 10);
  f = actualizarCampo(f, { seccion: 0, campo: 0 }, { tipo: "lista" });
  assert.equal(f.secciones[0].campos[0].max, undefined);
  assert.deepEqual(f.secciones[0].campos[0].opciones, ["Opción 1", "Opción 2"]);
  f = actualizarCampo(f, { seccion: 0, campo: 0 }, { ayuda: "" });
  assert.equal("ayuda" in f.secciones[0].campos[0], false);
  f = actualizarCampo(f, { seccion: 0, campo: 0 }, { etiqueta: "" });
  assert.equal(f.secciones[0].campos[0].etiqueta, "");
});

test("claves de campo", () => {
  assert.equal(claveCampo("Nivel de ruido (dB)"), "nivel_de_ruido_db");
  assert.equal(claveCampo("3 mediciones"), "campo_3_mediciones");
  assert.equal(claveLibre("nivel", new Set(["nivel", "nivel_2"])), "nivel_3");
});

test("errores agrupados por elemento", () => {
  const m = erroresPorElemento([
    { ruta: "secciones", mensaje: "x" },
    { ruta: "secciones[1].titulo", mensaje: "y" },
    { ruta: "secciones[0].campos[2].clave", mensaje: "z" },
  ]);
  assert.deepEqual(m.get("form"), ["x"]);
  assert.deepEqual(m.get("s1"), ["y"]);
  assert.deepEqual(m.get("s0c2"), ["z"]);
});

test("mismoFormulario ignora el orden de claves pero no el de campos", () => {
  const a = form();
  const b = JSON.parse(JSON.stringify(a, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v)));
  assert.equal(mismoFormulario(a, b), true);
  b.secciones[0].campos.reverse();
  assert.equal(mismoFormulario(a, b), false);
});
