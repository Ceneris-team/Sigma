#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve, sep, relative, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

export function git(repo, args, input) {
  const r = spawnSync("git", ["--no-replace-objects", "-C", repo, ...args], {
    input,
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (r.error || r.status !== 0)
    throw new Error(
      `No se pudo ejecutar git ${args[0]}; no se certifica la revisión.`,
    );
  return r.stdout;
}
export function esReservado(ruta) {
  return (
    /(^|\/)main-data-[^/]*\.sql$/i.test(ruta) ||
    /(^|\/)uploads(\/|$)/i.test(ruta) || /^\.artifacts\/ht12(\/|$)/i.test(ruta)
  );
}
// Prioridad de revisión, nunca una autorización para publicar o borrar.
export function clasificarRuta(ruta) {
  if (esReservado(ruta)) return "RESTRINGIDO";
  if (!/\.(?:pdf|png|jpe?g|tiff?|gif|webp|docx?|xlsx?|pptx?|od[ts]|sql|csv|tsv|dump|bak|sqlite3?|db|zip|7z|rar|tar|gz|jsonl?|xml|txt)$/i.test(ruta))
    return null;
  if (/firma|sustento|padron|personal|trabajador|monitorista|paciente|certificado|dni|nomina|headcount|backup|respaldo/i.test(ruta))
    return "POSIBLES_DATOS_PERSONALES";
  if (/\.(?:zip|7z|rar|tar|gz)$/i.test(ruta)) return "CONTENEDOR_REVISAR";
  if (/\.(?:sql|csv|tsv|dump|bak|sqlite3?|db|jsonl?|xml|txt)$/i.test(ruta))
    return "DATOS_REVISAR";
  return "DOCUMENTO_REVISAR";
}
export function cambiosRaw(texto) {
  const partes = texto.split("\0"),
    registros = [],
    commits = new Set();
  let commit = "";
  for (let i = 0; i < partes.length; i++) {
    const cabecera = partes[i].trim();
    const marca = /^commit:([a-f0-9]{40,64})$/.exec(cabecera);
    if (marca) {
      commit = marca[1];
      commits.add(commit);
      continue;
    }
    const cambio =
      /^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40,64}) ([a-f0-9]{40,64}) ([A-Z][0-9]*)$/.exec(
        cabecera,
      );
    if (!cambio) continue;
    const ruta = partes[++i];
    if (ruta === undefined) throw new Error("Salida Git incompleta.");
    registros.push({
      commit,
      ruta,
      modo: cambio[2],
      anterior: cambio[3],
      blob: cambio[4],
      estado: cambio[5],
    });
  }
  return { registros, commits };
}
function esMarcadorVacio(repo, archivo) {
  return (
    /(^|\/)uploads\/(?:.*\/)?\.gitkeep$/i.test(archivo.ruta) &&
    archivo.modo === "100644" &&
    !/^0+$/.test(archivo.blob) &&
    git(repo, ["cat-file", "-s", archivo.blob]).trim() === "0"
  );
}
export function revisarArbol(repo, staged = false) {
  let archivos;
  if (staged) {
    archivos = cambiosRaw(
      git(repo, [
        "diff",
        "--cached",
        "--raw",
        "--no-abbrev",
        "--no-renames",
        "--diff-filter=ACMRT",
        "-z",
      ]),
    ).registros;
  } else {
    archivos = git(repo, ["ls-tree", "-r", "--full-tree", "-z", "HEAD"])
      .split("\0")
      .filter(Boolean)
      .map((linea) => {
        const m = /^([0-7]{6}) \w+ ([a-f0-9]{40,64})\t([\s\S]+)$/.exec(linea);
        if (!m) throw new Error("No se pudo interpretar el árbol versionado.");
        return { modo: m[1], blob: m[2], ruta: m[3] };
      });
  }
  return archivos.filter(
    (a) => esReservado(a.ruta) && !esMarcadorVacio(repo, a),
  );
}
export function auditarHistorial(repo, conocidos = []) {
  if (
    !Array.isArray(conocidos) ||
    conocidos.some(
      (id) => typeof id !== "string" || !/^[a-f0-9]{40,64}$/.test(id),
    )
  )
    throw new Error("IDs de blobs de la base inválidos.");
  if (git(repo, ["rev-parse", "--is-shallow-repository"]).trim() !== "false")
    throw new Error(
      "Clon superficial: trae el historial completo antes de verificar.",
    );
  const total = Number(git(repo, ["rev-list", "--count", "--all"]).trim());
  const { registros, commits } = cambiosRaw(
    git(repo, [
      "log",
      "--all",
      "--raw",
      "-z",
      "--format=commit:%H%x00",
      "--no-abbrev",
      "--no-renames",
      "--root",
      "-m",
    ]),
  );
  if (commits.size !== total)
    throw new Error(
      "No se revisaron todos los commits alcanzables: no se certifica el historial.",
    );
  const sensibles = registros.filter((a) => esReservado(a.ruta));
  const blobs = new Set(conocidos);
  for (const a of sensibles) {
    for (const id of [a.anterior, a.blob]) {
      if (
        !/^0+$/.test(id) &&
        git(repo, ["cat-file", "-t", id]).trim() === "blob" &&
        git(repo, ["cat-file", "-s", id]).trim() !== "0"
      )
        blobs.add(id);
    }
  }
  // Reconoce copias/renombres de los mismos bytes fuera de uploads.
  const vinculados = registros.filter(
    (a) => esReservado(a.ruta) || blobs.has(a.blob) || blobs.has(a.anterior),
  );
  const rutas = [...new Set(vinculados.map((a) => a.ruta))].sort();
  const candidatosFueraUploads = [
    ...new Set(
      registros
        .filter(
          (a) =>
            !/(^|\/)uploads(\/|$)|^\.artifacts\/ht12\//i.test(a.ruta) &&
            clasificarRuta(a.ruta),
        )
        .map((a) => a.ruta),
    ),
  ].sort();
  const refs = git(repo, ["for-each-ref", "--format=%(refname) %(objectname)"])
    .trim()
    .split("\n")
    .filter(Boolean);
  const alcanzables = new Set(
    git(repo, ["rev-list", "--objects", "--all", "--no-object-names"])
      .trim()
      .split("\n"),
  );
  const presentes = [...blobs].filter((id) => alcanzables.has(id)).sort();
  const restringidas = new Set(rutas);
  const clasificacion = candidatosFueraUploads.map((ruta) => ({
    ruta,
    grupo: restringidas.has(ruta) ? "RESTRINGIDO" : clasificarRuta(ruta),
  }));
  const resumen = {};
  for (const { grupo } of clasificacion) resumen[grupo] = (resumen[grupo] ?? 0) + 1;
  return {
    ticket: "SS-28",
    fecha: new Date().toISOString(),
    gitDir: git(repo, ["rev-parse", "--absolute-git-dir"]).trim(),
    alcance:
      "Todos los commits alcanzables desde las referencias LOCALES disponibles; no certifica forks, cachés o referencias remotas no descargadas.",
    commitsRevisados: commits.size,
    referencias: refs,
    rutas,
    blobs: presentes,
    blobsBase: conocidos.length,
    candidatosFueraUploads,
    clasificacion,
    resumen,
    commitsConArchivos: [...new Set(vinculados.map((a) => a.commit))].filter(
      Boolean,
    ).length,
    estado: presentes.length
      ? "PURGA_PENDIENTE"
      : "SIN_BLOBS_UPLOADS_DETECTADOS",
    clasificacionOtrosDocumentos: "PENDIENTE_RESPONSABLE_DATOS",
  };
}

