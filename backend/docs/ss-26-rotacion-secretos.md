# SS-26 · HT-10-T03 — Rotación de credenciales y escaneo

## Ronda 2 · SS-257 · Corrección de DEF-54

| Criterio | Evidencia y alcance |
| --- | --- |
| CA-01 · Inventario | [Inventario de seguridad](../../docs/seguridad/inventario-secretos.md) de JWT, PostgreSQL, SMTP y la integración retirada de EMOs. QA cerró SS-304. |
| CA-02 · Gestor | QA aceptó la evidencia histórica de producción. DevSecOps debe comprobar el cargador después del despliegue. El PO debe resolver la ausencia de staging. |
| CA-03 · Rotación | QA cerró SS-305 con la evidencia de HT-16. Esta revisión usó datos sintéticos. |
| CA-04 · Escaneo | Gitleaks 8.21.2 detectó cuatro URL de prueba antes del cambio. Con las tres huellas históricas revisadas, el rango de release (139 commits) y el historial de HEAD (969 commits) terminaron con cero hallazgos. El control detectó y redactó la muestra sintética y aceptó la limpia. |

Verificación en `fix/ht-10` sobre `c125b03e`. Se revisaron también las líneas añadidas y el archivo de pruebas actualizado. Pasaron las 30 pruebas de los verificadores y las 15 de Jest de carga y validación del entorno. Quedan pendientes PR revisado, CI y reprueba de QA.

Para reproducir desde la raíz en Windows, se usa `--no-textconv` porque el conversor local de Git para documentos requiere `docx2txt.exe`. Estas ejecuciones leen los parches de Git sin ese conversor.

```powershell
gitleaks git --config .gitleaks.toml --redact --exit-code 1 --log-opts="--no-textconv origin/main..origin/develop" .
gitleaks git --config .gitleaks.toml --redact --exit-code 1 --log-opts="--no-textconv HEAD" .
node scripts/verificar-escaneo-secretos.mjs
```

## Antecedentes de la ronda 1

[Seguimiento y verificación de acceso y rechazo](ss-26-evidencia-operativa.md).

### Estado al 01/12/2026

Desarrollo local del 01/12/2026. No se han leído ni modificado secretos reales de AWS, cambiado contraseñas de proveedores, reiniciado staging/producción ni ejecutado Actions desde esta sesión. La tarea **no está cerrada operativamente** hasta adjuntar la evidencia de rotación, revocación y continuidad en los entornos correspondientes. Los registros históricos de HT-16 se conservan como antecedentes; no certifican el estado actual.

## Inventario y alcance

El [inventario existente](../../docs/seguridad/inventario-secretos.md) contiene los antecedentes y responsables. Mapeo al ticket vigente:

| Credencial | Uso actual identificado en código | Operación requerida |
|---|---|---|
| `JWT_SECRET` | Firma/verificación de accesos | Publicar una clave aleatoria nueva en el gestor, recargar las instancias y comprobar rechazo de accesos firmados con la anterior |
| `DATABASE_URL` | PostgreSQL de SIGMA | Cambiar la contraseña o emitir un principal dedicado nuevo en PostgreSQL, actualizar el gestor, recargar y revocar la anterior |
| `CENERIS_DB_URL` | Lectura del proveedor Ceneris; integración histórica de EMOs retirada | Confirmar el proveedor vigente con el responsable; rotar la cuenta dedicada de lectura sin afectar las cuentas de otros productos |
| `SMTP_USER` / `SMTP_PASS` | Correos de cuenta y alertas | Emitir una credencial de aplicación nueva, actualizar ambas variables y revocar la antigua. Si está deshabilitado, registrar esa decisión y el tratamiento de claves históricas |
| `RRHH_SYNC_API_KEY` | Autenticación de la sincronización de RRHH | Coordinar el cambio con el emisor y comprobar el rechazo del valor anterior |

Staging y producción deben tener identificadores de secretos y credenciales diferentes. El código de carga AWS ya existe; verificar su uso **en los despliegues reales** forma parte del cierre de HT-10. La existencia del cargador en el repositorio no prueba que un servidor lo esté utilizando.

## Orden de ejecución por entorno

1. Confirmar entorno, responsable, acceso al proveedor y ventana de cambio. Verificar que el gestor y la instancia corresponden al mismo entorno. Capturar una versión base antes de cambiar la primera credencial.
2. Emitir cada credencial nueva en su proveedor, con los permisos mínimos de la cuenta sustituida. Usar cuentas dedicadas; conservar la anterior solo durante la transición coordinada. En PostgreSQL, una cuenta nueva permite validar antes de retirar la vieja; cambiar directamente la contraseña de la misma cuenta puede afectar conexiones nuevas durante la recarga.
3. Guardar el valor nuevo directamente en AWS Secrets Manager. Nunca incluirlo en comandos versionados, tickets, reportes o capturas. Cambiar un JSON en AWS sin cambiar la credencial en el proveedor no completa la rotación.
4. Recargar exclusivamente los procesos afectados de SIGMA mediante el procedimiento de despliegue del entorno. El cargador se ejecuta al arrancar; editar el gestor no actualiza procesos que siguen vivos. No reiniciar otros proyectos del servidor compartido.
5. Comprobar acceso nuevo, consultas de lectura a la base y al proveedor, y el envío/recepción de un correo controlado si SMTP está activo. Probar el emisor de RRHH cuando corresponda.
6. Revocar la credencial anterior en su proveedor y verificar que ya no autentica. Un timeout, error DNS o servidor caído no demuestra revocación. No imprimir URLs con usuario/contraseña, tokens ni respuestas que contengan valores sensibles.
7. Rotar JWT al final y verificar acceso nuevo y rechazo de un JWT anterior aún no vencido. Los refresh tokens son opacos y se guardan por separado en `sesiones`: cambiar JWT **no revoca por sí mismo todas esas sesiones**. Si el cambio exige cerrar todas las sesiones, ejecutar además la revocación por el procedimiento autorizado de sesiones y comprobar `/auth/refresh`.
8. Adjuntar resultados sanitizados, responsable, fecha, versión del secreto y enlaces al PR/CI. Repetir y aprobar staging antes de ejecutar producción. No restaurar una credencial expuesta para resolver un fallo: corregir el cambio o emitir otra credencial nueva.

