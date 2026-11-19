import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  erroresDeRespuesta,
  erroresPorClave,
  validarDatosFicha,
} from "./validar-datos-ficha.ts";
import { aDatosAgente } from "./ficha-dinamica.ts";

// HT-43-T02 (SIG-343): los MISMOS casos que corre el backend
// (src/modules/agentes/datos-ficha-esquema.spec.ts). Si cliente y servidor
// difieren en una regla o en un mensaje, uno de los dos falla.
const ruta = fileURLToPath(
  new URL("../../../backend/src/modules/agentes/datos-ficha.casos.json", import.meta.url),
);
const { formulario, casos } = JSON.parse(readFileSync(ruta, "utf8"));

for (const caso of casos) {
  test(`compartido: ${caso.nombre}`, () => {
    const r = validarDatosFicha(formulario, caso.datos, caso.modo);
    assert.deepEqual(r.errores, caso.errores);
    assert.equal(r.valido, caso.errores.length === 0);
    if (caso.datosNormalizados) assert.deepEqual(r.datos, caso.datosNormalizados);
  });
}

test("lo que escribe el usuario, convertido, pasa la misma validación", () => {
  const datos = aDatosAgente(formulario, {
    fecha: "2026-11-18",
    hora_inicio: "07:30",
    puesto: "Operador",
    resultado: "85,4",
    condicion: "Normal",
    usa_epp: "no",
  });
  assert.equal(validarDatosFicha(formulario, datos, "envio").valido, true);
});

test("un número mal escrito llega como error al campo, no se pierde", () => {
  const datos = aDatosAgente(formulario, { resultado: "85 dB" });
  assert.deepEqual(erroresPorClave(validarDatosFicha(formulario, datos, "borrador").errores), {
    resultado: "Debe ser un número.",
  });
});

test("erroresDeRespuesta lee el 422 del servidor y descarta basura", () => {
  assert.deepEqual(
    erroresDeRespuesta({
      message: "Revisa la ficha",
      errores: [{ clave: "resultado", mensaje: "Debe ser un número." }, { x: 1 }, null],
    }),
    [{ clave: "resultado", mensaje: "Debe ser un número." }],
  );
  assert.deepEqual(erroresDeRespuesta({ message: "otra cosa" }), []);
  assert.deepEqual(erroresDeRespuesta(null), []);
});

test("erroresCabecera pide lo que corresponde al tipo de referencia", async () => {
  const { erroresCabecera } = await import("./validar-datos-ficha.ts");
  assert.deepEqual(
    erroresCabecera("puesto", { dniEvaluado: "12345678" }).map((e) => e.clave),
    ["cabecera.nombreEvaluado"],
  );
  assert.deepEqual(erroresCabecera("area", {}).map((e) => e.clave), ["cabecera.areaEvaluado"]);
  assert.deepEqual(erroresCabecera("fuente", { puntoMonitoreo: " " }).map((e) => e.clave), [
    "cabecera.puntoMonitoreo",
  ]);
  assert.deepEqual(erroresCabecera("area", { areaEvaluado: "Chancado" }), []);
});
