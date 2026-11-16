# QA de seguridad de contraseña y sesión

SIG-229 verifica los cuatro criterios de HU-19 sobre una base local con la migración 0123. Las cuentas con dominio `sig229.test` están reservadas para estas pruebas.

1. Arranca un buzón SMTP en loopback con `buzon-smtp.mjs`. Define `QA_SIG229_BUZON` y configura un certificado vigente para localhost con `QA_SIG229_SMTP_CERT` y `QA_SIG229_SMTP_KEY`.
2. Arranca el backend local en el puerto 3001 con el SMTP apuntando al buzón. Usa `NODE_EXTRA_CA_CERTS` con el certificado del buzón, `JWT_ACCESS_MINUTOS=1` y `APP_URL=http://localhost:3000`. Arranca el frontend en el puerto 3000.
3. Ejecuta desde `backend/` la regresión con `npm run test:ci` y repítela con `QA_EXIGIR_FRONTEND=1`. Conserva el JSON de cada corrida con `--json --outputFile` y el HTML con `JEST_HTML_REPORTER_OUTPUT_PATH`.
4. Cuando terminen las escrituras de regresión, ejecuta desde `backend/` la suite `qa-hu19-sesion` con `QA_SIG229_API=http://localhost:3001` y `QA_SIG229_BUZON`. La suite elimina sus cuentas sintéticas al terminar.
5. En esta carpeta, define `QA_SIG229_SALIDA`, `QA_SIG229_BUZON` y una contraseña de prueba en `QA_SIG229_CLAVE`. Ejecuta `node sembrar.cjs`, `npx playwright test` y `node sembrar.cjs --borrar`. Conserva los HTML y JSON de la ejecución.

Los correos capturados contienen enlaces de recuperación. Conserva el buzón fuera del repositorio. El reporte HTML de Playwright y las capturas de QA se guardan bajo `03_Evidencias/SIG-229/`.
