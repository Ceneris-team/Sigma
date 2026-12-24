// Lint de los archivos que cambia el PR en backend y frontend. Solo bloquean
// los errores NUEVOS respecto de la rama base: buena parte del backend arrastra
// errores antiguos y tocar uno de esos archivos no debe dejar el PR en rojo.
// En un pull_request, HEAD es la fusión del PR y HEAD^1 la punta de la base.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../lint-errores-nuevos.mjs", import.meta.url));
for (const cwd of ["backend", "frontend"]) {
  console.log(`== ${cwd}`);
  const { status } = spawnSync(process.execPath, [script, "\\.[cm]?[jt]sx?$"], {
    cwd,
    stdio: "inherit",
    env: { ...process.env, BASE_SHA: "HEAD^1", HEAD_SHA: "HEAD" },
  });
  if (status !== 0) process.exitCode = 1;
}
