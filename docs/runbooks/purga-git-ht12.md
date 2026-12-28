# HT-12 / SS-28 — Purga controlada y prevención de reincidencia

## Estado y herramientas

### Actualización SS-259

Antes de actualizar el servidor, suspender los despliegues automáticos. Copiar las firmas y documentos operativos a almacenamiento aprobado fuera del checkout, comprobar sus SHA-256 y probar la restauración con la cuenta del servicio. Montar el almacenamiento persistente en la ruta que usa la aplicación. No ejecutar el pull que retira archivos hasta comprobar la lectura desde ese montaje. Si falla, mantener el despliegue anterior y restaurar desde la copia verificada.

Regenerar el inventario previo en el espejo completo con el auditor actualizado. Incluye ahora `main-data-*.sql` y sus copias idénticas. No reutilizar la lista anterior de cinco blobs. La lista privada de candidatos incluye datos, imágenes, documentos y contenedores. Revisar los contenidos y registrar las decisiones fuera de Git antes de incluir rutas adicionales en la purga. No eliminar en bloque las migraciones SQL. El administrador debe coordinar con GitHub el tratamiento de las referencias de PR que no puede reescribir desde el espejo.

La implementación está en `scripts/seguridad/ht12.mjs`. No cambia referencias Git, no elimina archivos operativos y no publica nada. Sus informes detallados contienen metadatos personales y deben permanecer fuera de Git, bajo custodia del responsable de datos. La carpeta `.artifacts/ht12` está ignorada y bloqueada por el pre-commit.

Actualización 03/12/2026: el árbol de HEAD pasa `--arbol`; los cinco blobs de las siete rutas históricas siguen detectándose en las referencias locales y la purga está pendiente. La salida 0 del inventario no certifica eliminación del historial. El workflow y el auditor no ocultan ese incumplimiento. No basta con subir el código o este documento para dar por terminada la HT.

## 1. Inventario reproducible

Desde la raíz, con el historial completo:

```powershell
npm.cmd run ht12:inventario
node scripts/seguridad/ht12.mjs --verificar-historial --base .artifacts/ht12/inventario-local.json
```

El modo inventario permite registrar hallazgos y devuelve 0 si la revisión pudo completarse; eso no certifica una purga. El modo de verificación devuelve 1 si siguen existiendo blobs de uploads. Ambos rechazan clones superficiales y comparan el número de commits inspeccionados con `git rev-list --count --all`.

El JSON privado contiene las referencias y OID, rutas detectadas, aliases con los mismos bytes y candidatos fuera de uploads. La salida pública solo presenta conteos. La lista `.blobs.txt` sirve para eliminar copias idénticas en otras rutas; no identifica por sí sola imágenes modificadas o documentos incrustados. El responsable debe revisar esos casos y completar el alcance antes de la purga.

El análisis es sobre las referencias **locales disponibles**. Antes de la operación compartida, el administrador debe obtener un espejo remoto completo y registrar también las ramas/tags y referencias adicionales que corresponda. El inventario local no certifica que se haya descargado todo GitHub.

La verificación posterior exige `--base` con el inventario anterior. Así también detecta un blob que sobreviva fuera de uploads aunque ya se hayan eliminado las rutas de origen. No se debe reemplazar la base anterior por un inventario posterior vacío. El auditor desactiva los reemplazos de objetos de Git durante su lectura.

## 2. Resguardo y traslado

Elegir un destino nuevo fuera del repositorio, con acceso restringido, cifrado y retención aprobados. Desde la raíz:

```powershell
node scripts/seguridad/ht12.mjs --resguardar --destino C:\DestinoAutorizado\SS-28
```

Sustituir la ruta por el almacenamiento realmente aprobado. El comando compara los archivos locales con los blobs de HEAD, copia sin sobrescribir, vuelve a leer cada copia y registra SHA-256 en `manifest.json`. No borra los originales. Rechaza un destino dentro del repositorio y una fuente local distinta de lo versionado. Un fallo puede dejar una copia parcial; comprobarla y elegir otro destino nuevo, sin eliminar datos automáticamente.

`COPIA_LOCAL_VERIFICADA_PENDIENTE_CUSTODIA` solo confirma integridad local. En Windows los modos POSIX no certifican las ACL: el custodio debe comprobar los permisos efectivos. No dar por seguro un destino solo porque el comando termine con 0. La copia temporal generada durante desarrollo puede desaparecer y no autoriza a borrar las copias operativas.

## 3. Retirar del árbol sin perder los archivos de la aplicación

Después de validar la copia y su restauración, el operador puede ejecutar en la copia de trabajo:

```powershell
git rm -r --cached -- backend/uploads
npm.cmd run prepare
node scripts/seguridad/ht12.mjs --staged
```

