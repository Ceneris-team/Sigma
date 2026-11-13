# Estado de HT-30

SIG-43 · Corte del 10 de noviembre de 2026 · Rama Ccasani.

## Resultado

Los tres criterios se verificaron localmente y en GitHub Actions. La implementación inicial corresponde a `9c2615c3`; el CI exitoso probó `3e0ba5b5a06060a23010ecc20d0ac8d164eb26df`.

[Ejecución exitosa: Contenedores HT-30, 42871631538](https://github.com/Ceneris-team/Sigma/actions/runs/42871631538).

| Criterio | Estado | Evidencia remota conservada |
|---|---|---|
| CA1 Imágenes backend y frontend construidas en CI | Cumplido | Dos construcciones aprobadas; [resumen con commit, URL e IDs SHA256](evidencias/ci/resumen-ht30.json). |
| CA2 Compose arranca aplicación, PostgreSQL, Redis y semilla | Cumplido | [Doce comprobaciones aprobadas](evidencias/ci/arranque-local.json), incluidos login, proxy, Redis y repetición de semilla sin duplicados. |
| CA3 Imágenes escaneadas sin secretos detectados | Cumplido | Trivy 0.76.0: cero hallazgos en filesystem y configuración de [backend](evidencias/ci/secrets-sigma-backend-local.json) y [frontend](evidencias/ci/secrets-sigma-frontend-local.json). |

La semilla ficticia contiene tres organizaciones, tres programas, cuatro usuarios, 51 agentes y tres proyectos. Las contraseñas se generan al arrancar y no forman parte de las imágenes ni de estas evidencias. Cero hallazgos expresa el resultado de las reglas del escáner, no una garantía de ausencia absoluta de secretos.

## Evidencias y revisión adicional

Los JSON depurados del artefacto remoto se conservan en `evidencias/ci`; las pruebas locales permanecen en los demás reportes de `evidencias`. El resumen remoto identifica los archivos probados mediante SHA256. Las evidencias corresponden al commit indicado, no se atribuyen a cambios posteriores.

También pasaron localmente el lint de los dos archivos TypeScript nuevos del backend, la validación YAML, Compose y las cinco pruebas existentes del frontend. El lint del archivo Next modificado no produjo errores; conserva un aviso anterior sobre exportación anónima.

El escaneo del historial detectó un falso positivo en una interpolación de la URL de PostgreSQL: la expresión lee la contraseña del volumen al arrancar. El ajuste posterior `f9467b08` exceptúa únicamente la huella exacta de esa coincidencia histórica y limita los artefactos a reportes depurados explícitos. No modifica las imágenes ni el comportamiento de la aplicación. La revisión está documentada en [el inventario de seguridad](../seguridad/inventario-secretos.md).

## Publicación

El bloqueo inicial HTTP 403 quedó resuelto al obtener permisos. Ccasani se publicó en `Ceneris-team/Sigma`, destino actual de la dirección histórica del repositorio. [ci-pendiente.json](evidencias/ci-pendiente.json) conserva el incidente como antecedente resuelto.

Las cuatro subtareas tienen evidencia: T01 Dockerfiles/Compose/bootstrap; T02 construcción remota; T03 arranque y escaneo; T04 esta matriz y los reportes. No se modificaron estados ni comentarios de Jira, ni se fusionaron main/develop.

El entorno local está disponible en `http://localhost:3000`; la [guía](README.md) indica cómo consultar la contraseña demo y conservar los volúmenes al detenerlo.
