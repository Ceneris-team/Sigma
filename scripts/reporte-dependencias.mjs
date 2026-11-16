#!/usr/bin/env node
/**
 * Reporte semanal de dependencias (HT-31).
 *
 * Junta en un Markdown:
 *   - dependencias desactualizadas de cada proyecto (`npm outdated --json`);
 *   - vulnerabilidades HIGH y CRITICAL de los lockfiles (`trivy fs --format json`).
 *
 * Uso:
 *   node scripts/reporte-dependencias.mjs <dir-entrada> > reporte.md
 *
 * <dir-entrada> contiene outdated-raiz.json, outdated-backend.json,
 * outdated-frontend.json y trivy.json. Un archivo ausente o vacío se reporta
 * como "sin datos" en vez de romper el reporte.
 */
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Uso: node scripts/reporte-dependencias.mjs <dir-entrada>');
  process.exit(2);
}

function leerJson(nombre) {
  try {
    const texto = fs.readFileSync(path.join(dir, nombre), 'utf8').trim();
    return texto ? JSON.parse(texto) : {};
  } catch {
    return null;
  }
}

/** major | minor | patch según la distancia entre current y latest. */
function tipoSalto(actual, ultima) {
  if (!actual || actual === 'MISSING') return 'sin instalar';
  const [a, b] = [actual, ultima].map((v) => String(v).split('.').map(Number));
  if (a[0] !== b[0]) return 'major';
  if (a[1] !== b[1]) return 'minor';
  return 'patch';
}

const PROYECTOS = [
  ['raíz', 'outdated-raiz.json', '.'],
  ['backend', 'outdated-backend.json', 'backend'],
  ['frontend', 'outdated-frontend.json', 'frontend'],
];

/**
 * Sin node_modules (como en el CI), `npm outdated` informa current = MISSING.
 * La versión real es la que fija el package-lock.json del proyecto.
 */
function versionesLock(carpeta) {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(carpeta, 'package-lock.json'), 'utf8'));
    return (paquete) => lock.packages?.[`node_modules/${paquete}`]?.version;
  } catch {
    return () => undefined;
  }
}

const fecha = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' });
const salida = [];
const resumen = [];

salida.push(`# Reporte semanal de dependencias · ${fecha}`, '');
salida.push(
  'Generado por el workflow **Reporte semanal de dependencias** (HT-31). ' +
    'Las actualizaciones las propone Dependabot cada lunes como PR contra `develop`.',
  '',
);

const detalle = [];
for (const [nombre, archivo, carpeta] of PROYECTOS) {
  const datos = leerJson(archivo);
  if (datos === null) {
    resumen.push(`| ${nombre} | sin datos | — | — | — |`);
    continue;
  }
  const enLock = versionesLock(carpeta);
  const filas = Object.entries(datos)
    .map(([paquete, info]) => {
      const actual =
        info.current && info.current !== 'MISSING' ? info.current : enLock(paquete) ?? 'MISSING';
      return {
        paquete,
        actual,
        buscada: info.wanted,
        ultima: info.latest,
        salto: tipoSalto(actual, info.latest),
      };
    })
    .filter((f) => f.actual !== f.ultima)
    .sort((x, y) => x.paquete.localeCompare(y.paquete));
  const cuenta = (t) => filas.filter((f) => f.salto === t).length;
  resumen.push(
    `| ${nombre} | ${filas.length} | ${cuenta('major')} | ${cuenta('minor')} | ${cuenta('patch')} |`,
  );
  if (filas.length) {
    detalle.push(`### ${nombre}`, '', '| Paquete | Actual | Compatible | Última | Salto |', '|---|---|---|---|---|');
    for (const f of filas) {
      detalle.push(`| \`${f.paquete}\` | ${f.actual} | ${f.buscada} | ${f.ultima} | ${f.salto} |`);
    }
    detalle.push('');
  }
}

salida.push('## Dependencias desactualizadas', '');
salida.push('| Proyecto | Total | Major | Minor | Patch |', '|---|---|---|---|---|', ...resumen, '');
salida.push(
  '> *Major* puede romper compatibilidad y se revisa a mano; *minor* y *patch* llegan agrupados en el PR semanal de Dependabot.',
  '',
);

// ── Vulnerabilidades (Trivy) ────────────────────────────────────────────────
const trivy = leerJson('trivy.json');
salida.push('## Vulnerabilidades HIGH y CRITICAL (dependencias de producción)', '');
if (trivy === null) {
  salida.push('Sin datos de Trivy.', '');
} else {
  const vulns = (trivy.Results ?? []).flatMap((r) =>
    (r.Vulnerabilities ?? []).map((v) => ({ ...v, Target: r.Target })),
  );
  const criticas = vulns.filter((v) => v.Severity === 'CRITICAL').length;
  const altas = vulns.filter((v) => v.Severity === 'HIGH').length;
  salida.push(`**CRITICAL: ${criticas} · HIGH: ${altas}**`, '');
  if (vulns.length) {
    salida.push('| Severidad | Paquete | Instalada | Corregida en | ID | Lockfile |', '|---|---|---|---|---|---|');
    vulns
      .sort((a, b) => (a.Severity === b.Severity ? a.PkgName.localeCompare(b.PkgName) : a.Severity === 'CRITICAL' ? -1 : 1))
      .forEach((v) =>
        salida.push(
          `| ${v.Severity} | \`${v.PkgName}\` | ${v.InstalledVersion} | ${v.FixedVersion || 'sin arreglo'} | ${v.VulnerabilityID} | ${v.Target} |`,
        ),
      );
    salida.push('');
  } else {
    salida.push('Sin vulnerabilidades HIGH ni CRITICAL.', '');
  }
}

salida.push('## Detalle de desactualizadas', '', ...detalle);

// HT-31 CA-3: el reporte alimenta la evidencia de seguridad (entregable LOC-13).
// Se escribe "entregable 113" y no "#113": en el issue, GitHub enlazaría la issue 113.
// En Actions se arma el enlace absoluto; en local queda la ruta del archivo.
const EVIDENCIA = 'docs/seguridad/evidencia-seguridad-pipeline.md';
const { GITHUB_SERVER_URL: servidor, GITHUB_REPOSITORY: repo } = process.env;
const enlace =
  servidor && repo ? `[\`${EVIDENCIA}\`](${servidor}/${repo}/blob/develop/${EVIDENCIA})` : `\`${EVIDENCIA}\``;
salida.push(
  '---',
  '',
  `> Este reporte alimenta la **evidencia de seguridad del pipeline** (entregable local LOC-13; entregable 113 del catálogo externo): ${enlace}.`,
);
process.stdout.write(salida.join('\n') + '\n');
