#!/usr/bin/env node
import { evaluarProteccion, leerGithub, repoGithub } from "./controles.mjs";
try {
  const repo = repoGithub(process.env.GITHUB_REPOSITORY);
  const proteccion = await leerGithub(
    `/repos/${repo}/branches/main/protection`,
  );
  const informe = evaluarProteccion(proteccion);
  console.log(
    JSON.stringify(
      {
        ticket: "SS-32",
        repositorio: repo,
        rama: "main",
        fecha: new Date().toISOString(),
        ...informe,
      },
      null,
      2,
    ),
  );
  process.exitCode = informe.estado === "PASA" ? 0 : 1;
} catch {
  console.error(
    "Protección de main NO VERIFICADA. Revisa GITHUB_REPOSITORY, GITHUB_TOKEN de lectura de administración, el plan de GitHub y la configuración efectiva. Si se usan solo rulesets, adjunta su evidencia de aplicación. No se registraron tokens.",
  );
  process.exitCode = 2;
}
