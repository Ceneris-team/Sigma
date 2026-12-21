#!/usr/bin/env node
// Smoke del CI: arranca backend y frontend ya compilados e inicia sesión
// pasando por el frontend, como lo haría una persona. No usa Docker.
//
// Requisitos: `npm run build` en backend y frontend, y una base DESECHABLE ya
// migrada con `npm run db:migrate`. Crea un usuario de prueba en esa base, así
// que se niega a correr si el nombre de la base no contiene «smoke».
//
//   DATABASE_URL=postgresql://…/sigma_smoke node scripts/ci/smoke.mjs
//
// Puertos: SMOKE_API_PORT (3001) y SMOKE_WEB_PORT (3000). El frontend guarda la
// dirección del backend al compilar: si cambias el del API, compílalo con
// BACKEND_INTERNAL_URL=http://127.0.0.1:<puerto>.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const requerir = createRequire(resolve(raiz, "backend/package.json"));
const postgres = requerir("postgres");
const { hash } = requerir("bcrypt");

const API = Number(process.env.SMOKE_API_PORT || 3001);
const WEB = Number(process.env.SMOKE_WEB_PORT || 3000);
const ESPERA_MS = 90_000;
const url = process.env.DATABASE_URL ?? "";
const base = url ? new URL(url).pathname.slice(1) : "";
if (!/smoke/i.test(base)) {
  console.error("DATABASE_URL debe apuntar a una base desechable cuyo nombre contenga «smoke».");
  process.exit(1);
}

const pasos = [];
const ok = (texto) => {
  pasos.push(texto);
  console.log(`OK  ${texto}`);
};
const procesos = [];

function levantar(nombre, carpeta, args, entorno) {
  const p = spawn(process.execPath, args, {
    cwd: resolve(raiz, carpeta),
    env: { ...process.env, NODE_ENV: "production", ...entorno },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const proceso = { nombre, p, salida: "", terminado: false };
  const guardar = (t) => (proceso.salida = (proceso.salida + t).slice(-6000));
  p.stdout.on("data", guardar);
  p.stderr.on("data", guardar);
  p.on("error", (e) => {
    guardar(e.message);
    proceso.terminado = true;
  });
  p.on("exit", () => (proceso.terminado = true));
  procesos.push(proceso);
  return proceso;
}

const pedir = (puerto, ruta, opciones = {}) =>
  fetch(`http://127.0.0.1:${puerto}${ruta}`, {
    ...opciones,
    signal: AbortSignal.timeout(15_000),
  });

/** Espera un 200. Falla enseguida si el proceso se cae, sin agotar el plazo. */
async function esperar(proceso, puerto, ruta) {
  const limite = Date.now() + ESPERA_MS;
  while (Date.now() < limite) {
    if (proceso.terminado) throw new Error(`${proceso.nombre} se cerró al arrancar.`);
    const r = await pedir(puerto, ruta).catch(() => null);
    if (r?.status === 200 && !proceso.terminado) return r;
    await new Promise((s) => setTimeout(s, 500));
  }
  throw new Error(`${proceso.nombre} no respondió 200 en ${ruta} tras ${ESPERA_MS / 1000} s.`);
}

async function crearUsuario(email, password) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const filas = await sql`
      INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash)
      SELECT id, 'Smoke', 'CI', ${email}, ${await hash(password, 10)}
      FROM roles WHERE nombre = 'administrador'
      RETURNING id`;
    assert.equal(filas.length, 1, "La base migrada no tiene el rol «administrador».");
  } finally {
    await sql.end();
  }
}

const entrar = (email, password) =>
  pedir(WEB, "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

try {
  const email = `smoke-${randomBytes(4).toString("hex")}@ci.sigma.test`;
  const password = randomBytes(18).toString("base64url");
  await crearUsuario(email, password);
  ok("Base migrada con roles y usuario de prueba");

  const api = levantar("Backend", "backend", ["dist/src/main.js"], {
    PORT: String(API),
    JWT_SECRET: randomBytes(32).toString("hex"),
  });
  const salud = await (await esperar(api, API, "/health")).json();
  assert.equal(salud.baseDatos, true, "El backend no llega a la base de datos.");
  ok("El backend arranca y llega a la base");

  const web = levantar("Frontend", "frontend", [
    "node_modules/next/dist/bin/next", "start", "-p", String(WEB), "-H", "127.0.0.1",
  ], {});
  const html = await (await esperar(web, WEB, "/login")).text();
  const script = html.match(/src="([^"]*\/_next\/static\/[^"]+\.js[^"]*)"/)?.[1];
  assert.ok(script, "La página de login no carga su JavaScript.");
  assert.equal((await pedir(WEB, script.replaceAll("&amp;", "&"))).status, 200);
  ok("El frontend arranca y sirve la página de login");

  assert.equal((await pedir(WEB, "/api/auth/me")).status, 401);
  assert.equal((await entrar(email, `${password}x`)).status, 401);
  ok("Sin sesión o con clave incorrecta no deja entrar");

  const login = await entrar(email, password);
  assert.equal(login.status, 200, `El login respondió ${login.status}.`);
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  assert.ok(cookie, "El login no devolvió la cookie de sesión.");
  const yo = await pedir(WEB, "/api/auth/me", { headers: { Cookie: cookie } });
  assert.equal(yo.status, 200, `/auth/me respondió ${yo.status} con sesión.`);
  assert.ok(JSON.stringify(await yo.json()).includes(email));
  ok("Inicia sesión y la sesión es válida");
} catch (error) {
  process.exitCode = 1;
  console.error(`\nFALLA  ${error instanceof Error ? error.message : error}`);
  for (const { nombre, salida } of procesos)
    console.error(`\n--- Últimas líneas de ${nombre} ---\n${salida.trim() || "(sin salida)"}`);
} finally {
  for (const { p, terminado } of procesos) if (!terminado) p.kill();
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Arranque y login: ${process.exitCode ? "FALLA" : "PASA"}\n\n${pasos.map((p) => `- ${p}`).join("\n")}\n`,
    );
}
