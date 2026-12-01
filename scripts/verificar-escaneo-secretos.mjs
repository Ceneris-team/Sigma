#!/usr/bin/env node
// Control positivo y negativo de la configuración real, sin credenciales operativas.
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const temporal = mkdtempSync(join(tmpdir(), "sigma-escaneo-"));
const muestras = join(temporal, "muestras");
mkdirSync(muestras);
const archivo = join(muestras, "control.txt");
const informe = join(temporal, "informe.json");
const marcador = randomBytes(24).toString("hex");
const ejecutar = () =>
  spawnSync(
    "gitleaks",
    [
      "dir",
      "--config",
      join(raiz, ".gitleaks.toml"),
      "--redact",
      "--no-banner",
      "--report-format",
      "json",
      "--report-path",
      informe,
      "--exit-code",
      "1",
      muestras,
    ],
    { cwd: raiz, encoding: "utf8", windowsHide: true, timeout: 30000 },
  );
try {
  writeFileSync(
    archivo,
    `DATABASE_URL=postgresql://control:${marcador}@example.invalid/base\n`,
  );
  const positivo = ejecutar();
  if (positivo.error || positivo.status !== 1)
    throw new Error(
      "El escáner no detectó la credencial sintética o no pudo ejecutarse.",
    );
  const redactado = readFileSync(informe, "utf8");
  if (
    redactado.includes(marcador) ||
    !JSON.parse(redactado).some((f) => f.RuleID === "postgres-url-con-clave")
  )
    throw new Error("Falta la detección esperada o la redacción del informe.");
  writeFileSync(archivo, "Configuración sin credenciales.\n");
  if (ejecutar().status !== 0)
    throw new Error("El control sin credenciales no pasó.");
  console.log(
    "PASA HT-10: credencial sintética detectada y redactada; control limpio aceptado.",
  );
} catch {
  console.error(
    "FALLA HT-10: revisa la instalación de gitleaks y .gitleaks.toml. El escaneo debe detectar el control sintético, redactar sus valores y aceptar el control limpio.",
  );
  process.exitCode = 1;
} finally {
  const destino = resolve(temporal);
  if (
    destino.startsWith(resolve(tmpdir()) + sep) &&
    destino.split(sep).at(-1).startsWith("sigma-escaneo-")
  )
    rmSync(destino, { recursive: true, force: true });
}
