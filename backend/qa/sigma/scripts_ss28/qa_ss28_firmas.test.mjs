// SS-28 · CP-448: qué pasa cuando los archivos de firma ya no están.
// Requiere `npm run build` en backend. Usa carpetas temporales y datos sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const BACK = process.env.QA_RAIZ ? join(process.env.QA_RAIZ, "backend") : resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const req = createRequire(join(BACK, "package.json"));
process.env.DATABASE_URL ??= "postgresql://nadie@127.0.0.1:1/ninguna";
process.env.JWT_SECRET ??= "qa-ss28-solo-pruebas-sin-uso-en-ningun-otro-sitio";
const temporal = (t) => {
  const d = mkdtempSync(join(tmpdir(), "qa-ss28-f-"));
  const antes = process.cwd();
  t.after(() => { process.chdir(antes); rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });
  return d;
};
test("CP-448 sin el archivo, custodia no propone firma y no falla; con él, sí", (t) => {
  const d = temporal(t);
  const { CadenasCustodiaService: C } = req("./dist/src/modules/cadenas-custodia/cadenas-custodia.service.js");
  const s = Object.create(C.prototype);
  const m = C.MONITORISTAS_PREDEFINIDOS[0];
  process.chdir(d);
  assert.equal(s.resolverFirmaPredefinidaMonitorista(`${m.nombres} ${m.apellidos}`), null);
  mkdirSync("uploads/firmas_monitoristas", { recursive: true });
  writeFileSync(join("uploads/firmas_monitoristas", m.archivo), "x");
  assert.match(s.resolverFirmaPredefinidaMonitorista(`${m.nombres} ${m.apellidos}`), /^\/uploads\/firmas_monitoristas\//);
});
test("CP-448 al actualizar un servidor con git pull, Git borra del disco los archivos retirados", (t) => {
  const d = temporal(t);
  const g = (cwd, ...a) => { const r = spawnSync("git", ["-c", "user.name=QA", "-c", "user.email=qa@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  const o = join(d, "origen"), s = join(d, "servidor");
  mkdirSync(join(o, "uploads"), { recursive: true });
  g(o, "init", "-q", "-b", "main"); writeFileSync(join(o, "uploads/firma.png"), "x"); writeFileSync(join(o, "a.txt"), "a");
  g(o, "add", "-A"); g(o, "commit", "-qm", "con firma"); g(d, "clone", "-q", o, s);
  assert.equal(existsSync(join(s, "uploads/firma.png")), true);
  g(o, "rm", "-q", "--cached", "uploads/firma.png"); g(o, "commit", "-qm", "retiro");
  g(s, "pull", "-q");
  assert.equal(existsSync(join(s, "uploads/firma.png")), false);
});
