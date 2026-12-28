import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import {
  git,
  esReservado,
  clasificarRuta,
  cambiosRaw,
  revisarArbol,
  auditarHistorial,
  resguardarUploads,
} from "./ht12.mjs";

function repositorio(t) {
  const raiz = mkdtempSync(join(tmpdir(), "sigma-ht12-test-"));
  const repo = join(raiz, "repo");
  mkdirSync(repo);
  git(repo, ["init", "--initial-branch=develop"]);
  git(repo, ["config", "user.name", "Prueba HT12"]);
  git(repo, ["config", "user.email", "ht12@example.invalid"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  const hooks = join(raiz, "hooks-vacios");
  mkdirSync(hooks);
  git(repo, ["config", "core.hooksPath", hooks]);
  const escribir = (ruta, bytes) => {
    const destino = join(repo, ruta);
    mkdirSync(resolve(destino, ".."), { recursive: true });
    writeFileSync(destino, bytes);
  };
  escribir("README.md", "Repositorio sintético de pruebas.\n");
  git(repo, ["add", "README.md"]);
  git(repo, ["commit", "-m", "base sintética"]);
  t.after(() => {
    const destino = resolve(raiz);
    if (
      destino.startsWith(resolve(tmpdir()) + sep) &&
      destino.split(sep).at(-1).startsWith("sigma-ht12-test-")
    )
      rmSync(destino, { recursive: true, force: true });
  });
  return { repo, escribir };
}
test("SS-94: clasifica candidatos fuera de uploads sin aprobar su publicación", () => {
  assert.equal(clasificarRuta("personal.csv"), "POSIBLES_DATOS_PERSONALES");
  assert.equal(clasificarRuta("datos.SQL"), "DATOS_REVISAR");
  assert.equal(clasificarRuta("export.zip"), "CONTENEDOR_REVISAR");
  assert.equal(clasificarRuta("imagen.png"), "DOCUMENTO_REVISAR");
  assert.equal(clasificarRuta("src/main.ts"), null);
});

test("SS-94/95: el padrón y sus copias permanecen detectables tras borrar la ruta", (t) => {
  const { repo, escribir } = repositorio(t);
  const ruta = "backend/scripts/main-data-tarma.sql";
  escribir(".gitignore", readFileSync(resolve(".gitignore")));
  escribir(ruta, "fixture sintetica");
  git(repo, ["check-ignore", ruta]);
  git(repo, ["add", "-f", ruta]);
  assert.equal(revisarArbol(repo, true).length, 1);
  git(repo, ["commit", "-m", "simular carga"]);
  assert.equal(revisarArbol(repo).length, 1);
  git(repo, ["mv", ruta, "copia.csv"]);
  git(repo, ["commit", "-m", "renombrar"]);
  const informe = auditarHistorial(repo);
  assert.equal(informe.resumen.RESTRINGIDO, 2);
  assert.equal(informe.blobs.length, 1);
  assert.equal(informe.estado, "PURGA_PENDIENTE");
});

test("HT-12: detecta uploads anidados y sus variantes de mayúsculas", () => {
  for (const ruta of [
    "uploads/a.pdf",
    "backend/uploads/firma.png",
    "Backend/UPLOADS/a.txt",
    ".artifacts/ht12/informe.json",
  ])
    assert.equal(esReservado(ruta), true);
  for (const ruta of [
    "backend/src/upload.ts",
    "docs/uploads-guia.md",
    "frontend/public/logo.png",
  ])
    assert.equal(esReservado(ruta), false);
});
test("HT-12: parser NUL conserva nombres con espacios y saltos de línea", () => {
  const id = "a".repeat(40),
    blob = "b".repeat(40);
  const { registros, commits } = cambiosRaw(
    `commit:${id}\0\n:100644 100644 ${blob} ${blob} M\0backend/uploads/nombre con\nsalto.pdf\0`,
  );
  assert.equal(commits.size, 1);
  assert.equal(registros[0].ruta, "backend/uploads/nombre con\nsalto.pdf");
});
test("HT-12: bloquea binarios y texto agregado con -f sin leer el worktree", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir(".gitignore", "**/uploads/**\n");
  git(repo, ["add", ".gitignore"]);
  escribir("backend/uploads/firma.png", Buffer.from([137, 80, 78, 71, 0, 1]));
  escribir("backend/uploads/base64.txt", "contenido privado sintético");
  git(repo, [
    "add",
    "-f",
    "backend/uploads/firma.png",
    "backend/uploads/base64.txt",
  ]);
  // Cambiar el disco después no cambia el contenido que se va a commitear.
  escribir("backend/uploads/firma.png", "");
  assert.equal(revisarArbol(repo, true).length, 2);
});
test("HT-12: admite únicamente .gitkeep regular y vacío", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir("uploads/.gitkeep", "");
  git(repo, ["add", "uploads/.gitkeep"]);
  assert.equal(revisarArbol(repo, true).length, 0);
  escribir("uploads/.gitkeep", "no vacío");
  git(repo, ["add", "uploads/.gitkeep"]);
  assert.equal(revisarArbol(repo, true).length, 1);
});
test("HT-12: no admite un enlace disfrazado de .gitkeep vacío", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir("uploads/.gitkeep", "");
  git(repo, ["add", "uploads/.gitkeep"]);
  const id = git(repo, ["hash-object", "--stdin"], "").trim();
  git(repo, [
    "update-index",
    "--add",
    "--cacheinfo",
    `120000,${id},uploads/.gitkeep`,
  ]);
  assert.equal(revisarArbol(repo, true).length, 1);
});
test("HT-12: detecta renombrar un documento a uploads y permite eliminarlo del índice", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir("documento.txt", "sintético");
  git(repo, ["add", "."]);
  git(repo, ["commit", "-m", "documento de prueba"]);
  mkdirSync(join(repo, "uploads"));
  git(repo, ["mv", "documento.txt", "uploads/documento.txt"]);
  assert.equal(revisarArbol(repo, true).length, 1);
  git(repo, ["commit", "-m", "introducción sintética"]);
  git(repo, ["rm", "--cached", "uploads/documento.txt"]);
  assert.equal(revisarArbol(repo, true).length, 0);
});
test("HT-12: borrar del árbol no equivale a purgar el historial; detecta copias renombradas", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir("uploads/firma.png", Buffer.from([137, 80, 78, 71, 0, 1]));
  git(repo, ["add", "."]);
  git(repo, ["commit", "-m", "firma sintética"]);
  mkdirSync(join(repo, "docs"));
  git(repo, ["mv", "uploads/firma.png", "docs/copia.png"]);
  git(repo, ["commit", "-m", "renombre sintético"]);
  git(repo, ["branch", "otra-referencia"]);
  git(repo, ["rm", "docs/copia.png"]);
  git(repo, ["commit", "-m", "borrado sintético"]);
  assert.equal(revisarArbol(repo).length, 0);
  const informe = auditarHistorial(repo);
  assert.equal(informe.commitsRevisados, 4);
  assert.equal(informe.blobs.length, 1);
  assert(informe.rutas.includes("docs/copia.png"));
  assert(informe.rutas.includes("uploads/firma.png"));
  assert.equal(informe.estado, "PURGA_PENDIENTE");
  assert.equal(informe.referencias.length, 2);
});
test("HT-12: un historial limpio no inventa una purga ni una revisión de otros documentos", (t) => {
  const { repo } = repositorio(t);
  const informe = auditarHistorial(repo);
  assert.equal(informe.blobs.length, 0);
  assert.equal(informe.commitsRevisados, 1);
  assert.equal(
    informe.clasificacionOtrosDocumentos,
    "PENDIENTE_RESPONSABLE_DATOS",
  );
});
test("HT-12: resguardo idéntico fuera de Git sin borrar ni sobrescribir originales", (t) => {
  const { repo, escribir } = repositorio(t);
  const datos = Buffer.from([137, 80, 78, 71, 0, 1]);
  escribir("uploads/firma.png", datos);
  git(repo, ["add", "."]);
  git(repo, ["commit", "-m", "firma sintética"]);
  const destino = join(repo, "..", "resguardo");
  const informe = resguardarUploads(repo, destino);
  assert.equal(informe.archivos.length, 1);
  assert.equal(informe.estado, "COPIA_LOCAL_VERIFICADA_PENDIENTE_CUSTODIA");
  assert(readFileSync(join(repo, "uploads/firma.png")).equals(datos));
  assert(readFileSync(join(destino, "uploads/firma.png")).equals(datos));
  assert.throws(() => resguardarUploads(repo, destino), /Resguardo incompleto/);
  assert.throws(
    () => resguardarUploads(repo, join(repo, "copia")),
    /fuera del repositorio/,
  );
});
test("HT-12: no respalda cambios locales que aún no coinciden con lo versionado", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir("uploads/firma.png", "sintético");
  git(repo, ["add", "."]);
  git(repo, ["commit", "-m", "firma sintética"]);
  escribir("uploads/firma.png", "modificado localmente");
  assert.throws(
    () => resguardarUploads(repo, join(repo, "..", "resguardo")),
    /Resguardo incompleto/,
  );
});
test("HT-12: las reglas reales ignoran firmas y PDFs, y permiten el marcador vacío", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir(
    ".gitignore",
    readFileSync(new URL("../../.gitignore", import.meta.url)),
  );
  escribir(
    "backend/.gitignore",
    readFileSync(new URL("../../backend/.gitignore", import.meta.url)),
  );
  escribir("backend/uploads/.gitkeep", "");
  escribir(
    "backend/uploads/firmas_monitoristas/privada.jpeg",
    "datos sintéticos",
  );
  escribir("backend/uploads/sustentos/privado.pdf", "datos sintéticos");
  git(repo, ["add", "backend/uploads/.gitkeep"]);
  assert.equal(revisarArbol(repo, true).length, 0);
  const ignorados = git(repo, [
    "check-ignore",
    "--no-index",
    "backend/uploads/firmas_monitoristas/privada.jpeg",
    "backend/uploads/sustentos/privado.pdf",
  ]);
  assert(ignorados.includes("privada.jpeg"));
  assert(ignorados.includes("privado.pdf"));
});

