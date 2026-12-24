// SS-28 · CP-480: el padrón SQL queda bloqueado por .gitignore, hook y paso del CI.
// Usa los archivos REALES sobre repos sintéticos; no toca el Git del proyecto.
//   node --test backend/qa/sigma/scripts_ss28/qa_ss28_padron.test.mjs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = process.env.QA_RAIZ ?? resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const exec = promisify(execFile);

async function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), "qa-ss28-p-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const correr = async (cmd, args) => {
    try {
      const r = await exec(cmd, args, { cwd: dir, windowsHide: true });
      return { codigo: 0, texto: r.stdout + r.stderr };
    } catch (e) {
      return { codigo: e.code ?? 1, texto: `${e.stdout ?? ""}${e.stderr ?? ""}` };
    }
  };
  const git = (...a) => correr("git", a);
  const bien = async (...a) => {
    const r = await git(...a);
    assert.equal(r.codigo, 0, `git ${a.join(" ")}: ${r.texto}`);
    return r.texto;
  };
  const poner = (ruta, datos = "-- fixture sintético\n") => {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true });
    writeFileSync(join(dir, ruta), datos);
  };
  await bien("init", "-q", "-b", "develop");
  for (const [k, v] of [["user.name", "QA"], ["user.email", "qa@example.invalid"], ["commit.gpgsign", "false"], ["core.autocrlf", "false"], ["core.ignorecase", "false"]])
    await bien("config", k, v);
  for (const f of [".husky/pre-commit", ".gitignore", "backend/.gitignore", "scripts/seguridad/ht12.mjs"]) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(RAIZ, f), join(dir, f));
  }
  const bin = join(RAIZ, "node_modules/lint-staged/bin/lint-staged.js").replaceAll("\\", "/");
  poner("node_modules/.bin/lint-staged", `#!/bin/sh\nexec node "${bin}" "$@"\n`);
  poner("node_modules/.bin/lint-staged.cmd", `@node "${bin}" %*\r\n`);
  poner("package.json", JSON.stringify({ name: "qa", private: true, "lint-staged": { "*.nada": "echo" } }));
  await bien("add", "-A");
  await bien("commit", "-q", "-m", "base");
  await bien("config", "core.hooksPath", ".husky");
  return { git, bien, poner, arbol: () => correr(process.execPath, ["scripts/seguridad/ht12.mjs", "--arbol"]) };
}

describe("SS-28 · CP-480", { concurrency: 4 }, () => {
  it("CP-480 .gitignore ignora main-data-*.sql", async (t) => {
    const r = await repo(t);
    assert.equal((await r.git("check-ignore", "-q", "backend/scripts/main-data-tarma.sql")).codigo, 0);
  });
  for (const ruta of ["backend/scripts/main-data-tarma.sql", "main-data-otra.SQL", "docs/a/Main-Data-x.sql"])
    it(`CP-480 el hook rechaza git add -f ${ruta}`, async (t) => {
      const r = await repo(t);
      r.poner(ruta);
      await r.bien("add", "-f", ruta);
      const c = await r.git("commit", "-m", "prueba");
      assert.notEqual(c.codigo, 0);
      assert.match(c.texto, /HT-12: BLOQUEADO/);
    });
  it("CP-480 el paso del CI lo detecta si se salta el hook, y pasa tras retirarlo", async (t) => {
    const r = await repo(t);
    r.poner("main-data-x.sql");
    await r.bien("add", "-f", "main-data-x.sql");
    await r.bien("commit", "--no-verify", "-m", "salta el hook");
    assert.equal((await r.arbol()).codigo, 1);
    await r.bien("rm", "-q", "--cached", "main-data-x.sql");
    await r.bien("commit", "-m", "retiro");
    assert.equal((await r.arbol()).codigo, 0);
  });
  it("CP-480 una migración .sql normal pasa el hook", async (t) => {
    const r = await repo(t);
    r.poner("backend/drizzle/0001_tabla.sql", "select 1;\n");
    await r.bien("add", "-A");
    await r.bien("commit", "-m", "migración");
  });
});