## Verificador de cambios en el gestor

`scripts/verificar-rotacion-secretos.mjs` solo hace `GetSecretValue`; no modifica AWS, PostgreSQL ni SMTP, y no hace pruebas de autenticación en esos proveedores. Compara los valores en memoria y emite únicamente nombres de variables, estados, fechas e identificadores de versión. No imprime valores ni hashes de contraseñas. Sus identificadores de entorno son explícitos para evitar usar producción al comprobar staging.

Desde `backend`, con el perfil AWS de lectura autorizado:

```powershell
$env:AWS_REGION = 'us-east-1'
$env:AWS_PROFILE = 'sigma-secrets'
$env:AWS_SECRET_ID_STAGING = 'sigma/staging/backend'
$env:AWS_SECRET_ID_PRODUCTION = 'sigma/prod/backend'

node scripts/verificar-rotacion-secretos.mjs staging --capturar-base
```

Estos nombres de secretos son ejemplos de configuración; el responsable debe confirmar cuáles existen. Conservar el `versionBase` del JSON, que no es una contraseña. Tras efectuar la rotación y recarga:

```powershell
node scripts/verificar-rotacion-secretos.mjs staging --comparar-con <VersionId-base>
```

Reemplazar `<VersionId-base>` por el identificador devuelto, sin los signos `< >`. Para producción, repetir la captura y comparación usando `production`. Se usa la versión base explícita, en lugar de `AWSPREVIOUS`, porque varias actualizaciones sucesivas pueden cambiar una sola credencial cada vez. Si la versión base ya no está disponible, la comprobación falla y se necesita evidencia alternativa del responsable.

Códigos de salida: **0**, captura correcta o cambios de las credenciales configuradas detectados en el gestor; **1**, cambios incompletos o configuración no comparable; **2**, argumentos, acceso o formato inválidos. El código 0 **no certifica** revocación, continuidad ni aprobación de QA. El informe mantiene esas comprobaciones como `PENDIENTE_DE_VERIFICAR`. SMTP ausente en ambas versiones se marca `NO_CONFIGURADA`, nunca como rotado; QA debe contrastarlo con el inventario y la decisión del responsable.

## Escaneo activo

El paso **Sin claves ni contraseñas** de `.github/workflows/ci.yml` usa Gitleaks 8.21.2. En PR fuera de borrador revisa los commits entre la base y la punta del PR. La ejecución manual revisa el historial de la referencia seleccionada. Los eventos configurados son `pull_request` y `workflow_dispatch`. Un hallazgo bloquea el job con código 1.

El control se ejecuta desde la raíz con Gitleaks instalado:

```powershell
node scripts/verificar-escaneo-secretos.mjs
```

El control local comprueba detección, redacción y aceptación de una muestra limpia. El inventario de seguridad documenta las tres huellas históricas de DEF-54. Las pruebas construyen las URL de PostgreSQL en memoria con una contraseña aleatoria por muestra.

## Verificación de desarrollo y evidencia pendiente

```powershell
cd backend
node --test scripts/verificar-rotacion-secretos.test.mjs scripts/verificar-accesos-rotacion.test.mjs scripts/simular-evidencia-ss26.test.mjs
npx.cmd jest --runInBand --reporters=default --runTestsByPath src/config/cargar-secretos.spec.ts src/config/validar-entorno.spec.ts
npm.cmd run typecheck
```

Las pruebas automatizadas usan valores sintéticos generados en memoria y lectores simulados, sin acceso a secretos reales. Cubren cambios completos/parciales, credenciales sin cambio, cambio de host sin cambio de contraseña, SMTP inactivo/incompleto, JWT corto, versiones inválidas, separación de entornos, JSON inválido y ausencia de valores en salidas. Se prueba también que el cargador no aplica parcialmente una versión inválida ni refleja mensajes potencialmente sensibles del proveedor.

Para revisión de QA quedan por adjuntar: PR revisado y CI, versión base/actual por entorno, prueba del valor nuevo y rechazo del anterior en cada proveedor activo, recarga de la instancia y continuidad funcional. Una integración deshabilitada requiere una decisión y evidencia de revocación histórica, no un resultado funcional inventado.

Resultados locales del 01/12/2026: 14 pruebas del verificador y 15 pruebas Jest del cargador/validación aprobadas; tipos, lint de los archivos TypeScript modificados, sintaxis de scripts y estructura YAML/eventos del workflow correctos. No se ejecutó Gitleaks localmente porque no está instalado, ni se comprobó la rotación contra AWS o los proveedores. Esas verificaciones no se contabilizan como aprobadas.