`--cached` conserva los archivos en disco. Revisar el diff, hacer el commit de retirada y volver a ejecutar `node scripts/seguridad/ht12.mjs --arbol`. Verificar que las firmas/PDF siguen generándose desde el almacenamiento operativo. No usar `git rm` sin `--cached` para este paso.

`npm run prepare` instala Husky para este clon; comprobar `git config --get core.hooksPath`. El hook local puede omitirse con `--no-verify`, por lo que CI verifica además el árbol completo. La sesión de desarrollo tiene el índice/referencias protegidos y no ejecutó estos cambios sobre `.git`.

## 4. Preparar la reescritura en un espejo aislado

Coordinar primero con el administrador del repositorio y el responsable de datos: alcance firmado, congelación de push, copia de recuperación custodiada y plan para PR, ramas, tags y clones del equipo. Reescribir hashes invalida referencias y revisiones previas. No ejecutar sobre la copia de trabajo de la aplicación ni sobre un espejo con información aún sin clasificar.

Usar un clon `--mirror` nuevo del remoto confirmado por el administrador, en almacenamiento autorizado. Ejecutar el auditor apuntando a ese espejo:

```powershell
node scripts/seguridad/ht12.mjs --inventario --repo C:\EspejoAislado\Sigma.git --salida C:\EvidenciaPrivada\SS-28\antes.json
```

Respaldar el espejo bajo custodia restringida antes de modificarlo. El backup también contiene los datos sensibles y requiere acceso/retención controlados. Instalar y verificar `git-filter-repo` en la estación del operador. Dentro del **espejo aislado**, la operación base para el alcance uploads y sus copias idénticas es:

```powershell
git filter-repo --invert-paths --path-regex '(?i)(^|.*/)uploads/' --strip-blobs-with-ids C:\EvidenciaPrivada\SS-28\antes.json.blobs.txt
```

Revisar primero si deben agregarse rutas de documentos sensibles clasificados fuera de uploads. No ejecutar esta operación parcial y declarar cerrado todo el incidente. No usar excepciones del escáner para esconder los archivos. `git-filter-repo` debe operar sobre el espejo completo, sin limitar la operación a develop ni dejar ramas/tags originales alcanzables.

La herramienta puede retirar el remoto `origin` como protección. No restablecerlo ni publicar por inercia: revisar el resultado completo y el plan de referencias antes de cualquier escritura remota.

## 5. Comprobación posterior y publicación coordinada

Desde el repositorio de desarrollo, usando el script actualizado:

```powershell
node scripts/seguridad/ht12.mjs --verificar-historial --repo C:\EspejoAislado\Sigma.git --base C:\EvidenciaPrivada\SS-28\antes.json --salida C:\EvidenciaPrivada\SS-28\despues.json
```

Comparar además los IDs del inventario anterior contra **todos los objetos alcanzables** del espejo con `git rev-list --objects --all`: ninguno de los blobs anteriores debe permanecer, aunque otro nombre lo oculte. El responsable debe verificar también sus otras rutas clasificadas. Revisar referencias de respaldo, objetos inalcanzables y reflogs; la limpieza física del espejo y su backup se gestiona dentro de la ventana aprobada.

Solo entonces el administrador publica las referencias revisadas según el procedimiento acordado del repositorio. Este runbook no ejecuta ni propone un `push --mirror` automático. Coordinar el tratamiento de referencias internas de PR/cachés con GitHub y de forks con sus responsables, porque los commits antiguos podrían seguir disponibles por esas vías.

Verificar otra vez desde un clon remoto nuevo. Los colaboradores deben reclonar o seguir el procedimiento acordado para no reintroducir el historial viejo. Registrar los responsables y evidencias en [el incidente SS-28](../seguridad/incidente-ss28.md), sin subir archivos personales ni informes privados.

## Pruebas y alcance de QA

`npm.cmd run test:ht12` usa repositorios temporales con datos sintéticos. Verifica bloqueo aun con `git add -f`, texto/base64, renombres, `.gitkeep` no vacío o con modo de enlace, reglas reales de ignore, persistencia en historial tras un borrado y resguardo sin sobrescritura. No manipula el Git del proyecto ni produce una purga remota.

La prueba que ejecuta un hook real necesita que Git pueda iniciar su shell. El sandbox Windows de desarrollo bloquea ese proceso con `NtCreateDirectoryObject / 0xC0000022`. Solo en ese entorno restringido se omite explícitamente con `$env:HT12_OMITIR_HOOK_INTEGRACION='1'`; no configurar esa variable en CI Linux, donde debe ejecutarse. Una omisión no es una aprobación del hook.

QA debe comprobar el hook instalado, CI y las evidencias antes/después del espejo y del clon remoto, el tratamiento de los candidatos clasificados y la confirmación del responsable de datos. Ni el inventario ni las pruebas locales sustituyen esa confirmación.
