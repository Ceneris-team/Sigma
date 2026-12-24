// SS-28 · CP-440 a CP-446: hook, .gitignore y auditor REALES sobre repos sintéticos.
// No usa datos reales ni toca el Git del proyecto.
//   node --test backend/qa/sigma/scripts_ss28/qa_ss28_hook.test.mjs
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
const correr = async (cmd, args, cwd) => {
  try {
    const r = await exec(cmd, args, { cwd, windowsHide: true, maxBuffer: 1 << 26 });
    return { codigo: 0, texto: r.stdout + r.stderr };
  } catch (e) {
    return { codigo: e.code ?? 1, texto: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
};
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]);

async function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), "qa-ss28-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const git = (...a) => correr("git", a, dir);
  const bien = async (...a) => {
    const r = await git(...a);
    assert.equal(r.codigo, 0, `git ${a.join(" ")}: ${r.texto}`);
    return r.texto;
  };
  const poner = (ruta, datos = PNG) => {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true });
    writeFileSync(join(dir, ruta), datos);
  };
  await bien("init", "-q", "-b", "develop");
  for (const [k, v] of [["user.name", "QA"], ["user.email", "qa@example.invalid"], ["commit.gpgsign", "false"], ["core.autocrlf", "false"], ["core.ignorecase", "false"]])
    await bien("config", k, v);
  // Copias exactas de lo que hay en develop.
  for (const f of [".husky/pre-commit", ".gitignore", "backend/.gitignore", "scripts/seguridad/ht12.mjs"]) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(RAIZ, f), join(dir, f));
  }
  // El hook termina en `npx lint-staged`: se usa el instalado en el proyecto.
  const bin = join(RAIZ, "node_modules/lint-staged/bin/lint-staged.js").replaceAll("\\", "/");
  poner("node_modules/.bin/lint-staged", `#!/bin/sh\nexec node "${bin}" "$@"\n`);
  poner("node_modules/.bin/lint-staged.cmd", `@node "${bin}" %*\r\n`);
  poner("package.json", JSON.stringify({ name: "qa", private: true, "lint-staged": { "*.nada": "echo" } }));
  await bien("add", "-A");
  await bien("commit", "-q", "-m", "base");
  await bien("config", "core.hooksPath", ".husky");
  const cuenta = async () => Number((await bien("rev-list", "--count", "HEAD")).trim());
  const ht12 = (...a) => correr(process.execPath, ["scripts/seguridad/ht12.mjs", ...a], dir);
  return { dir, git, bien, poner, cuenta, ht12 };
}
const bloqueado = async (r) => {
  const antes = await r.cuenta();
  const c = await r.git("commit", "-m", "prueba");
  assert.notEqual(c.codigo, 0, "el commit pasó y debía bloquearse");
  assert.match(c.texto, /HT-12: BLOQUEADO/);
  assert.equal(await r.cuenta(), antes);
};

