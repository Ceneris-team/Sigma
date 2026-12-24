export const CHECK_CI = "CI aprobado";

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

/** true si el PR cambia versiones instaladas o las vulnerabilidades aceptadas. */
export function cambiaDependencias(archivos) {
  if (!Array.isArray(archivos)) return true;
  return archivos.some((f) => /(^|\/)package-lock\.json$|^\.trivyignore$/.test(f));
}

/**
 * true si el PR solo toca el frontend (y documentos): basta con las pruebas del
 * backend que leen código del frontend. frontend/public queda fuera porque el
 * backend usa sus imágenes en los PDF. Una lista vacía o rara, false.
 */
export function esSoloFrontend(archivos) {
  if (!Array.isArray(archivos) || esSoloDocumentacion(archivos)) return false;
  return (
    archivos.length > 0 &&
    archivos.every(
      (f) => esSoloDocumentacion([f]) || /^frontend\/(?!public\/)/.test(f),
    )
  );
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
