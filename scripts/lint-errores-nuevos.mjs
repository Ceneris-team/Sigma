#!/usr/bin/env node
/**
 * HT-18 (DEF-HT18-01): lint de los archivos que cambia un PR, bloqueando solo
 * los errores NUEVOS.
 *
 * Se ejecuta desde la carpeta del paquete (backend/ o frontend/), igual que el
 * resto del job, con el ESLint y la configuración de ese paquete:
 *
 *   BASE_SHA=<base> HEAD_SHA=<head> node ../scripts/lint-errores-nuevos.mjs '\.(ts|tsx)$'
 *
 * Para cada archivo modificado (relativo al paquete, de ahí `--relative`; el
 * filtro anterior buscaba `backend/**` dentro de backend/ y no encontraba nada):
 *   1. lintea la versión del PR;
 *   2. lintea la versión de la base (sacada con `git show`), si existía;
 *   3. cuenta los errores de cada regla en las dos versiones, sin mirar línea
 *      ni texto (mover o tocar código cercano no cuenta como error nuevo).
 * Falla solo si un archivo tiene más errores de alguna regla que en la base.
 * Los archivos heredados con deuda no bloquean, pero no se puede sumar.
 * Las advertencias (severity 1) no cuentan.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { cambiosLint } from './ci/cambios-lint.mjs';

const patron = new RegExp(process.argv[2] ?? '\\.(js|jsx|ts|tsx|mjs|cjs)$');
const base = process.env.BASE_SHA;
const head = process.env.HEAD_SHA;
if (!base || !head) {
  console.error('Faltan BASE_SHA y HEAD_SHA.');
  process.exit(2);
}

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

// Ruta del paquete dentro del repo (p. ej. "backend/"), para `git show base:ruta`.
const prefijo = git('rev-parse', '--show-prefix').trim();

const archivos = cambiosLint(git('diff', '--relative', '--find-renames', '--name-status', '-z', '--diff-filter=d', base, head))
  .filter(({ archivo }) => patron.test(archivo));

if (archivos.length === 0) {
  console.log('Lint: el PR no modifica archivos de este paquete.');
  process.exit(0);
}

// El ESLint del paquete (sus node_modules y su eslint.config).
const { ESLint } = createRequire(path.join(process.cwd(), 'package.json'))('eslint');
const eslint = new ESLint({ cwd: process.cwd() });

const clave = (m) => m.ruleId ?? 'parse';
const soloErrores = (resultados) => resultados.flatMap((r) => r.messages).filter((m) => m.severity === 2);
const contar = (mensajes) => {
  const mapa = new Map();
  for (const m of mensajes) mapa.set(clave(m), (mapa.get(clave(m)) ?? 0) + 1);
  return mapa;
};

/** Números de línea (en la versión del PR) que el PR agregó o modificó. */
function lineasCambiadas(archivo, anterior) {
  const lineas = new Set();
  const diff = git('diff', '--relative', '-U0', base, head, '--', archivo, anterior);
  for (const [, inicio, largo] of diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const desde = Number(inicio);
    const n = largo === undefined ? 1 : Number(largo);
    for (let i = 0; i < n; i++) lineas.add(desde + i);
  }
  return lineas;
}

let revisados = 0;
let nuevosTotal = 0;
const filas = [];

// ESLint tipado mantiene documentos virtuales en su servicio TypeScript.
// Leer texto de la base en la ruta del PR puede cambiar los tipos de otros
// archivos movidos. Evaluar primero TODO el PR evita esa contaminación.
const resultadosPr = new Map();
for (const { archivo } of archivos) {
  if (await eslint.isPathIgnored(archivo)) continue;
  resultadosPr.set(archivo, soloErrores(await eslint.lintText(
    git('show', `${head}:${prefijo}${archivo}`),
    { filePath: path.resolve(archivo) },
  )));
}

for (const { archivo, anterior } of archivos) {
  if (!resultadosPr.has(archivo)) continue;
  revisados++;

  // Las dos versiones se leen de git, no del disco: así se comparan con los
  // mismos finales de línea (en Windows el disco tiene CRLF y git LF, y
  // prettier/prettier las vería distintas).
  const lintear = async (sha, ruta = archivo) =>
    soloErrores(
      await eslint.lintText(git('show', `${sha}:${prefijo}${ruta}`), { filePath: path.resolve(archivo) }),
    );

  const erroresPr = resultadosPr.get(archivo);
  let erroresBase = [];
  try {
    // El nombre nuevo no existía en la base, pero sí su archivo de origen.
    // La comparación sigue detectando cualquier error añadido durante el movimiento.
    erroresBase = await lintear(base, anterior);
  } catch {
    /* archivo nuevo en el PR: en la base no tenía errores */
  }

  // Se compara cuántos errores hay de cada REGLA. El texto del mensaje no
  // sirve: prettier/prettier copia el código en el mensaje y otras reglas
  // nombran la variable, así que tocar una línea cercana cambiaría el texto de
  // un error que ya existía. Para señalar cuáles son los nuevos, se marcan
  // primero los mensajes de esa regla que no estaban en la base.
  const porReglaBase = contar(erroresBase);
  const porReglaPr = contar(erroresPr);
  const textosBase = new Set(erroresBase.map((m) => `${m.ruleId} :: ${m.message}`));
  const cambiadas = lineasCambiadas(archivo, anterior);
  // Orden para señalar: primero en líneas que tocó el PR, después con un texto
  // que no estaba en la base, al final el resto.
  const prioridad = (m) =>
    (cambiadas.has(m.line) ? 0 : 2) + (textosBase.has(`${m.ruleId} :: ${m.message}`) ? 1 : 0);
  const nuevos = [];
  for (const [regla, cantidad] of porReglaPr) {
    const exceso = cantidad - (porReglaBase.get(regla) ?? 0);
    if (exceso <= 0) continue;
    const deLaRegla = erroresPr.filter((m) => clave(m) === regla);
    nuevos.push(...[...deLaRegla].sort((a, b) => prioridad(a) - prioridad(b)).slice(0, exceso));
  }

  nuevosTotal += nuevos.length;
  filas.push(`  ${archivo}: ${erroresBase.length} → ${erroresPr.length} errores${nuevos.length ? `  (${nuevos.length} NUEVOS)` : ''}`);
  for (const m of nuevos) {
    console.log(`::error file=${prefijo}${archivo},line=${m.line},col=${m.column}::${m.message} (${m.ruleId ?? 'parse'})`);
  }
}

console.log(`Lint de archivos modificados: ${revisados} revisados (base → PR):`);
console.log(filas.join('\n'));
if (nuevosTotal > 0) {
  console.log(`\n✖ ${nuevosTotal} error(es) nuevo(s). Los errores que ya existían en la base no bloquean.`);
  process.exit(1);
}
console.log('\n✔ Sin errores nuevos.');