/** Copia local verificada; no borra originales ni certifica la custodia del destino. */
export function resguardarUploads(repo, destino) {
  const raiz = realpathSync(git(repo, ["rev-parse", "--show-toplevel"]).trim());
  const dentro = (base, ruta) => {
    const rel = relative(base, ruta);
    return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
  };
  const fuera = (ruta) => !dentro(raiz, ruta);
  const carpeta = resolve(destino);
  if (!fuera(carpeta))
    throw new Error("El resguardo debe estar fuera del repositorio.");
  try {
    mkdirSync(carpeta, { recursive: true, mode: 0o700 });
    const real = realpathSync(carpeta);
    if (!fuera(real)) throw new Error();
    const head = git(repo, ["rev-parse", "HEAD"]).trim();
    const archivos = [];
    for (const archivo of revisarArbol(repo)) {
      const fuente = realpathSync(resolve(raiz, archivo.ruta));
      if (!dentro(raiz, fuente)) throw new Error();
      const bytes = readFileSync(fuente);
      const versionado = spawnSync(
        "git",
        ["-C", repo, "cat-file", "blob", archivo.blob],
        { windowsHide: true, maxBuffer: 128 * 1024 * 1024 },
      );
      if (
        versionado.error ||
        versionado.status !== 0 ||
        !versionado.stdout.equals(bytes)
      )
        throw new Error();
      const objetivo = resolve(real, archivo.ruta);
      if (!dentro(real, objetivo)) throw new Error();
      mkdirSync(dirname(objetivo), { recursive: true, mode: 0o700 });
      writeFileSync(objetivo, bytes, { flag: "wx", mode: 0o600 });
      if (!readFileSync(objetivo).equals(bytes)) throw new Error();
      archivos.push({
        ruta: archivo.ruta,
        blob: archivo.blob,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
    }
    if (git(repo, ["rev-parse", "HEAD"]).trim() !== head) throw new Error();
    const informe = {
      ticket: "SS-28",
      fecha: new Date().toISOString(),
      commit: head,
      estado: "COPIA_LOCAL_VERIFICADA_PENDIENTE_CUSTODIA",
      archivos,
    };
    writeFileSync(
      resolve(real, "manifest.json"),
      JSON.stringify(informe, null, 2) + "\n",
      { flag: "wx", mode: 0o600 },
    );
    return informe;
  } catch {
    throw new Error(
      "Resguardo incompleto: usa un destino nuevo fuera del repositorio y comprueba permisos y que los archivos locales coincidan con HEAD. No se borraron originales.",
    );
  }
}

export function main(args) {
  const modo = args[0];
  const opciones = {};
  for (let i = 1; i < args.length; i += 2) {
    if (
      !["--repo", "--salida", "--destino", "--base"].includes(args[i]) ||
      !args[i + 1]
    )
      throw new Error("Argumentos inválidos.");
    opciones[args[i]] = args[i + 1];
  }
  const repo = resolve(opciones["--repo"] || process.cwd());
  if (modo === "--resguardar") {
    if (!opciones["--destino"])
      throw new Error("Indica --destino fuera del repositorio.");
    const informe = resguardarUploads(repo, opciones["--destino"]);
    console.log(
      JSON.stringify({
        ticket: informe.ticket,
        archivos: informe.archivos.length,
        estado: informe.estado,
      }),
    );
    return 0;
  }
  if (["--staged", "--arbol"].includes(modo)) {
    const bloqueados = revisarArbol(repo, modo === "--staged");
    console.log(
      bloqueados.length
        ? `HT-12: BLOQUEADO: ${bloqueados.length} archivos operativos/privados. Retíralos del índice; conserva sus bytes en almacenamiento autorizado.`
        : "HT-12: PASA: sin contenido privado en el alcance revisado.",
    );
    return bloqueados.length ? 1 : 0;
  }
  if (!["--inventario", "--verificar-historial"].includes(modo))
    throw new Error(
      "Uso: ht12.mjs --staged | --arbol | --inventario | --verificar-historial --base antes.json [--repo ruta] [--salida archivo.json]; o --resguardar --destino carpeta",
    );
  let base = [];
  if (opciones["--base"]) {
    try {
      base = JSON.parse(
        readFileSync(resolve(opciones["--base"]), "utf8"),
      ).blobs;
    } catch {
      throw new Error("No se pudo leer el inventario base.");
    }
    if (!Array.isArray(base)) throw new Error("Inventario base inválido.");
  } else if (modo === "--verificar-historial") {
    throw new Error(
      "Para verificar la purga indica --base con el inventario ANTERIOR a la reescritura.",
    );
  }
  const informe = auditarHistorial(repo, base);
  if (opciones["--salida"]) {
    const destino = resolve(opciones["--salida"]);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, JSON.stringify(informe, null, 2) + "\n", {
      mode: 0o600,
    });
    writeFileSync(
      destino + ".blobs.txt",
      informe.blobs.join("\n") + (informe.blobs.length ? "\n" : ""),
      { mode: 0o600 },
    );
  }
  console.log(
    JSON.stringify(
      {
        ticket: informe.ticket,
        commitsRevisados: informe.commitsRevisados,
        referencias: informe.referencias.length,
        rutas: informe.rutas.length,
        blobs: informe.blobs.length,
        candidatosFueraUploads: informe.candidatosFueraUploads.length,
        resumen: informe.resumen,
        commitsConArchivos: informe.commitsConArchivos,
        estado: informe.estado,
        alcance: informe.alcance,
      },
      null,
      2,
    ),
  );
  return modo === "--verificar-historial" && informe.blobs.length ? 1 : 0;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(
      e instanceof Error ? e.message : "No se pudo verificar HT-12.",
    );
    process.exitCode = 2;
  }
}
