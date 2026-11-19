import test from "node:test";
import assert from "node:assert/strict";
import {
  aDatosAgente,
  desdeDatosAgente,
  formularioDeFicha,
  rutaFichaDinamica,
  valoresIniciales,
} from "./ficha-dinamica.ts";

// HT-43-T01 (SIG-342): conversión entre los controles de la ficha única y
// `datosAgente`, y lectura de la definición congelada en la ficha.

const formulario = {
  version: 1,
  secciones: [
    {
      id: "s1",
      titulo: "Resultados",
      campos: [
        { id: "c1", clave: "resultado", etiqueta: "Resultado", tipo: "numero", obligatorio: true, unidad: "dB(A)" },
        { id: "c2", clave: "condicion", etiqueta: "Condición", tipo: "lista", obligatorio: false, opciones: ["Normal", "Atípica"] },
        { id: "c3", clave: "usa_epp", etiqueta: "¿Usa EPP?", tipo: "si_no", obligatorio: false },
        { id: "c4", clave: "observaciones", etiqueta: "Obs.", tipo: "texto_largo", obligatorio: false },
      ],
    },
  ],
};

test("valoresIniciales deja todos los campos vacíos", () => {
  assert.deepEqual(valoresIniciales(formulario), {
    resultado: "",
    condicion: "",
    usa_epp: "",
    observaciones: "",
  });
});

test("aDatosAgente convierte números (también con coma) y omite vacíos", () => {
  const datos = aDatosAgente(formulario, {
    resultado: "85,4",
    condicion: "Normal",
    usa_epp: "si",
    observaciones: "",
  });
  assert.deepEqual(datos, { resultado: 85.4, condicion: "Normal", usa_epp: "si" });
});

test("aDatosAgente no descarta un número mal escrito: lo deja para que la validación lo marque", () => {
  assert.equal(aDatosAgente(formulario, { resultado: "85 dB" }).resultado, "85 dB");
});

test("aDatosAgente ignora claves que no son del formulario", () => {
  assert.deepEqual(aDatosAgente(formulario, { intruso: "x" }), {});
});

test("desdeDatosAgente rehidrata un borrador (booleans de si_no incluidos)", () => {
  const valores = desdeDatosAgente(formulario, { resultado: 90, usa_epp: false, otra: "x" });
  assert.equal(valores.resultado, "90");
  assert.equal(valores.usa_epp, "no");
  assert.equal(valores.condicion, "");
  assert.equal("otra" in valores, false);
});

test("ida y vuelta conserva los datos", () => {
  const datos = { resultado: 72.5, condicion: "Atípica", usa_epp: "no", observaciones: "ok" };
  assert.deepEqual(aDatosAgente(formulario, desdeDatosAgente(formulario, datos)), datos);
});

test("formularioDeFicha lee la definición congelada y rechaza la de código", () => {
  assert.equal(formularioDeFicha({ motor: "formularios-editor-v1", formulario }), formulario);
  assert.equal(formularioDeFicha({ motor: "formularios-codigo-v1" }), null);
  assert.equal(formularioDeFicha(null), null);
});

test("rutaFichaDinamica arma la ruta de la ficha única", () => {
  assert.equal(
    rutaFichaDinamica({ agenteId: "a1", proyectoId: "p1", fichaId: "f1" }),
    "/campo/ficha?agente_id=a1&proyecto_id=p1&ficha_id=f1",
  );
  assert.equal(rutaFichaDinamica({ agenteId: "a1" }), "/campo/ficha?agente_id=a1");
});
