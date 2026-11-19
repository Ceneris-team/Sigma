import test from "node:test";
import assert from "node:assert/strict";
import {
  aDatosAgente,
  cabeceraOtraCadena,
  desdeDatosAgente,
  formularioDeFicha,
  registrarCadena,
  rutaFichaDinamica,
  validarArchivoFoto,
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

// HT-43-T03 (SIG-344): fotos y multicadena.

test("validarArchivoFoto acepta JPG/PNG hasta 15 MB y explica el rechazo", () => {
  assert.equal(validarArchivoFoto({ name: "a.jpg", type: "image/jpeg", size: 1024 }), null);
  assert.equal(validarArchivoFoto({ name: "b.png", type: "image/png", size: 15 * 1024 * 1024 }), null);
  assert.match(validarArchivoFoto({ name: "c.gif", type: "image/gif", size: 10 }), /JPG o PNG/);
  assert.match(
    validarArchivoFoto({ name: "d.jpg", type: "image/jpeg", size: 16 * 1024 * 1024 }),
    /16\.0 MB\. Máximo 15 MB/,
  );
});

test("otra cadena conserva la jornada y vacía a quién/qué se evalúa", () => {
  const vacia = { proyectoId: "", fechaCampo: "", horaInicio: "", horaFin: "", equipoId: "", dni: "", nombre: "", punto: "" };
  const actual = { proyectoId: "p1", fechaCampo: "2026-11-18", horaInicio: "07:00", horaFin: "15:00", equipoId: "e1", dni: "12345678", nombre: "Ana", punto: "P-1" };
  assert.deepEqual(cabeceraOtraCadena(actual, vacia), {
    proyectoId: "p1", fechaCampo: "2026-11-18", horaInicio: "07:00", horaFin: "15:00", equipoId: "e1", dni: "", nombre: "", punto: "",
  });
});

test("registrarCadena agrega y, si se vuelve a guardar la misma ficha, la actualiza al final", () => {
  const a = { fichaId: "f1", codigoCadena: "C-1", etiqueta: "Ana", estado: "borrador" };
  const b = { fichaId: "f2", codigoCadena: "C-2", etiqueta: "Luis", estado: "borrador" };
  let lista = registrarCadena(registrarCadena([], a), b);
  lista = registrarCadena(lista, { ...a, estado: "firmas" });
  assert.deepEqual(lista.map((c) => [c.fichaId, c.estado]), [["f2", "borrador"], ["f1", "firmas"]]);
});
