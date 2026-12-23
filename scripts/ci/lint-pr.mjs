import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { cambiosLint } from "./cambios-lint.mjs";

const archivos = cambiosLint(execFileSync("git", [
  "diff", "--name-status", "--no-renames", "-z", "HEAD^1", "HEAD",
], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));

for (const proyecto of ["backend", "frontend"]) {
  const cwd = resolve(proyecto);
  const rutas = archivos.map(c => c.archivo)
    .filter(r => r.startsWith(proyecto + "/") && /\.[cm]?[jt]sx?$/i.test(r))
    .map(r => resolve(r));
  if (!rutas.length) continue;
  const { ESLint } = createRequire(resolve(cwd, "package.json"))("eslint");
  // Las rutas de Next incluyen corchetes y paréntesis literales.
  const eslint = new ESLint({ cwd, globInputPaths: false });
  const resultados = await eslint.lintFiles(rutas);
  const formato = await eslint.loadFormatter("stylish");
  console.log(await formato.format(resultados));
  if (resultados.some(r => r.errorCount)) process.exitCode = 1;
}
