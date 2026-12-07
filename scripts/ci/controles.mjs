export const JOBS_CI = Object.freeze({
  backend: "Backend (lint, tipos, pruebas y build)",
  frontend: "Frontend (lint, tipos, pruebas y build)",
  dependencias: "Seguridad (dependencias críticas)",
  sast: "Seguridad (análisis estático)",
});
export const CHECK_CI = "CI aprobado";
export const LIMITE_SEGUNDOS = 600;

// Archivos que no se compilan, no se prueban y ningún test lee: documentos de
// docs/ y de backend/qa/ (informes, evidencias, capturas) y cualquier .md.
// Los .json, .ts, .mjs, etc. de esas carpetas SÍ cuentan como código: hay
// pruebas que leen JSON de docs/ y tsc compila los .ts de backend/qa/.
const DOCUMENTO = /\.(md|pdf|png|jpe?g|gif|webp|docx|xlsx|pptx|txt|html|csv|patch)$/i;

/** true solo si TODOS los archivos son documentos; una lista vacía o rara, false. */
export function esSoloDocumentacion(archivos) {
  if (!Array.isArray(archivos) || archivos.length === 0) return false;
  return archivos.every(
    (f) =>
      typeof f === "string" &&
      (/\.md$/i.test(f) ||
        (/^(docs|backend\/qa)\//.test(f) && DOCUMENTO.test(f))),
  );
}

/**
 * Los jobs cancelados, omitidos, repetidos o sin tiempos válidos nunca aprueban.
 * La meta de duración se exige salvo que `exigirDuracion` sea false: en la
 * ejecución manual Semgrep revisa todo el código y la duración solo se informa.
 */
export function evaluarEjecucion(
  jobs,
  resultados,
  ahora = Date.now(),
  { exigirDuracion = true } = {},
) {
  if (
    !Array.isArray(jobs) ||
    !resultados ||
    typeof resultados !== "object" ||
    !Number.isFinite(ahora)
  )
    throw new Error("Datos de ejecución inválidos.");
  const seleccionados = [];
  for (const [id, nombre] of Object.entries(JOBS_CI)) {
    const encontrados = jobs.filter((j) => j.name === nombre);
    if (
      resultados[id]?.result !== "success" ||
      encontrados.length !== 1 ||
      encontrados[0].status !== "completed" ||
      encontrados[0].conclusion !== "success"
    )
      throw new Error(`Control incompleto o fallido: ${id}.`);
    seleccionados.push(encontrados[0]);
  }
  const comienzos = seleccionados.map((j) => Date.parse(j.started_at));
  const finales = seleccionados.map((j) => Date.parse(j.completed_at));
  if (
    [...comienzos, ...finales].some((v) => !Number.isFinite(v)) ||
    comienzos.some((v, i) => v > finales[i]) ||
    finales.some((v) => v > ahora)
  )
    throw new Error("Marcas de tiempo inválidas.");
  const puerta = jobs.find((j) => j.name === CHECK_CI);
  if (puerta?.status === "completed" && puerta.conclusion !== "success") {
    throw new Error("La aprobación final de CI no terminó correctamente.");
  }
  const fin =
    puerta?.status === "completed" ? Date.parse(puerta.completed_at) : ahora;
  if (!Number.isFinite(fin) || fin < Math.max(...finales) || fin > ahora)
    throw new Error("Fin de ejecución inválido.");
  const duracionSegundos = (fin - Math.min(...comienzos)) / 1000;
  return {
    estado:
      duracionSegundos < LIMITE_SEGUNDOS
        ? "PASA"
        : exigirDuracion
          ? "NO_PASA_DURACION"
          : "PASA_SIN_META_DURACION",
    duracionSegundos,
    limiteSegundos: LIMITE_SEGUNDOS,
    metaDuracion: exigirDuracion ? "EXIGIDA" : "INFORMATIVA",
    medicion: puerta?.status === "completed" ? "FINAL" : "HASTA_DECISION_CI",
    controles: Object.keys(JOBS_CI),
  };
}

/** Comprueba protección clásica efectiva leída de GitHub; no aplica cambios. */
export function evaluarProteccion(p) {
  const contextos = new Set([
    ...(p?.required_status_checks?.contexts ?? []),
    ...(p?.required_status_checks?.checks ?? []).map((c) => c.context),
  ]);
  const faltantes = [];
  if (!contextos.has(CHECK_CI)) faltantes.push("check CI aprobado");
  if (p?.required_status_checks?.strict !== true)
    faltantes.push("rama actualizada");
  if (p?.enforce_admins?.enabled !== true)
    faltantes.push("aplicación a administradores");
  const r = p?.required_pull_request_reviews;
  if (
    !(
      Number.isInteger(r?.required_approving_review_count) &&
      r.required_approving_review_count >= 1
    )
  )
    faltantes.push("una revisión aprobada");
  if (r?.dismiss_stale_reviews !== true)
    faltantes.push("invalidar aprobaciones antiguas");
  if (r?.require_last_push_approval !== true)
    faltantes.push("aprobar el último push");
  if (p?.allow_force_pushes?.enabled !== false)
    faltantes.push("prohibir force push");
  if (p?.allow_deletions?.enabled !== false)
    faltantes.push("prohibir borrado de main");
  return { estado: faltantes.length ? "NO_PASA" : "PASA", faltantes };
}

export async function leerGithub(ruta, env = process.env) {
  if (!env.GITHUB_TOKEN) throw new Error("Falta GITHUB_TOKEN de lectura.");
  const respuesta = await fetch(`https://api.github.com${ruta}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!respuesta.ok)
    throw new Error(
      "GitHub no permitió verificar los metadatos. Revisa acceso, plan y configuración; no se certifica el resultado.",
    );
  return respuesta.json();
}
export function repoGithub(valor) {
  if (
    typeof valor !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(valor) ||
    [".", ".."].includes(valor.split("/")[1])
  )
    throw new Error(
      "Configura GITHUB_REPOSITORY como organización/repositorio.",
    );
  return valor;
}
