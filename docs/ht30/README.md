# Contenedores locales de SIGMA

SIG-43 / HT-30 · Rama Ccasani · 10 de noviembre de 2026.

Consultar [el estado de los criterios y las evidencias de CI](ESTADO.md).

## Arranque

Requisitos: Docker Engine con contenedores Linux, Compose v2 o posterior y acceso a los registros de imágenes y npm en la primera construcción. Docker Desktop incluye estos componentes. La primera ejecución descarga y compila dependencias; las siguientes reutilizan caché y volúmenes.

Desde la raíz del repositorio:

```powershell
docker compose up -d --build --wait --wait-timeout 240
docker compose ps
```

Abrir [SIGMA local](http://localhost:3000). El backend escucha en `127.0.0.1:3001`; PostgreSQL y Redis no publican puertos del host. Los puertos web/API se pueden cambiar con `SIGMA_WEB_PORT` y `SIGMA_API_PORT` antes de ejecutar Compose.

No se requiere copiar `.env` ni generar contraseñas manualmente. `local-secrets` genera tres valores aleatorios en el primer arranque, sin mostrarlos. PostgreSQL usa su archivo de contraseña; el backend carga JWT y acceso a la base desde el volumen de secretos. No hay credenciales en argumentos de construcción, Dockerfiles, historial de las imágenes o datos semilla versionados.

## Cuentas de demostración

| Cuenta ficticia | Alcance |
|---|---|
| `owner@local.sigma.test` | Administración de la demostración |
| `sm@local.sigma.test` | Administración del espacio SM |
| `cv@local.sigma.test` | Administración del espacio CV |
| `minsur@local.sigma.test` | Administración del espacio MINSUR |

Para consultar la contraseña de estas cuentas **en tu consola local**, ejecutar:

```powershell
docker compose exec backend node -e "console.log(require('fs').readFileSync('/run/sigma-secrets/demo-password','utf8'))"
```

Estas cuentas y su contraseña generada son exclusivamente para desarrollo. No se conectan servicios externos de RRHH, correo o IA. Los tres espacios, 51 agentes y tres proyectos son ficticios; las opciones base no sustituyen los catálogos y formatos aprobados del cliente.

## Cómo se construye

- **Backend:** etapas para compilación nativa, dependencias, build y dependencias de producción; la imagen final usa Node 24 en Debian, ejecuta como `node` e incluye Canvas, Sharp, fuentes y Poppler. Solo se copian artefactos y recursos permitidos.
- **Frontend:** build con salida `standalone`; la imagen final incluye el servidor, dependencias trazadas, `public` y `.next/static`, y ejecuta como `node`.
- **Contexto:** `.dockerignore` admite explícitamente los archivos necesarios y excluye `.env`, `.git`, `uploads`, fixtures, entregas y dependencias del host.
- **Inicialización:** `bootstrap` usa DDL generado desde el esquema actual de Drizzle y los triggers que ya utiliza la preparación de base vacía de HT-18. No ejecuta la cadena histórica de migraciones sobre una base ya creada ni el seed destructivo `src/db/seed.ts`.

La URL `BACKEND_INTERNAL_URL` del frontend se fija al construir y también se pasa al proceso de Next. Es un destino interno, no un secreto. Si en otro entorno cambia el nombre del backend, reconstruir con el argumento correspondiente; la composición usa `http://backend:3001` en ambos lugares.

Redis queda disponible para el entorno local. HT-30 no implementa la cola BullMQ ni migra trabajos: ese alcance pertenece a HT-34.

## Persistencia y repetición

Los volúmenes se llaman con el prefijo del proyecto Compose, `sigma-local` por defecto: base, Redis, uploads y secretos. Detener conserva los datos:

```powershell
docker compose down
```

`bootstrap` detecta su marcador y no vuelve a insertar la semilla. La inicialización tiene una fase recuperable para reintentar un fallo de triggers/siembra. Una base con tablas ajenas o sin el marcador local se rechaza; un cambio del modelo que altere el DDL también se rechaza, en lugar de aplicar cambios destructivos.

Para probar un modelo nuevo, detener esta composición y usar otro nombre de proyecto, por ejemplo `docker compose -p sigma-local-nueva up -d --build --wait`. Esto conserva los volúmenes anteriores. El bootstrap local no es un sistema de migración de producción.

Los servicios web/API se ejecutan con raíz de archivos de solo lectura, sin capacidades Linux y sin elevar privilegios; solo uploads, caché y temporales se escriben en sus volúmenes respectivos. `COOKIE_SECURE=false` se aplica únicamente al HTTP de loopback de esta composición. Un despliegue HTTPS debe usar cookies seguras y su propia configuración/gestor de secretos.

## Verificación reproducible

Con el entorno levantado y Node 24 en el host:

```powershell
node scripts/docker/smoke.mjs
node scripts/docker/scan-images.mjs
node scripts/docker/record-evidence.mjs
```

Los resultados quedan en `.artifacts/ht30`, fuera de Git. `HT30_REPORT_DIR` permite otra carpeta. La prueba comprueba login y JavaScript estático, proxy, salud de PostgreSQL, rechazo sin sesión, service worker, las cuatro cuentas, conteos de semilla, repetición sin duplicados, Redis, Canvas, Sharp y Poppler.

Trivy 0.76.0 revisa secretos en filesystem y configuración de ambas imágenes. Un hallazgo o un escaneo incompleto hace fallar la comprobación. Los reportes conservan regla, archivo y severidad y eliminan el contenido detectado; los valores no se suben como evidencia. Cero hallazgos significa que esas reglas no detectaron secretos, sin prometer ausencia absoluta. Este escaneo no reemplaza el análisis de vulnerabilidades de HT-31.

## CI y criterios

`.github/workflows/containers.yml` se ejecuta en los PR a main y de forma manual (desde el 07/12/2026 ya no corre en los PR a develop ni en push; ver `docs/ci.md`). Construye las dos imágenes, escanea, levanta Compose, ejecuta la misma verificación y conserva JSON como artefacto durante 30 días. No publica imágenes ni despliega a producción. El workflow de CI de HT-18 se conserva.

| Subtarea | Evidencia |
|---|---|
| SIG-238 / T01 | Dockerfiles multi-stage, Compose, generador de secretos y bootstrap local |
| SIG-239 / T02 | Workflow `Contenedores HT-30` con dos construcciones y verificaciones |
| SIG-240 / T03 | Arranque y escaneos reales en los JSON de `evidencias` |
| SIG-241 / T04 | Resumen de criterios, IDs de imágenes y huellas de archivos |

El arranque y los escaneos están verificados localmente y en GitHub Actions. El commit probado, la URL y los reportes depurados se conservan en ESTADO.md y evidencias/ci. No se modifican estados ni se adjuntan comentarios en Jira automáticamente.

## Referencias de implementación

- [Salida standalone de Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/output).
- [Contenedores Next.js en Docker](https://docs.docker.com/guides/nextjs/).
- [Secuencia de arranque en Compose](https://docs.docker.com/compose/how-tos/startup-order/).

Las guías empaquetadas de la versión de Next instalada se revisaron antes de modificar su configuración. Las etiquetas base están fijadas por versión mayor; las evidencias identifican las imágenes concretas mediante SHA256. Las actualizaciones de las imágenes base requieren repetir build, smoke y escaneo.
