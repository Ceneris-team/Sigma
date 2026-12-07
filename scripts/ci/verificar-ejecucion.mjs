#!/usr/bin/env node
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { evaluarEjecucion, leerGithub, repoGithub } from "./controles.mjs";

try {
  const repo = repoGithub(process.env.GITHUB_REPOSITORY);
  const run = process.env.GITHUB_RUN_ID,
    intento = process.env.GITHUB_RUN_ATTEMPT;
  if (!/^\d+$/.test(run ?? "") || !/^\d+$/.test(intento ?? ""))
    throw new Error("Falta la ejecución/intento actual de Actions.");
  const jobs = [];
  for (let pagina = 1; ; pagina++) {
    const datos = await leerGithub(
      `/repos/${repo}/actions/runs/${run}/attempts/${intento}/jobs?per_page=100&page=${pagina}`,
    );
    if (!Array.isArray(datos.jobs))
      throw new Error("Respuesta de jobs inválida.");
    jobs.push(...datos.jobs);
    if (datos.jobs.length < 100) break;
    if (pagina >= 20) throw new Error("Listado de jobs incompleto.");
  }
  // Solo la ejecución manual (escaneo completo de Semgrep) queda fuera de la
  // meta de duración; cualquier otro evento, o uno desconocido, la exige.
  const informe = evaluarEjecucion(
    jobs,
    JSON.parse(process.env.CI_RESULTADOS ?? "{}"),
    Date.now(),
    { exigirDuracion: process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" },
  );
  const salida = {
    ticket: "SS-32",
    ...informe,
    ejecucion: `https://github.com/${repo}/actions/runs/${run}/attempts/${intento}`,
  };
  console.log(JSON.stringify(salida, null, 2));
  mkdirSync("reportes", { recursive: true });
  writeFileSync("reportes/ci-general.json", JSON.stringify({
    ...salida,
    sha: /^[a-f0-9]{40,64}$/i.test(process.env.GITHUB_SHA ?? "") ? process.env.GITHUB_SHA : "NO_VERIFICADO",
  }, null, 2) + "\n");
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### SS-32 · CI\n\nEstado: **${informe.estado}**. Duración medida: ${informe.duracionSegundos} s (límite: menos de ${informe.limiteSegundos} s; meta ${informe.metaDuracion === "EXIGIDA" ? "exigida" : "informativa en ejecución manual"}). Medición: ${informe.medicion}.\n\n[Ver ejecución](${salida.ejecucion})\n`,
    );
  process.exitCode =
    informe.estado === "PASA" || informe.estado === "PASA_SIN_META_DURACION"
      ? 0
      : 1;
} catch {
  mkdirSync("reportes", { recursive: true });
  writeFileSync("reportes/ci-general.json", JSON.stringify({
    ticket: "SS-32", estado: "NO_APROBADO", motivo: "Faltan controles aprobados o metadatos verificables; consultar los jobs anteriores.",
  }, null, 2) + "\n");
  console.error(
    "CI no aprobado: falta un control correcto, una medición válida o acceso a los metadatos de esta ejecución. Revisa los jobs anteriores y los permisos Actions: read. No se registraron tokens.",
  );
  process.exitCode = 1;
}
