#!/usr/bin/env node
// QA SS-32 (HT-15) ronda 2 · CP-588 y CP-589. Comprueba que los controles que el arreglo
// agregó al CI realmente detienen un PR, y que el contrato nuevo no pasa en vacío.
// Crea una rama local temporal, nunca toca ramas compartidas ni hace push.
import { execFileSync } from "node:child_process";
import { writeFileSync, rmSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const raiz = process.cwd();
const RAMA = "qa-ss32-sanity-r2";
const git = (...a) => execFileSync("git", a, { cwd: raiz, encoding: "utf8" });
const origen = git("branch", "--show-current").trim();
const correr = (cmd, args, cwd = raiz) => {
  try { return { c: 0, t: execFileSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 5e7, env: { ...process.env, NO_COLOR: "1" } }) }; }
  catch (e) { return { c: e.status ?? 1, t: (e.stdout ?? "") + (e.stderr ?? "") }; }
};
const linea = (n, esperado, r) => {
  const ok = (r.c !== 0) === esperado;
  console.log(`${ok ? "OK " : "MAL"} ${n} · salida ${r.c} · ${esperado ? "debía detener el PR" : "debía dejar pasar"}`);
  return ok;
};

let bien = true;
const FALLO_BACK = resolve(raiz, "backend/src/qa-ss32-r2.ts");
const FALLO_FRONT = resolve(raiz, "frontend/modules/qa-ss32-r2.ts");
try {
  console.log(`Rama de origen: ${origen} · HEAD ${git("rev-parse", "--short", "HEAD").trim()}\n`);

  // --- CP-588 · el lint del PR detiene un error de lint en cada proyecto ---
  console.log("CP-588 · Lint de los archivos del PR");
  git("switch", "-c", RAMA);
  writeFileSync(FALLO_BACK, "export function qaSs32R2(): void {\n  debugger;\n}\n");
  writeFileSync(FALLO_FRONT, "export const qaSs32R2: any = 1;\n");
  git("add", "backend/src/qa-ss32-r2.ts", "frontend/modules/qa-ss32-r2.ts");
  git("-c", "user.name=QA", "-c", "user.email=qa@local", "commit", "-q", "-m", "QA SS-32 R2: fallo de lint inyectado");
  const lint = correr("node", ["scripts/ci/lint-pr.mjs"]);
  bien = linea("lint-pr.mjs con error de lint en backend y frontend", true, lint) && bien;
  console.log(lint.t.split(/\r?\n/).filter((l) => /error|problem/i.test(l)).slice(0, 8).map((l) => "      " + l.trim()).join("\n"));

  // --- CP-588b · sin errores, el mismo control deja pasar ---
  writeFileSync(FALLO_BACK, "export function qaSs32R2(): void {\n  return;\n}\n");
  writeFileSync(FALLO_FRONT, "export const qaSs32R2: number = 1;\n");
  git("add", "backend/src/qa-ss32-r2.ts", "frontend/modules/qa-ss32-r2.ts");
  git("-c", "user.name=QA", "-c", "user.email=qa@local", "commit", "-q", "--amend", "-m", "QA SS-32 R2: archivos limpios");
  const limpio = correr("node", ["scripts/ci/lint-pr.mjs"]);
  bien = linea("lint-pr.mjs con los mismos archivos ya corregidos", false, limpio) && bien;

  // --- CP-589 · el contrato nuevo no pasa en vacío (mutación de ci.yml) ---
  console.log("\nCP-589 · el contrato SS-32 detecta la pérdida de un control");
  const CI = resolve(raiz, ".github/workflows/ci.yml");
  const ci = readFileSync(CI, "utf8");
  const mutaciones = {
    "quitar las pruebas del frontend": (s) => s.replace(/ {6}- name: Pruebas frontend\r?\n( {8}.*\r?\n)+/, ""),
    "quitar las pruebas del backend": (s) => s.replace(/ {6}- name: Pruebas backend sobre PostgreSQL temporal\r?\n( {8}.*\r?\n?)+/, ""),
    "quitar el lint del PR": (s) => s.replace(/ {6}- name: Lint de los archivos del PR\r?\n( {8}.*\r?\n)+/, ""),
    "subir el límite a 15 minutos": (s) => s.replace("timeout-minutes: 10", "timeout-minutes: 15"),
  };
  for (const [nombre, f] of Object.entries(mutaciones)) {
    const nuevo = f(ci);
    if (nuevo === ci) { console.log(`MAL ${nombre}: la mutación no se aplicó`); bien = false; continue; }
    writeFileSync(CI, nuevo);
    const r = correr("node", ["--test", "scripts/ci/pipeline.test.mjs"]);
    bien = linea(`contrato tras ${nombre}`, true, r) && bien;
    writeFileSync(CI, ci);
  }
  const control = correr("node", ["--test", "scripts/ci/pipeline.test.mjs"]);
  bien = linea("contrato con ci.yml intacto", false, control) && bien;
} finally {
  for (const f of [FALLO_BACK, FALLO_FRONT]) rmSync(f, { force: true });
  try { git("checkout", "--", "."); } catch {}
  git("switch", origen);
  try { git("branch", "-D", RAMA); } catch {}
  console.log(`\nRama temporal eliminada. De vuelta en ${git("branch", "--show-current").trim()}.`);
}
console.log(bien ? "\nConclusión: los controles nuevos detienen el PR y el contrato no pasa en vacío." : "\nConclusión: al menos un control no se comporta como el ticket promete.");
process.exitCode = bien ? 0 : 1;
