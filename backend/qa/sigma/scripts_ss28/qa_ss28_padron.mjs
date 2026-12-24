// SS-28 · CP-437, CP-438 y CP-479: padrón en el historial y datos del padrón en otros archivos.
// Solo lectura. Imprime conteos, nunca datos personales.
// Uso: node qa_ss28_padron.mjs   (desde la raíz del repo, tras git fetch)
import { spawn } from "node:child_process";

const git = (args, { ok = [0], input } = {}) =>
  new Promise((res, rej) => {
    const p = spawn("git", args, { windowsHide: true });
    const out = [], err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", rej);
    p.on("close", (c) => (ok.includes(c) ? res(Buffer.concat(out).toString("utf8")) : rej(new Error(`git ${args[0]}: ${Buffer.concat(err)}`))));
    p.stdin.end(input ?? "");
  });
const lineas = (t) => t.split("\n").filter(Boolean);
const D = process.env.QA_REF ?? "origin/develop";
const P = "backend/scripts/main-data-tarma.sql";
const DNI = /['"](\d{8})['"]/g, HASH = /\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}/g;
const sacar = (t, re, i) => new Set([...t.matchAll(re)].map((m) => m[i]));

const [objetos, refs, padron, auditor, candidatos] = await Promise.all([
  git(["rev-list", "--objects", "--remotes=origin"]),
  git(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"]),
  git(["show", `origin/main:${P}`]),
  git(["show", `${D}:scripts/seguridad/ht12.mjs`]),
  git(["grep", "-IlE", "['\"][0-9]{8}['\"]|\\$2[aby]\\$[0-9]{2}\\$", D, "--", ":!*package-lock.json"], { ok: [0, 1] }),
]);
const versiones = new Set(lineas(objetos).filter((l) => /(^|\/)main-data-[^/]*\.sql$/i.test(l.slice(41))).map((l) => l.slice(0, 40)));
const ramas = lineas(refs).filter((r) => r.includes("/") && !r.endsWith("/HEAD"));
// Una sola llamada para todas las ramas.
const existe = lineas(await git(["cat-file", "--batch-check=%(objecttype)"], { input: ramas.map((r) => `${r}:${P}`).join("\n") + "\n" }));
const con = ramas.filter((_, i) => existe[i] === "blob");
console.log(`CP-438 versiones del padrón en el historial remoto: ${versiones.size}`);
console.log(`CP-437 ramas remotas que versionan el padrón: ${con.length} de ${ramas.length} (${D}: ${con.includes(D) ? "sí" : "no"} · origin/main: ${con.includes("origin/main") ? "sí" : "no"})`);

const { clasificarRuta } = await import("data:text/javascript," + encodeURIComponent(auditor));
// Solo documentos de identidad: 1.er valor de cada INSERT INTO personal y los p.dni de las cuentas (no cod_sap).
const filas = sacar(padron, /INSERT INTO personal \([^)]*\) VALUES \('(\d{8})'/gi, 1);
const cuentas = sacar(padron, /p\.dni = '(\d{8})'/gi, 1);
const dnis = new Set([...filas, ...cuentas]);
console.log(`CP-479 personas del padrón: ${filas.size} en la tabla de personal y ${cuentas.size} cuentas de monitorista`);
console.log(`Archivos de ${D} que los repiten o que llevan hashes de contraseña:`);
const archivos = lineas(candidatos).map((l) => l.slice(D.length + 1));
const textos = await Promise.all(archivos.map((f) => git(["show", `${D}:${f}`])));
let repiten = 0, ciegos = 0;
archivos.forEach((f, i) => {
  const doc = sacar(textos[i], DNI, 1), hashes = sacar(textos[i], HASH, 0).size;
  const rep = [...doc].filter((x) => dnis.has(x)).length, grupo = clasificarRuta(f);
  if (rep) { repiten++; if (!grupo) ciegos++; }
  if (rep || hashes) console.log(`   ${f} · documentos ${rep} · hashes ${hashes} · auditor: ${grupo ?? "no lo revisa"}`);
});
console.log(`CP-479 archivos con documentos del padrón: ${repiten} · sin revisar por el auditor: ${ciegos}`);
process.exitCode = versiones.size || repiten ? 1 : 0;
