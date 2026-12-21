import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluarEjecucion,
  evaluarProteccion,
  JOBS_CI,
  CHECK_CI,
  repoGithub,
  esSoloDocumentacion,
} from "./controles.mjs";

test("alcance: un PR solo de documentos omite pruebas y build", () => {
  assert.equal(
    esSoloDocumentacion([
      "backend/qa/sigma/06_Informes/informe.pdf",
      "backend/qa/sigma/03_Evidencias/SS-34/README.md",
      "docs/ci.md",
      "README.md",
      "docs/capturas/paso 1.png",
    ]),
    true,
  );
});
test("alcance: código, JSON o configuración obligan a correr todo", () => {
  for (const archivo of [
    "backend/src/main.ts",
    "backend/qa/sigma/scripts/poc.ts",
    "docs/arquitectura/HT-26_inventario.json",
    "docs/script.mjs",
    ".github/workflows/ci.yml",
    "frontend/public/logo.png",
    "backend/package-lock.json",
  ])
    assert.equal(esSoloDocumentacion(["docs/ci.md", archivo]), false, archivo);
  assert.equal(esSoloDocumentacion([]), false);
  assert.equal(esSoloDocumentacion(null), false);
});

const inicio = Date.parse("2026-12-01T12:00:00Z");
const resultados = () =>
  Object.fromEntries(
    Object.keys(JOBS_CI).map((id) => [id, { result: "success" }]),
  );
const jobs = () =>
  Object.values(JOBS_CI).map((name) => ({
    name,
    status: "completed",
    conclusion: "success",
    started_at: new Date(inicio).toISOString(),
    completed_at: new Date(inicio + 300000).toISOString(),
  }));