test(
  "HT-12: un pre-commit real rechaza el commit y deja pasar la retirada",
  { skip: process.env.HT12_OMITIR_HOOK_INTEGRACION === "1" },
  (t) => {
    const { repo, escribir } = repositorio(t);
    escribir(
      "control.mjs",
      readFileSync(new URL("./ht12.mjs", import.meta.url)),
    );
    const hooks = git(repo, ["config", "--get", "core.hooksPath"]).trim();
    writeFileSync(
      join(hooks, "pre-commit"),
      "#!/bin/sh\nnode control.mjs --staged\n",
      { mode: 0o755 },
    );
    escribir("uploads/firma.png", Buffer.from([137, 80, 78, 71, 0, 1]));
    git(repo, ["add", "."]);
    const bloqueado = spawnSync(
      "git",
      ["-C", repo, "commit", "-m", "debe bloquearse"],
      { encoding: "utf8", windowsHide: true },
    );
    assert.notEqual(bloqueado.status, 0);
    assert.match(bloqueado.stdout + bloqueado.stderr, /BLOQUEADO/);
    git(repo, ["rm", "--cached", "uploads/firma.png"]);
    git(repo, ["commit", "-m", "control sin datos privados"]);
    assert.equal(git(repo, ["rev-list", "--count", "HEAD"]).trim(), "2");
  },
);

test("HT-12: rechaza declarar completo el historial de un clon superficial", (t) => {
  const { repo } = repositorio(t);
  // Metadato real de un clon superficial; evita depender de un transporte Git.
  writeFileSync(
    join(repo, ".git", "shallow"),
    git(repo, ["rev-parse", "HEAD"]).trim() + "\n",
  );
  assert.throws(() => auditarHistorial(repo), /Clon superficial/);
});

test("HT-12: la base anterior detecta un blob renombrado aunque uploads ya no exista en el historial", (t) => {
  const { repo, escribir } = repositorio(t);
  escribir("docs/copia.dat", "contenido sensible sintético");
  git(repo, ["add", "."]);
  git(repo, ["commit", "-m", "copia sintética"]);
  const id = git(repo, ["rev-parse", "HEAD:docs/copia.dat"]).trim();
  const informe = auditarHistorial(repo, [id]);
  assert.deepEqual(informe.blobs, [id]);
  assert.equal(informe.estado, "PURGA_PENDIENTE");
  assert(informe.rutas.includes("docs/copia.dat"));
});
