# SS-28 · HT-12 — Registro de incidente de archivos operativos en Git

## Revisión del 23/12/2026 · SS-259

**Incidente abierto.** QA reportó acceso anónimo al repositorio y un padrón SQL de 122 personas. Se solicita al administrador restringir el acceso de inmediato, preservar las evidencias bajo control de acceso y coordinar la purga con el responsable de datos. No se ha confirmado la contención remota.

El inventario local en `fix/ht-12` revisó 1480 commits de 140 referencias locales. Detectó ocho rutas restringidas y 15 blobs alcanzables, incluidas versiones del padrón. Resultado `PURGA_PENDIENTE`. El retiro del SQL está preparado en el índice y se conserva la copia local. El informe privado permanece en la carpeta ignorada de HT-12.

De 2180 candidatos externos, uno quedó restringido, 45 se priorizaron por posibles datos personales, 15 son contenedores, 1401 requieren revisión de datos y 718 revisión documental. Es una clasificación preliminar por ruta y coincidencia de blobs. Falta revisar el contenido y las copias modificadas en un entorno autorizado.

Pasaron 16 de 16 pruebas locales de `npm run test:ht12`, incluido el hook real. Se añadió la suite al workflow de CI. Pendientes la ejecución remota y la revisión del PR.

### Decisiones pendientes de registro

- PO — identificación del responsable de datos y fecha de designación.
- Responsable designado — decisión sobre exposición, notificación, clasificación y alcance de purga. Registrar fecha, destino aprobado, retención, acceso y enlace al acta privada.
- Administrador GitHub — evidencia de purga de ramas y etiquetas, tratamiento de referencias de PR y cachés y verificación desde un clon nuevo.

## Antecedentes

**Estado:** abierto; registro de desarrollo pendiente de validación con el responsable de datos. No se ha enviado una notificación externa ni se afirma su aceptación.

**Actualización de verificación 03/12/2026:** el árbol de HEAD pasa `node scripts/seguridad/ht12.mjs --arbol`: no contiene uploads privados versionados. El inventario histórico local revisa 1.378 commits desde 92 referencias y sigue detectando siete rutas históricas, cinco blobs y 684 candidatos externos para clasificar; estado `PURGA_PENDIENTE`. Se conserva la distinción entre retirar archivos del árbol y purgar el historial. Los resultados del 01/12 que siguen son antecedentes, no el estado actual del árbol.

**Responsable de datos:** pendiente de identificación/confirmación. **Responsable de ejecución de la purga:** administrador del repositorio por designar. **Revisión funcional:** QA por asignar.

## Hechos comprobados el 01/12/2026

- Se revisaron 1.350 commits alcanzables desde 91 referencias del repositorio local disponible. La rama de trabajo es `feat/ht-12`.
- Persisten siete rutas operativas bajo `backend/uploads`: tres firmas y cuatro PDF de sustento. Representan cinco blobs únicos y aparecen en once commits. No se reproducen aquí nombres de personas, imágenes ni contenidos.
- El inventario privado está en `.artifacts/ht12/inventario-local.json`, excluido de Git, junto con la lista de IDs de blobs para la purga. Incluye aliases históricos de los mismos bytes y el alcance de referencias.
- Se identificaron además 684 rutas históricas de imágenes/documentos fuera de uploads como **candidatos para clasificación**. No se afirma que sean 684 filtraciones: incluyen documentación y evidencias cuya sensibilidad debe decidir el responsable de datos.
- Existe una copia local temporal verificada de los siete archivos, fuera del repositorio, con manifiesto SHA-256. Los originales de la aplicación se conservan. Esa copia temporal no certifica custodia segura ni sustituye el traslado al almacenamiento aprobado.

## Tratamiento desarrollado

Se corrigió la excepción de `.gitignore` que permitía las firmas predefinidas. El pre-commit bloquea archivos de uploads, incluso forzados con `git add -f`, y los reportes privados de la purga. Solo se admite un `.gitkeep` regular vacío. CI comprueba el árbol y las pruebas del control.

El auditor revisa todas las referencias locales, reconoce copias de blobs bajo otros nombres y rechaza clones superficiales. Su resultado actual es **PURGA_PENDIENTE**; un borrado del último commit no se presenta como purga del historial.

Verificación de desarrollo: 13 pruebas aprobadas y una prueba de hook real omitida explícitamente por la restricción del shell Git en este sandbox Windows. La prueba debe ejecutarse en CI Linux sin esa omisión. YAML, sintaxis de scripts e integridad de las siete copias locales verificados. El control del árbol detecta los siete archivos todavía versionados y la verificación histórica devuelve 1 por los cinco blobs pendientes: son incumplimientos reales que no se presentan como pruebas aprobadas de purga.

## Contención y cierre pendientes

1. Confirmar el responsable de datos, clasificar los candidatos externos y aprobar el alcance exacto. Registrar fecha y decisión, sin publicar documentos personales.
2. Verificar la copia en almacenamiento autorizado, los permisos, la retención y la restauración. Mantener las rutas que usa la aplicación o adaptar su configuración antes del despliegue.
3. Retirar del índice las siete rutas sin borrar los archivos operativos. La sesión de desarrollo no modificó el índice ni las referencias protegidas de `.git`.
4. Congelar escrituras con el equipo, preparar un espejo completo, efectuar la purga controlada y comprobar todos los commits/referencias del espejo resultante. No se ha reescrito ni publicado el historial compartido.
5. Coordinar la actualización de clones, ramas y tags; tratar forks, referencias de PR, cachés de GitHub, artefactos y backups sensibles según corresponda. Un espejo local limpio no prueba la eliminación de copias externas.
6. Adjuntar enlaces al PR/CI y evidencia sanitizada antes/después, junto con la confirmación del responsable de datos y el veredicto de QA.

El [procedimiento de ejecución](../runbooks/purga-git-ht12.md) describe la separación entre inventario, resguardo, retiro del árbol, reescritura y publicación. Este registro no es una declaración de purga completada ni de incidente cerrado.