function proteccion() {
  return {
    required_status_checks: { strict: true, checks: [{ context: CHECK_CI }] },
    enforce_admins: { enabled: true },
    required_pull_request_reviews: {
      required_approving_review_count: 1,
      dismiss_stale_reviews: true,
      require_last_push_approval: true,
    },
    allow_force_pushes: { enabled: false },
    allow_deletions: { enabled: false },
  };
}
test("SS-32: aprueba los cuatro controles completos dentro del límite y deja evidencia temporal", () => {
  const r = evaluarEjecucion(jobs(), resultados(), inicio + 350000);
  assert.equal(r.estado, "PASA");
  assert.equal(r.duracionSegundos, 350);
  assert.equal(r.medicion, "HASTA_DECISION_CI");
});
for (const estado of ["failure", "cancelled", "skipped", "timed_out"]) {
  test(`SS-32: un job ${estado} nunca permite aprobar`, () => {
    const r = resultados();
    r.backend.result = estado;
    assert.throws(
      () => evaluarEjecucion(jobs(), r, inicio + 350000),
      /incompleto o fallido/,
    );
  });
}
test("SS-32: faltantes, duplicados o resultados parciales no aprueban", () => {
  const lista = jobs();
  assert.throws(() =>
    evaluarEjecucion(lista.slice(1), resultados(), inicio + 350000),
  );
  assert.throws(() =>
    evaluarEjecucion([...lista, lista[0]], resultados(), inicio + 350000),
  );
  assert.throws(() => evaluarEjecucion(lista, {}, inicio + 350000));
  lista[0].conclusion = "failure";
  assert.throws(() => evaluarEjecucion(lista, resultados(), inicio + 350000));
});
test("SS-32: exactamente 10 minutos ya incumple la meta menor de 10 minutos", () => {
  assert.equal(
    evaluarEjecucion(jobs(), resultados(), inicio + 599999).estado,
    "PASA",
  );
  assert.equal(
    evaluarEjecucion(jobs(), resultados(), inicio + 600000).estado,
    "NO_PASA_DURACION",
  );
  assert.equal(
    evaluarEjecucion(jobs(), resultados(), inicio + 601000).estado,
    "NO_PASA_DURACION",
  );
});
test("SS-32: en la ejecución manual la duración se informa pero no bloquea", () => {
  const r = evaluarEjecucion(jobs(), resultados(), inicio + 700000, {
    exigirDuracion: false,
  });
  assert.equal(r.estado, "PASA_SIN_META_DURACION");
  assert.equal(r.metaDuracion, "INFORMATIVA");
  assert.equal(r.duracionSegundos, 700);
  assert.equal(
    evaluarEjecucion(jobs(), resultados(), inicio + 350000, {
      exigirDuracion: false,
    }).estado,
    "PASA",
  );
  assert.equal(
    evaluarEjecucion(jobs(), resultados(), inicio + 700000).metaDuracion,
    "EXIGIDA",
  );
});
test("SS-32: sin meta de duración, un job fallido sigue sin aprobar", () => {
  const r = resultados();
  r.sast.result = "cancelled";
  assert.throws(
    () =>
      evaluarEjecucion(jobs(), r, inicio + 700000, { exigirDuracion: false }),
    /incompleto o fallido/,
  );
});
test("SS-32: la meta de duración solo se relaja en workflow_dispatch", () => {
  const ci = readFileSync(
    new URL("../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  assert.match(
    ci,
    /timeout-minutes: \$\{\{ github\.event_name == 'workflow_dispatch' && 20 \|\| 8 \}\}/,
  );
  const verificar = readFileSync(
    new URL("./verificar-ejecucion.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    verificar,
    /exigirDuracion: process\.env\.GITHUB_EVENT_NAME !== "workflow_dispatch"/,
  );
});
test("SS-32: después de finalizar usa la hora real de fin, no la de consultar el informe", () => {
  const lista = [
    ...jobs(),
    {
      name: CHECK_CI,
      status: "completed",
      conclusion: "success",
      completed_at: new Date(inicio + 380000).toISOString(),
    },
  ];
  const r = evaluarEjecucion(lista, resultados(), inicio + 3600000);
  assert.equal(r.duracionSegundos, 380);
  assert.equal(r.medicion, "FINAL");
});
test("SS-32: las colas intermedias no desaparecen de la medición", () => {
  const lista = jobs();
  lista[1].started_at = new Date(inicio + 400000).toISOString();
  lista[1].completed_at = new Date(inicio + 610000).toISOString();
  assert.equal(
    evaluarEjecucion(lista, resultados(), inicio + 620000).estado,
    "NO_PASA_DURACION",
  );
});

test("SS-32: una aprobación final fallida no se convierte en verde al auditar después", () => {
  const lista = [
    ...jobs(),
    {
      name: CHECK_CI,
      status: "completed",
      conclusion: "failure",
      completed_at: new Date(inicio + 380000).toISOString(),
    },
  ];
  assert.throws(
    () => evaluarEjecucion(lista, resultados(), inicio + 390000),
    /no terminó correctamente/,
  );
});
test("SS-32: rechaza tiempos inválidos, invertidos o en el futuro", () => {
  for (const fecha of ["no-fecha", new Date(inicio + 900000).toISOString()]) {
    const lista = jobs();
    lista[0].started_at = fecha;
    assert.throws(() => evaluarEjecucion(lista, resultados(), inicio + 350000));
  }
  assert.throws(() => evaluarEjecucion(jobs(), resultados(), inicio + 1000));
});
test("SS-32: protección efectiva exige CI, revisión, actualización y protección de administradores", () => {
  assert.deepEqual(evaluarProteccion(proteccion()), {
    estado: "PASA",
    faltantes: [],
  });
  assert.equal(evaluarProteccion(null).estado, "NO_PASA");
  const p = proteccion();
  p.required_pull_request_reviews.required_approving_review_count = 0;
  assert.equal(evaluarProteccion(p).estado, "NO_PASA");
  p.required_pull_request_reviews.required_approving_review_count = 1;
  p.enforce_admins.enabled = false;
  assert.equal(evaluarProteccion(p).estado, "NO_PASA");
});
test("SS-32: un check parecido u opcional no satisface la protección", () => {
  const p = proteccion();
  p.required_status_checks.checks = [{ context: "CI opcional" }];
  assert(evaluarProteccion(p).faltantes.includes("check CI aprobado"));
  p.required_status_checks.contexts = [CHECK_CI];
  p.required_status_checks.strict = false;
  assert(evaluarProteccion(p).faltantes.includes("rama actualizada"));
});
test("SS-32: el payload versionado exige una revisión y el check final sin forzar publicaciones", () => {
  const p = JSON.parse(
    readFileSync(
      new URL("../../.github/protection/main.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(p.required_status_checks.checks[0].context, CHECK_CI);
  assert.equal(
    p.required_pull_request_reviews.required_approving_review_count,
    1,
  );
  assert.equal(p.enforce_admins, true);
  assert.equal(p.allow_force_pushes, false);
});
test("SS-32: valida el repositorio antes de construir rutas de API", () => {
  assert.equal(repoGithub("Ceneris-team/Sigma"), "Ceneris-team/Sigma");
  for (const valor of [
    undefined,
    "../repositorio",
    "equipo/repo/rama",
    "https://github.com/equipo/repo",
  ])
    assert.throws(() => repoGithub(valor));
});
