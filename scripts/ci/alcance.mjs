#!/usr/bin/env node
// Decide si un PR cambia código o solo documentos (ver esSoloDocumentacion).
// Escribe `codigo=true|false` en GITHUB_OUTPUT. Ante cualquier duda (push,
// ejecución manual, git falla) responde true y el job corre completo.
//
// En un pull_request, actions/checkout deja el commit de fusión del PR: su
// primer padre (HEAD^1) es la punta de la rama base, así que el diff entre
// ambos son exactamente los cambios del PR. Requiere fetch-depth >= 2.
import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { esSoloDocumentacion } from "./controles.mjs";

let codigo = true;
if (process.env.GITHUB_EVENT_NAME === "pull_request") {
  try {
    const salida = execFileSync(
      "git",
      ["diff", "--name-only", "-z", "HEAD^1", "HEAD"],
      { encoding: "utf8" },
    );
    codigo = !esSoloDocumentacion(salida.split("\0").filter(Boolean));
  } catch {
    codigo = true;
  }
}
console.log(
  codigo
    ? "El PR cambia código: se ejecutan todos los pasos."
    : "El PR solo cambia documentos: se omiten instalación, pruebas y build.",
);
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `codigo=${codigo}\n`);
if (!codigo && process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    "Solo documentos (docs/, backend/qa/ o .md): pruebas y build omitidos.\n",
  );
