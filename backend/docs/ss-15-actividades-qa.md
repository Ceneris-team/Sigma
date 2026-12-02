# SS-15 — actividades vinculadas de ronda 1

| Actividad | Corrección | Pendiente externo |
|---|---|---|
| SS-290 / DEF-38 | AppShell usa el nombre del espacio; constante demo retirada | Retest CP-318 en SS-252 |
| SS-291 / OBS-192 | PG_BIN, ruta original por defecto y error sin stack trace; uso documentado en ss-15-minsur-gases.md | Repetición en el equipo de QA con su instalación |
| SS-292 / OBS-190 | Ambos workflows en push y PR a develop, sin omisiones por rutas; flujo propuesto en docs/desarrollo/flujo-pr-develop.md | Acordar flujo, revisión y resultados reales de CI; protección opcional del responsable |

Comprobaciones locales del 01/12/2026: verificador SQL con ruta por defecto
satisfactorio; ruta PG_BIN inexistente termina con exit 1, menciona PG_BIN y no
imprime stack trace. No se atribuye aprobación de CI a estas comprobaciones.

La captura del PR #168 muestra fallos de CI backend y escaneo de secretos. No
incluye el paso ni el error de esos jobs, por lo que no permite diagnosticarlos.
No se deshabilitan checks ni se añaden excepciones al escáner para ocultarlos.
Se reprodujeron 54 errores nuevos de formato en el lint diferencial del commit
cdc752ee respecto de d5a41f8e, en las tres suites modificadas por SS-12. Se
normaliza el formato de esas suites sin cambiar sus aserciones. La causa de los
fallos de secretos sigue pendiente: hace falta el log redactado del paso de
gitleaks, no basta el nombre del check. No se afirma CI verde sin su repetición.

Los YAML de ambos workflows se analizaron con parser y se verificaron los eventos
push/PR, inclusión de develop y ausencia de filtros por rutas. El verificador SQL
también pasó proporcionando explícitamente PG_BIN. La instalación usada es la
disponible en este equipo; no se afirma haber instalado otra distribución.

Actualización tras recibir los logs y ejecutar fetch: se revisaron ambos commits
del escáner; corresponden a marcadores JWT «solo pruebas» del harness HT-22
citado en un reporte y del harness SS-42. Se agregaron exclusivamente sus dos
fingerprints a `.gitleaksignore`, con justificación en el inventario de seguridad.
Las líneas y los fingerprints se contrastaron contra los objetos Git. No se
ejecutó gitleaks localmente (binario no disponible); falta repetir el check en
GitHub sobre el nuevo commit. No se afirma que el resto de CI esté en verde.
