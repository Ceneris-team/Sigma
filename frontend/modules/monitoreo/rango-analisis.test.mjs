import test from "node:test";
import assert from "node:assert/strict";
import { errorRangoAnalisis } from "./rango-analisis.ts";

test("admite el registro completo y extremos abiertos", () => {
  for (const [desde, hasta] of [
    ["", ""],
    ["2026-11-11T08:00", ""],
    ["", "2026-11-11T16:00"],
  ])
    assert.equal(errorRangoAnalisis(desde, hasta), null);
});
test("admite rangos ordenados y una sola hora exacta", () => {
  assert.equal(
    errorRangoAnalisis("2026-11-11T08:00", "2026-11-11T16:00"),
    null,
  );
  assert.equal(
    errorRangoAnalisis("2026-11-11T08:00", "2026-11-11T08:00:00"),
    null,
  );
});
test("rechaza un rango invertido restaurado desde URL", () => {
  assert.match(
    errorRangoAnalisis("2026-11-11T15:00", "2026-11-11T09:00"),
    /posterior/,
  );
});
test("compara fechas completas al cruzar medianoche", () => {
  assert.equal(
    errorRangoAnalisis("2026-11-11T23:00", "2026-11-12T01:00"),
    null,
  );
  assert.match(
    errorRangoAnalisis("2026-11-12T01:00", "2026-11-11T23:00"),
    /posterior/,
  );
});
test("rechaza fechas ilegibles y horas imposibles", () => {
  assert.match(errorRangoAnalisis("invalida", "2026-11-11T09:00"), /válidas/);
  assert.match(errorRangoAnalisis("", "2026-11-11T25:00"), /válidas/);
});