describe("SS-28 · HT-12", { concurrency: 6 }, () => {
  for (const ruta of ["backend/uploads/firmas_monitoristas/x.jpeg", "backend/uploads/sustentos/x.pdf", "frontend/public/uploads/x.png", "uploads/a/b/c.xlsx"])
    it(`CP-440 .gitignore ignora ${ruta}`, async (t) => {
      const r = await repo(t);
      r.poner(ruta);
      await r.bien("add", "-A");
      assert.equal((await r.bien("diff", "--cached", "--name-only")).trim(), "");
      assert.equal((await r.git("check-ignore", "-q", ruta)).codigo, 0);
    });
  it("CP-440 .gitkeep vacío se versiona sin forzar y pasa el hook", async (t) => {
    const r = await repo(t);
    r.poner("backend/uploads/.gitkeep", "");
    await r.bien("add", "backend/uploads/.gitkeep");
    await r.bien("commit", "-m", "marcador");
  });
  for (const [ruta, datos] of [["backend/uploads/firmas_monitoristas/x.png", PNG], ["backend/uploads/sustentos/x.pdf", Buffer.from("%PDF-1.4\n%%EOF")], ["backend/uploads/x.txt", "base64"]])
    it(`CP-441 el hook real rechaza git add -f ${ruta}`, async (t) => {
      const r = await repo(t);
      r.poner(ruta, datos);
      await r.bien("add", "-f", ruta);
      await bloqueado(r);
    });
  for (const ruta of ["backend/UPLOADS/x.png", "backend/uploads/Muñoz Ibáñez.jpeg", "backend/uploads/con espacios/ñ (1).pdf", "a/b/c/uploads/d/e/f.bin", ".artifacts/ht12/inventario.json"])
    it(`CP-442 borde: bloquea ${ruta}`, async (t) => {
      const r = await repo(t);
      r.poner(ruta);
      await r.bien("add", "-f", ruta);
      await bloqueado(r);
    });
  it("CP-442 borde: .gitkeep con contenido", async (t) => {
    const r = await repo(t);
    r.poner("uploads/.gitkeep", "firma");
    await r.bien("add", "-f", "uploads/.gitkeep");
    await bloqueado(r);
  });
  it("CP-442 borde: renombrar un archivo hacia uploads", async (t) => {
    const r = await repo(t);
    r.poner("docs/x.png");
    await r.bien("add", "-A");
    await r.bien("commit", "-m", "doc");
    mkdirSync(join(r.dir, "uploads"));
    await r.bien("mv", "docs/x.png", "uploads/x.png");
    await bloqueado(r);
  });
  it("CP-442 borde: commit -a con un archivo privado ya versionado", async (t) => {
    const r = await repo(t);
    r.poner("uploads/x.png");
    await r.bien("add", "-f", "uploads/x.png");
    await r.bien("commit", "--no-verify", "-m", "previo");
    r.poner("uploads/x.png", "cambiado");
    const c = await r.git("commit", "-a", "-m", "cambio");
    assert.notEqual(c.codigo, 0);
    assert.match(c.texto, /BLOQUEADO/);
  });
  it("CP-443 un commit normal pasa el hook completo", async (t) => {
    const r = await repo(t);
    r.poner("backend/src/upload/upload.service.ts", "export const a = 1;\n");
    await r.bien("add", "-A");
    const antes = await r.cuenta();
    await r.bien("commit", "-m", "normal");
    assert.equal(await r.cuenta(), antes + 1);
  });
  it("CP-443 retirar un archivo privado del índice pasa", async (t) => {
    const r = await repo(t);
    r.poner("uploads/x.png");
    await r.bien("add", "-f", "uploads/x.png");
    await r.bien("commit", "--no-verify", "-m", "previo");
    await r.bien("rm", "--cached", "uploads/x.png");
    await r.bien("commit", "-m", "retiro");
    assert.equal((await r.ht12("--arbol")).codigo, 0);
  });
  it("CP-444 el paso del CI detecta lo subido con --no-verify", async (t) => {
    const r = await repo(t);
    assert.equal((await r.ht12("--arbol")).codigo, 0);
    r.poner("uploads/x.png");
    await r.bien("add", "-f", "uploads/x.png");
    await r.bien("commit", "--no-verify", "-m", "salta el hook");
    const ci = await r.ht12("--arbol");
    assert.equal(ci.codigo, 1);
    assert.match(ci.texto, /BLOQUEADO: 1/);
  });
  it("CP-444 el paso del CI detecta lo que entra por merge, donde pre-commit no corre", async (t) => {
    const r = await repo(t);
    await r.bien("checkout", "-q", "-b", "otra");
    r.poner("uploads/x.png");
    await r.bien("add", "-f", "uploads/x.png");
    await r.bien("commit", "--no-verify", "-m", "otra");
    await r.bien("checkout", "-q", "develop");
    await r.bien("merge", "--no-ff", "-m", "merge", "otra");
    assert.equal((await r.ht12("--arbol")).codigo, 1);
  });
  it("CP-446 el auditor pasa de PURGA_PENDIENTE a limpio solo tras reescribir el historial", async (t) => {
    const r = await repo(t);
    r.poner("uploads/x.png");
    await r.bien("add", "-f", "uploads/x.png");
    await r.bien("commit", "--no-verify", "-m", "previo");
    await r.bien("tag", "v1");
    await r.bien("rm", "-q", "--cached", "uploads/x.png");
    await r.bien("commit", "-m", "retiro");
    const antes = join(r.dir, ".artifacts/ht12/antes.json");
    assert.match((await r.ht12("--inventario", "--salida", antes)).texto, /PURGA_PENDIENTE/);
    assert.equal((await r.ht12("--verificar-historial", "--base", antes)).codigo, 1);
    await r.bien("-c", "core.hooksPath=/dev/null", "reset", "-q", "--hard", "HEAD~2");
    // Sigue en el tag: no debe darlo por limpio.
    assert.equal((await r.ht12("--verificar-historial", "--base", antes)).codigo, 1);
    await r.bien("tag", "-d", "v1");
    assert.equal((await r.ht12("--verificar-historial", "--base", antes)).codigo, 0);
  });
  it("CP-446 rechaza verificar sin inventario base y un clon superficial", async (t) => {
    const r = await repo(t);
    assert.equal((await r.ht12("--verificar-historial")).codigo, 2);
    r.poner(".git/shallow", (await r.bien("rev-parse", "HEAD")).trim() + "\n");
    const s = await r.ht12("--inventario");
    assert.equal(s.codigo, 2);
    assert.match(s.texto, /Clon superficial/);
  });
  it("CP-435 el resguardo copia fuera del repo sin borrar originales", async (t) => {
    const r = await repo(t);
    const destino = mkdtempSync(join(tmpdir(), "qa-ss28-dest-"));
    t.after(() => rmSync(destino, { recursive: true, force: true }));
    r.poner("uploads/x.png");
    await r.bien("add", "-f", "uploads/x.png");
    await r.bien("commit", "--no-verify", "-m", "previo");
    const s = await r.ht12("--resguardar", "--destino", join(destino, "copia"));
    assert.equal(s.codigo, 0, s.texto);
    assert.match(s.texto, /PENDIENTE_CUSTODIA/);
  });
});
