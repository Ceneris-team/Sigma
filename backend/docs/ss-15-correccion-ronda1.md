# SS-15 / HU-08 — corrección de ronda 1

Fecha: 01/12/2026. Referencia: SS-252, DEF-38 y CP-318.

## DEF-38: nombre del espacio en el menú

AppShell muestra `Proyecto ${espacio.nombre}` en la cabecera lateral y como
título de respaldo cuando la ruta no tiene título específico. Se elimina
`NOMBRE_PROYECTO_PUBLICO = 'Proyecto demo'`, una sustitución temporal del brochure.
El nombre procede del espacio resuelto por la navegación existente; no se
introducen condiciones por cliente. Si el espacio se llama Minsur, se muestra
«Proyecto Minsur»; al cambiar de espacio se utiliza su nombre correspondiente.

## Observaciones

- SS-291 / OBS-192: el verificador admite `PG_BIN`; sin esa variable conserva
  la ruta original de PostgreSQL 18 como valor por defecto. Si faltan binarios,
  termina con código 1 y orientación para configurar `PG_BIN`, sin stack trace.
- OBS-193: README de Minsur enlaza la nueva matriz
  [SS-15 / HU-08](ss-15-trazabilidad.md), con SS-252 y CP-318. Se conservan las
  referencias históricas SIG-58 / HU-34 y sus evidencias; no se reescribe el
  veredicto del libro RTM histórico.
- OBS-190: pendiente publicar mediante PR con clave SS-15 y revisión. Esta
  entrega no afirma aprobación de QA, PR ni CI.

Ejemplo de instalación alternativa, desde backend:

```powershell
$env:PG_BIN = 'D:\PostgreSQL\bin'
node scripts/verificar-minsur-migracion-offline.cjs
```

## Verificación y retest

El verificador SQL pasó usando la ruta por defecto: traslado, conflictos,
fuentes, trazabilidad, segunda ejecución, reversión con FK y visibilidad por rol.
No modifica la base de negocio. No quedan referencias a la constante retirada
ni al literal «Proyecto demo» en frontend.
Typecheck del frontend aprobado. ESLint de los dos archivos frontend modificados
terminó sin errores; conserva un aviso previo por el uso de `<img>` para el logo.

Pendiente retest funcional CP-318 en el entorno de QA: entrar en Minsur, comprobar
«Proyecto Minsur» en el menú, cambiar de espacio y comprobar su nombre. Esta
entrega no ejecutó Edge ni atribuye el resultado de las pruebas anteriores a
esta corrección. Sigue pendiente adjuntar el JSON de --check/--apply/--check del
entorno compartido según lo indicado por QA.

Los cambios permanecen locales: el acceso de escritura a .git está restringido
en este entorno. No se creó ni publicó un commit.
