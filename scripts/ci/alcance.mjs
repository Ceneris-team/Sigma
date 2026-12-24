#!/usr/bin/env node
// Decide qué pasos del CI necesita un PR. Escribe en GITHUB_OUTPUT:
//   codigo=true|false        false si solo cambian documentos
//   dependencias=true|false  true si cambia un package-lock.json o .trivyignore
//   backend=true|false       false si solo cambia el frontend (y documentos)
// Ante cualquier duda (ejecución manual, git falla) responde true a todo.
//
// En un pull_request, actions/checkout deja el commit de fusión del PR: su
// primer padre (HEAD^1) es la punta de la rama base, así que el diff entre
// ambos son exactamente los cambios del PR. Requiere fetch-depth >= 2.
import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { cambiaDependencias, esSoloDocumentacion, esSoloFrontend } from "./controles.mjs";

let codigo = true;
let dependencias = true;
let backend = true;
if (process.env.GITHUB_EVENT_NAME === "pull_request") {
  try {
    const archivos = execFileSync(
      "git",
      ["diff", "--name-only", "-z", "HEAD^1", "HEAD"],
      { encoding: "utf8" },
    )
      .split("\0")
      .filter(Boolean);
    codigo = !esSoloDocumentacion(archivos);
    dependencias = cambiaDependencias(archivos);
    backend = !esSoloFrontend(archivos);
  } catch {
    codigo = dependencias = backend = true;
  }
}
const salida = `codigo=${codigo}\ndependencias=${dependencias}\nbackend=${backend}`;
console.log(salida);
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `${salida}\n`);
if (!codigo && process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    "Solo cambian documentos: se omiten instalación, build y arranque.\n",
  );
