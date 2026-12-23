#!/usr/bin/env node
// QA SS-32 (HT-15) · CP-453 y CP-454. Introduce fallos temporales, corre los mismos pasos de compilación
// de ci.yml y comprueba si el CI los detendría. Restaura siempre los archivos (finally). No usa Git ni GitHub.
import { readFileSync, writeFileSync } from "node:fs";
import { exec } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const raiz = resolve(fileURLToPath(import.meta.url), "../../../../..");
const BACK = resolve(raiz, "backend/src/common/codigo-proyecto.ts"), FRONT = resolve(raiz, "frontend/modules/monitoreo/rango-analisis.ts");
const orig = { [BACK]: readFileSync(BACK, "utf8"), [FRONT]: readFileSync(FRONT, "utf8") };
const correr = (dir, cmd) => new Promise((ok) => exec(cmd, { cwd: resolve(raiz, dir), maxBuffer: 5e7, env: { ...process.env, NO_COLOR: "1" } }, (e, so, se) => ok({ c: e ? (e.code ?? 1) : 0, t: so + se })));
const extracto = (t, re) => t.split(/\r?\n/).filter((l) => re.test(l)).slice(0, 3).map((l) => "      " + l.trim().slice(0, 170)).join("\n");
const poner = (ruta, f) => { const n = f(orig[ruta]); if (n === orig[ruta]) throw new Error("No se aplicó el fallo en " + ruta); writeFileSync(ruta, n); };
const workflow = readFileSync(resolve(raiz, ".github/workflows/ci.yml"), "utf8").replace(/^\s*#.*$/gm, "");
const enCI = (re) => (re.test(workflow) ? "SÍ" : "NO");
let mal = 0;
const fila = (n, d, r, esperado) => { const ok = (r.c === 0) === esperado; if (!ok) mal++; console.log(`  ${n}: salida ${r.c} · ${d}`); };
try {
  console.log("Pasos de ci.yml (comentarios excluidos)");
  console.log(`  lint: ${enCI(/eslint|run lint|lint-errores/)} · pruebas: ${enCI(/npm (run )?test|jest|node --test/)} · build: ${enCI(/npm run build/)} · typecheck aparte: ${enCI(/typecheck|tsc/)}`);
  console.log("\nA. Error de lint y de lógica en backend y frontend");
  poner(BACK, (s) => s.replace("String(n).padStart", "String(n + 1).padStart") + "\nexport function qaSs32() {\n  debugger;\n}\n");
  poner(FRONT, (s) => s.replace("inicio > fin", "inicio < fin") + "\nexport const qaSs32: any = 1;\n");
  const [lb, tb, lf, tf] = await Promise.all([
    correr("backend", "npx eslint src/common/codigo-proyecto.ts --rule \"prettier/prettier: off\""), correr("backend", "npx jest src/common/codigo-proyecto.spec.ts --reporters=default"),
    correr("frontend", "npx eslint modules/monitoreo/rango-analisis.ts"), correr("frontend", "node --test modules/monitoreo/rango-analisis.test.mjs")]);
  fila("ESLint backend (no está en el CI)", "detecta el error", lb, false); console.log(extracto(lb.t, /debugger/));
  fila("Jest backend (no está en el CI)", "detecta el error", tb, false); console.log(extracto(tb.t, /^Tests:|●.*›/));
  fila("ESLint frontend (no está en el CI)", "detecta el error", lf, false); console.log(extracto(lf.t, /no-explicit-any/));
  fila("node --test frontend (no está en el CI)", "detecta el error", tf, false); console.log(extracto(tf.t, /^ℹ (pass|fail)/));
  const [bb, bf] = await Promise.all([correr("backend", "npm run build"), correr("frontend", "npm run build")]);
  fila("CI · Compilar backend", bb.c ? "se detiene" : "PASA con los errores dentro", bb, true);
  fila("CI · Compilar frontend", bf.c ? "se detiene" : "PASA con los errores dentro", bf, true);
  console.log("\nB. Error de tipos en backend y frontend");
  poner(BACK, (s) => s + "\nexport const qaSs32: number = 'texto';\n"); poner(FRONT, (s) => s + "\nexport const qaSs32: number = 'texto';\n");
  const [cb, cf] = await Promise.all([correr("backend", "npm run build"), correr("frontend", "npm run build")]);
  fila("CI · Compilar backend", cb.c ? "se detiene" : "PASA", cb, false); console.log(extracto(cb.t, /TS2322|error/i));
  fila("CI · Compilar frontend", cf.c ? "se detiene" : "PASA", cf, false); console.log(extracto(cf.t, /not assignable|Type error/i));
} finally { for (const r in orig) writeFileSync(r, orig[r]); console.log("\nArchivos restaurados."); }
console.log(mal ? `${mal} comprobaciones distintas de lo previsto` : "Conclusión: el CI detiene los errores de tipos y deja pasar los de lint y de pruebas.");
process.exitCode = mal ? 1 : 0;
