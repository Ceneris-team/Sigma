import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluarProteccion,
  CHECK_CI,
  repoGithub,
  esSoloDocumentacion,
  esSoloFrontend,
  cambiaDependencias,
} from "./controles.mjs";

test("SS-32: el PR comprueba ambos proyectos dentro de 600 segundos", () => {
  const ci = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  for (const proyecto of ["backend", "frontend"]) {
    const pasos = ci.split(/^      - /m).filter(p => p.includes("working-directory: " + proyecto));
    for (const orden of ["npm run typecheck", "npm run build", proyecto === "backend" ? "npm run test:ci" : "npm test"]) {
      assert(pasos.some(p => p.includes("run: " + orden) && !p.includes("continue-on-error")), proyecto + " " + orden);
    }
  }
  assert.match(ci, /run: node scripts\/ci\/lint-pr.mjs/);
  assert.match(ci, /timeout-minutes: 10\s/);
});

test("SS-32: reglas sin excepciones, con aprobación y un único check vigente", () => {
  for (const rama of ["main", "develop"]) {
    const r = JSON.parse(readFileSync(new URL(`../../docs/ci/ruleset-${rama}.json`, import.meta.url)));
    assert.equal(r.enforcement, "active");
    assert.deepEqual(r.bypass_actors, []);
    assert.deepEqual(r.conditions.ref_name, {include: ["refs/heads/" + rama], exclude: []});
    const reglas = Object.fromEntries(r.rules.map(v => [v.type, v.parameters]));
    assert(reglas.pull_request.required_approving_review_count >= 1);
    assert.deepEqual(reglas.required_status_checks.required_status_checks, [{context: CHECK_CI, integration_id: 15368}]);
  }
});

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

test("alcance: Trivy corre solo si cambia un lockfile o sus excepciones", () => {
  for (const f of ["backend/package-lock.json", "package-lock.json", ".trivyignore"])
    assert.equal(cambiaDependencias(["docs/ci.md", f]), true, f);
  assert.equal(cambiaDependencias(["backend/src/main.ts", "backend/package.json"]), false);
  assert.equal(cambiaDependencias(null), true);
});
test("alcance: Jest completo del backend salvo en PR de solo frontend", () => {
  assert.equal(esSoloFrontend(["frontend/app/page.tsx", "docs/ci.md"]), true);
  for (const f of ["backend/src/main.ts", "frontend/public/images/sigma-logo.png",
    ".github/workflows/ci.yml", "scripts/ci/smoke.mjs", "docker-compose.yml", "frontend.md.ts"])
    assert.equal(esSoloFrontend(["frontend/app/page.tsx", f]), false, f);
  for (const v of [[], null, ["docs/ci.md"]]) assert.equal(esSoloFrontend(v), false);
});
test("un PR de solo frontend corre las pruebas del backend que leen su código", () => {
  const ci = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const paso = (n) => ci.split(/^      - /m).find((p) => p.startsWith(`name: ${n}\n`)) ?? "";
  assert.match(paso("Pruebas backend sobre PostgreSQL temporal"), /outputs\.backend == 'true'/);
  assert.match(paso("Pruebas backend que usan el frontend"), /outputs\.backend == 'false'[\s\S]*git grep -l frontend/);
});
test("el job del CI se llama igual que el check obligatorio de los rulesets", () => {
  const leer = (r) => readFileSync(new URL(`../../${r}`, import.meta.url), "utf8");
  assert.match(leer(".github/workflows/ci.yml"), new RegExp(`^    name: ${CHECK_CI}$`, "m"));
  for (const rama of ["develop", "main"]) {
    const regla = JSON.parse(leer(`docs/ci/ruleset-${rama}.json`)).rules.find(
      (r) => r.type === "required_status_checks",
    );
    assert.deepEqual(
      regla.parameters.required_status_checks.map((c) => c.context),
      [CHECK_CI],
    );
  }
});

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
