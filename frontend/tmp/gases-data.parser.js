"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// app/(dashboard)/campo/gases-data.parser.ts
var gases_data_parser_exports = {};
__export(gases_data_parser_exports, {
  parsearCsvGases: () => parsearCsvGases
});
module.exports = __toCommonJS(gases_data_parser_exports);
function limpiarCelda(raw) {
  return raw.replace(/^"+|"+$/g, "").trim();
}
function parseNumero(raw) {
  if (!raw) return null;
  const n = Number(raw.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
function minutosDesdeMedianoche(hora, ampm) {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(hora.trim());
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const upper = ampm.trim().toUpperCase();
  if (upper === "PM" && h !== 12) h += 12;
  if (upper === "AM" && h === 12) h = 0;
  return h * 60 + min;
}
function hora24Desde12(hora, ampm) {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(hora.trim());
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const upper = ampm.trim().toUpperCase();
  if (upper === "PM" && h !== 12) h += 12;
  if (upper === "AM" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${min}`;
}
var COLUMNAS_GAS = [
  { indice: 3, nombre: "TVOC", unidad: "ppm" },
  { indice: 4, nombre: "CO", unidad: "ppm" },
  { indice: 5, nombre: "CO2", unidad: "ppm" },
  { indice: 6, nombre: "NO2", unidad: "ppm" },
  { indice: 7, nombre: "NO", unidad: "ppm" },
  { indice: 8, nombre: "SO2", unidad: "ppm" }
];
function parsearCsvGases(contenido) {
  const lineas = contenido.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lineas.length < 2) {
    throw new Error("El archivo no contiene lecturas.");
  }
  const filas = lineas.slice(1).map((l) => l.split(";").map(limpiarCelda));
  const valoresPorGas = /* @__PURE__ */ new Map();
  let primeraHora = null;
  let ultimaHora = null;
  for (const cols of filas) {
    const fecha = cols[0];
    const hora = cols[1];
    const ampm = cols[2];
    if (!fecha || !hora || !ampm) continue;
    if (!primeraHora) primeraHora = { hora, ampm };
    ultimaHora = { hora, ampm };
    for (const { indice } of COLUMNAS_GAS) {
      const valor = parseNumero(cols[indice]);
      if (valor === null) continue;
      const lista = valoresPorGas.get(indice) ?? [];
      lista.push(valor);
      valoresPorGas.set(indice, lista);
    }
  }
  const gases = COLUMNAS_GAS.filter(
    ({ indice }) => (valoresPorGas.get(indice)?.length ?? 0) > 0
  ).map(({ indice, nombre, unidad }) => {
    const valores = valoresPorGas.get(indice);
    const promedio = valores.reduce((a, b) => a + b, 0) / valores.length;
    const maximo = Math.max(...valores);
    return { nombre, unidad, promedio, maximo };
  });
  if (gases.length === 0) {
    throw new Error("No se reconocieron lecturas de gases en el archivo.");
  }
  const horaInicio = primeraHora ? hora24Desde12(primeraHora.hora, primeraHora.ampm) : null;
  const horaFin = ultimaHora ? hora24Desde12(ultimaHora.hora, ultimaHora.ampm) : null;
  let tiempoExposicion = null;
  if (primeraHora && ultimaHora) {
    const mIni = minutosDesdeMedianoche(primeraHora.hora, primeraHora.ampm);
    const mFin = minutosDesdeMedianoche(ultimaHora.hora, ultimaHora.ampm);
    if (mIni !== null && mFin !== null) {
      const totalMin = mFin >= mIni ? mFin - mIni : mFin + 24 * 60 - mIni;
      const h = Math.floor(totalMin / 60);
      const min = totalMin % 60;
      tiempoExposicion = h > 0 ? `${h}h ${min}min` : `${min} min`;
    }
  }
  return { gases, horaInicio, horaFin, tiempoExposicion };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  parsearCsvGases
});
