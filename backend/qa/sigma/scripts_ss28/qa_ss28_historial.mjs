// SS-28 · CP-433, CP-436 a CP-439: revisión independiente del auditor (solo lectura).
// Uso: node qa_ss28_historial.mjs   (desde la raíz del repo, tras git fetch)
import { spawnSync } from "node:child_process";
const git = (a, input) => {
  const r = spawnSync("git", a, { input, encoding: "utf8", maxBuffer: 1 << 29 });
  if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr}`);
  return r.stdout;
};
const lineas = (t) => t.split("\n").filter(Boolean);
const anon = (r) => r.replace(/firmas_monitoristas\/.*(\.\w+)$/, "firmas_monitoristas/<nombre>$1");
const privado = (r) => /(^|\/)uploads\//i.test(r) && !/\.gitkeep$/.test(r);

const objetos = (refs) => {
  const m = new Map();
  for (const l of lineas(git(["-c", "core.quotepath=off", "rev-list", "--objects", ...refs]))) {
    const i = l.indexOf(" ");
    if (i > 0 && privado(l.slice(i + 1)) && /\.\w+$/.test(l)) m.set(l.slice(0, i), l.slice(i + 1));
  }
  return m;
};
const ver = (t, m) => { console.log(`${t}: ${m.size} archivos únicos`); for (const [h, r] of m) console.log(`   ${h.slice(0, 8)} ${anon(r)}`); };
ver("CP-438 historial de origin/develop", objetos(["refs/remotes/origin/develop"]));
ver("CP-438 historial de origin/main", objetos(["refs/remotes/origin/main"]));
const todos = objetos(["--remotes=origin"]);
ver("CP-433 historial de todas las ramas remotas", todos);

const ramas = lineas(git(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"])).filter((r) => r.includes("/") && !r.endsWith("/HEAD"));
const con = ramas.filter((r) => lineas(git(["ls-tree", "-r", "--name-only", r])).some(privado));
const n = (r) => lineas(git(["ls-tree", "-r", "--name-only", r])).filter(privado).length;
console.log(`CP-436 origin/develop versiona ${n("origin/develop")} archivos en uploads/`);
console.log(`CP-437 origin/main versiona ${n("origin/main")}; ramas remotas con esos archivos: ${con.length} de ${ramas.length}`);

const pulls = lineas(git(["ls-remote", "origin", "refs/pull/*"])).map((l) => l.split("\t"));
const existe = lineas(git(["cat-file", "--batch-check=%(objectname) %(objecttype)"], pulls.map((p) => p[0]).join("\n") + "\n"));
const locales = pulls.filter((_, i) => existe[i].endsWith(" commit"));
const intro = [...new Set(lineas(git(["log", "--remotes=origin", "--diff-filter=A", "--format=%H", "--", ":(icase,glob)**/uploads/**"])))];
const afectados = locales.filter(([h]) => intro.some((c) => spawnSync("git", ["merge-base", "--is-ancestor", c, h]).status === 0));
console.log(`CP-439 referencias de PR en el remoto: ${pulls.length}; comprobables sin descargar: ${locales.length}; alcanzan los archivos: ${afectados.length}`);
process.exitCode = todos.size ? 1 : 0;
