# SS-32 · HT-15 — Pipeline CI y protección de main

> **Actualización 21/12/2026:** el CI pasó a un solo job, `CI aprobado`, sin Jest, lint ni
> SAST, que QA corre en local. Lo que sigue sobre cuatro jobs y medición de duración es
> histórico; manda [`docs/ci.md`](../ci.md). La protección de `main` sigue vigente y exige
> solo ese check.

## Entregable y estado

Se amplía el workflow existente sin suprimir los controles de lint, tipos, pruebas, build, migraciones, SCA y SAST. El check **CI aprobado** exige que los cuatro jobs previos hayan terminado correctamente y que la duración medida sea menor de 600 segundos. Se ejecuta también cuando los anteriores fallan, para que una omisión o cancelación no parezca una aprobación.

El workflow corre en PR de cualquier destino y en ejecución manual (desde el 07/12/2026 ya no en push; ver `docs/ci.md`). Conserva concurrencia por PR/rama y caché de npm. En PR el lint compara contra su base; en ejecución manual, contra HEAD^. El lint sigue la política gradual documentada de no introducir errores nuevos, no una afirmación de que toda la deuda histórica esté resuelta.

La preparación de PostgreSQL y la migración desde cero permanecen en CI. Las dependencias frontend se instalan además en el job backend porque hay pruebas que importan Next. No se reemplazan esas pruebas por aprobaciones simuladas para reducir tiempo.

## Activar protección de main

`.github/protection/main.json` es una **plantilla revisable**, no evidencia de configuración aplicada. El verificador `scripts/ci/verificar-main.mjs` solo lee GitHub; no modifica reglas. No hay permisos administrativos ni conexión autenticada a GitHub disponibles en la sesión de desarrollo.

El administrador debe revisar la configuración actual antes de cambiarla. La plantilla no contiene restricciones específicas de equipos/apps del repositorio y no debe sobrescribir controles existentes más estrictos.

En Settings → Branches / Rulesets, seleccionar únicamente main y comprobar:

- PR obligatorio y al menos una revisión aprobada, invalidada al cambiar el código.
- Aprobación del último push por otra persona.
- Check requerido `CI aprobado`; conservar los demás checks obligatorios existentes, incluidos los de seguridad y aislamiento que ya se hayan establecido.
- Rama actualizada con main antes de fusionar.
- Aplicación a administradores, sin habilitar force push o borrado de main.
- Regla efectivamente aplicada según la visibilidad/plan actual. Una regla deshabilitada o que el plan no aplica no satisface el criterio.

No se solicita ni registra un token en el repositorio. Para verificar una protección clásica, con acceso de lectura de administración ya configurado en el entorno del operador:

```powershell
$env:GITHUB_REPOSITORY = 'Ceneris-team/Sigma'
node scripts/ci/verificar-main.mjs
```

El script lee `GITHUB_TOKEN` del entorno, nunca lo imprime. Devuelve 0 si la protección clásica leída cumple los controles, 1 si faltan reglas y 2 si no puede verificarse. Un 403/404 no demuestra ausencia de protección: puede ser falta de acceso o una configuración por rulesets. Si se usan solo rulesets, QA debe adjuntar evidencia de sus reglas **efectivas**, alcance main, bypass y una operación rechazada. No reemplazar reglas efectivas por una protección clásica solo para que el script pase.

El JSON corresponde al cuerpo de configuración de protección clásica. Si el administrador lo usa mediante la API, antes debe preservar las restricciones más fuertes existentes y revisar el resultado completo. No se incluye un comando automático que reemplace la configuración del servidor.

## Duración y evidencia

La meta proviene de `docs/ci.md`: menos de 10 minutos. Los cuatro jobs se ejecutan en paralelo, pero los timeouts individuales no equivalen a un timeout global. El job final lee los metadatos del **intento actual** por la API de Actions, comprueba nombres/resultados y mide el tiempo desde el primer job hasta su decisión. No mezcla jobs de reintentos anteriores.

La medición incluye las colas entre jobs. No incluye el tiempo en cola antes de que empiece el primer runner. El resumen JSON/Markdown de `CI aprobado` indica `HASTA_DECISION_CI`; la finalización de ese mismo job puede añadir tiempo. QA debe comprobar también los timestamps finales de Actions, y registrar el total observado y el criterio de cola usado. No declarar aprobada la duración basándose solo en un timeout o una prueba con tiempos sintéticos.

Si la ejecución real supera el límite, conservar el fallo y optimizar a partir de sus tiempos por paso. No aumentar el umbral, omitir pruebas, marcar errores como tolerados ni aprobar manualmente para aparentar cumplimiento. El acceso a la API requiere el permiso `actions: read` del GITHUB_TOKEN efímero del workflow; si no se puede obtener la medición, la aprobación final falla.

## Comprobaciones de desarrollo

```powershell
node --test scripts/ci/pipeline.test.mjs
```

Las pruebas usan metadatos sintéticos y verifican éxito, fallo, cancelación, omisión, controles faltantes/duplicados, frontera de 600 segundos, colas intermedias, marcas inválidas y protección de rama incompleta. No contactan GitHub ni prueban que main esté protegida. YAML y sintaxis de scripts se verifican localmente.

Resultado local del 01/12/2026: 15 pruebas aprobadas, sin omisiones; estructura YAML, presencia de las etapas requeridas y sintaxis de scripts correctas. No se ejecutó el workflow completo en GitHub desde esta sesión ni se comprobó/aplicó la protección administrativa. No se adjunta una duración de ejecución real o un veredicto funcional de QA.

Para completar la HU, adjuntar un PR real con jobs backend/frontend en verde (lint, tipos, pruebas y build), el check final, tiempos finales, configuración aplicada a main, rechazo de fusión con CI fallido o sin revisión y fusión permitida al cumplir ambos. El PR también necesita la revisión mínima acordada. No se da por cumplido el DoD únicamente por versionar esta configuración.

Actualización 03/12/2026: HT-12 mantiene su control independiente de uploads y el árbol de HEAD ya lo pasa; el auditor histórico sigue detectando cinco blobs pendientes de purga. No desactivar el control ni contabilizar un workflow rojo como aprobación global del repositorio. Los resultados actualizados de CI y sus pendientes están en [la evidencia de HT-15](../evidencias/2026-12-03/HT15_SS32_EVIDENCIA_Y_COMENTARIO.md).
