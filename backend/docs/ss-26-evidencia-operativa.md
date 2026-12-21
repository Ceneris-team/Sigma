# SS-26 / HT-10 — Seguimiento de ronda 1 (SS-257)

Actualización: 03/12/2026. Responsable indicado por Josmer: **supervisor**. Josmer indicó que EMOs está retirado y aclaró después que no existe comprobante de revocación disponible. Falta identificar a la persona y obtener evidencia operativa por ambiente. Ser supervisor de SIGMA no implica administrar AWS o los proveedores.

## Inventario actualizado y límites de la comprobación

| Familia | Evidencia en código | Pendiente operativo |
|---|---|---|
| JWT | Cargador del gestor y autenticación existentes | Recarga, acceso nuevo y rechazo de una sesión anterior aún no vencida |
| PostgreSQL | `DATABASE_URL` vigente | Nueva credencial, revocación anterior y continuidad del API |
| SMTP | Código de correo configurable | Confirmar si está activo; rotación y recepción de correo, o retiro y revocación histórica |
| EMOs | `0108_quitar_emos.sql` retira el módulo; no hay módulo `emos-sync` activo | Confirmación del retiro en cada ambiente y revocación histórica, o identificación del proveedor actual |

`CenerisDbService` y `PersonalModule` siguen utilizando `CENERIS_DB_URL` para trabajadores y áreas. **No retirar ni revocar esta cuenta como si fuera exclusiva de EMOs.** El retiro del código no demuestra revocación en el proveedor. No ejecutar la migración destructiva 0108 para acreditar este ticket.

Las afirmaciones históricas del inventario sobre Render, correo y staging son antecedentes fechados, no comprobaciones actuales. No se consultó ni modificó AWS ni proveedores reales desde esta sesión.

## Comprobación de accesos reales

`scripts/verificar-accesos-rotacion.mjs` hace pruebas de autenticación de solo lectura. No rota ni revoca, no carga `.env` automáticamente y no imprime credenciales, tokens, URLs, hashes o mensajes originales del proveedor. El responsable debe cargar los valores por un canal seguro, sin pegarlos en chat, Jira o comandos que queden en historial.

Desde backend, en la ventana autorizada y con las variables del entorno ya cargadas:

```powershell
node scripts/verificar-accesos-rotacion.mjs staging postgres
node scripts/verificar-accesos-rotacion.mjs staging jwt
node scripts/verificar-accesos-rotacion.mjs staging smtp
node scripts/verificar-accesos-rotacion.mjs staging ceneris
# Solo si se confirma que el acceso histórico retirado de EMOs era PostgreSQL:
node scripts/verificar-accesos-rotacion.mjs staging emos-retirado
```

Para producción, sustituir `staging` por `production`. Considerar los bloqueos por intentos fallidos del proveedor y coordinar las pruebas con su administrador. No usar producción como sustituto de staging.

Prefijos de variables: `SS26_STAGING_` y `SS26_PRODUCTION_`. No se utilizan como respaldo las de otro ambiente.

| Familia | Sufijos de variables | Criterio |
|---|---|---|
| postgres | `POSTGRES_ACTUAL`, `POSTGRES_ANTERIOR` | URLs del mismo host/puerto/base; `SELECT 1` nuevo aceptado y anterior rechazado con SQLSTATE 28P01 |
| ceneris | `CENERIS_ACTUAL`, `CENERIS_ANTERIOR` | Igual que PostgreSQL, sin modificar Personal |
| jwt | `JWT_ENDPOINT`, `JWT_ACTUAL`, `JWT_ANTERIOR` | Endpoint autenticado de lectura como `/auth/me`, HTTPS salvo localhost. Nuevo 200 y anterior 401; ambos JWT deben seguir sin vencer |
| smtp | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER_ACTUAL`, `SMTP_PASS_ACTUAL`, `SMTP_USER_ANTERIOR`, `SMTP_PASS_ANTERIOR` | TLS y verificación de login, sin enviar correo. Nuevo aceptado y anterior EAUTH 535; 534 es inconcluso |
| emos-retirado | `EMOS_ANTERIOR` | Solo comprueba rechazo explícito del acceso PostgreSQL histórico; no inventa un proveedor nuevo |

Los JWT deben ser sesiones reales de una cuenta de prueba controlada, con evidencia de que la anterior funcionaba antes del cambio. Una contraseña antigua inventada o un token arbitrariamente inválido no acredita rotación. El endpoint y las cuentas deben corresponder al ambiente elegido.

Timeout, DNS, falta de permisos, base inexistente, rechazo HBA o HTTP 403 son **inconclusos** para revocación. Si el proveedor histórico desapareció, adjuntar su constancia de baja/eliminación y revisión de QA; no registrar el fallo de red como aprobado.

Códigos: 0, acceso/rechazo probado; 1, incompleto; 2, argumentos/configuración inválidos. Incluso con 0, `continuidadFuncional` queda pendiente: SMTP necesita evidencia de recepción, PostgreSQL una operación funcional del API y JWT el tratamiento de refresh/sesiones según el procedimiento. El modo retirado tampoco certifica por sí solo todo el retiro.

El [verificador de versiones en AWS](ss-26-rotacion-secretos.md) sigue siendo necesario para demostrar el cambio en el gestor; cambiar valores en AWS y verificar autenticación son comprobaciones diferentes.

## Validación de esta entrega

Comprobaciones locales del 02/12/2026:

- `node --test scripts/verificar-rotacion-secretos.test.mjs scripts/verificar-accesos-rotacion.test.mjs scripts/simular-evidencia-ss26.test.mjs`: 30/30 aprobadas, sin omisiones, con adaptadores y datos sintéticos (repetidas el 03/12/2026).
- `npx.cmd jest --runInBand --runTestsByPath src/config/cargar-secretos.spec.ts`: 9/9 aprobadas, con simulación del gestor.
- Sintaxis del nuevo script, lectura del YAML del workflow y `git diff --check`: correctos. Los adaptadores PostgreSQL y SMTP están disponibles en las dependencias locales.

El workflow `secretos.yml` incluye las tres suites del verificador y su simulación. No se ejecutó el escaneo Gitleaks ni el CI remoto en esta sesión. Estas comprobaciones locales no son evidencia de acceso real, rotación, revocación o continuidad en staging/producción.

El archivo [ss-26-reporte-prueba.json](ss-26-reporte-prueba.json) es una **SIMULACIÓN**, generada con `node scripts/simular-evidencia-ss26.mjs`. No tiene conexiones reales ni acredita CP-391, CP-395 a CP-398, CP-402 o el cierre de SS-26. Puede adjuntarse como evidencia del verificador, nunca como comprobante de revocación del proveedor.

## Evidencia por completar

El supervisor y el administrador autorizado deben registrar, por ambiente y familia: responsable nominal, proveedor o retiro confirmado, fecha UTC, versión del gestor sin valores, resultado nuevo/anterior, continuidad y enlace al reporte sanitizado. Para un servicio retirado, decisión y constancia de revocación histórica.

Si staging no existe, conservar OBS-217 pendiente. El cierre también requiere PR/revisión y CI general en verde (OBS-215 y OBS-218). Las pruebas sintéticas del verificador no acreditan CP-395 a CP-398 ni CP-402.

**Estado:** retiro técnico de EMOs identificado, confirmación operativa pendiente; despliegue y staging pendientes; rotación/revocación reales no ejecutadas ni acreditadas; escaneo conservado sin excepciones nuevas; aprobación de QA pendiente.
