# HT-11 — Acceso a uploads y recursos de PDF

Implementación local del 01/12/2026 para revisión. No constituye aprobación de QA, PR revisado ni despliegue del proxy de staging/producción.

## Acceso a archivos

El backend ya había retirado la publicación estática: `src/arranque.ts` no configura `express.static`, `useStaticAssets` ni `ServeStaticModule`. `GET /uploads/*archivo` pasa por `JwtAuthGuard` y `UploadDownloadService`, que comprueba el permiso vigente y que la URL esté vinculada a una entidad del programa activo. Un archivo existente en disco sin entidad autorizada no se descarga. También el owner debe tener programa activo y pasa la comprobación de entidad/programa.

| Tipo de recurso | Permiso de lectura requerido |
|---|---|
| Sustentos | `cronograma:registrar_dias` |
| Firmas, fotos, recursos de fichas e informes | `campo:fichas_ver` o `campo:fichas_revisar` |
| Certificados de equipos | `equipos:ver` |
| Importaciones de headcount | `proyectos:ver` |
| Respaldos de ausencias y habilitaciones | `personal:editar` |
| Portada de espacio | Entidad del programa activo, con sesión |

El owner conserva su excepción de permisos, pero no una excepción para descargar entidades de otro programa. Las firmas de usuarios requieren usuario activo y asignación activa al programa; las firmas de fichas se vinculan por ficha y proyecto. Los nombres de rol no sustituyen los permisos de un rol personalizado del tenant.

Correcciones de esta entrega:

- Los permisos personalizados del tenant tienen prioridad sobre la resolución del antiguo rol global/híbrido, igual que en `PermisosGuard`.
- El guard general del monitorista permite únicamente GET/HEAD de uploads para llegar a la autorización de entidad; POST/PUT/DELETE no quedan habilitados por esa excepción.
- Las rutas se validan antes de consultar entidades. Se rechazan recorridos `..`, separadores inseguros, porcentajes, query/fragmento y `:` (incluidos flujos alternativos de Windows). El almacenamiento mantiene la resolución real de enlaces y la comprobación de que el destino sea un archivo dentro de uploads.
- Las respuestas autorizadas llevan `Cache-Control: private, no-store`, `nosniff` y CSP aislada. PDF, SVG, HTML y demás documentos se entregan como adjuntos; las imágenes raster conservan su visualización.

Sin token válido el guard responde 401. Sin permiso, programa activo, vínculo autorizado o archivo seguro se devuelve 404 desde el servicio, evitando confirmar la existencia de archivos de otro espacio. Otros guardas generales pueden rechazar antes una operación no permitida para el rol.

## Caché del navegador

El service worker anterior trataba cualquier `.png/.jpeg` del mismo origen como estático, incluido `/uploads`. Ahora excluye uploads tanto en peticiones como en mensajes de precarga. Se incrementó su versión para que, al activarse, elimine las cachés anteriores que podían contener firmas. Los recursos públicos estáticos mantienen su caché y `/api` continúa fuera de la caché del service worker.

Para verificar el cambio en un navegador que ya tenía la app instalada, esperar/forzar la actualización del service worker y comprobar su activación antes del retest. No basta con comprobar el backend si sigue ejecutándose el worker anterior.

## Generación de PDF

Los generadores existentes usan `uploadPath`/`optionalUploadPath` para leer firmas y fotos del almacenamiento local; no necesitan publicar el directorio ni llamar a URLs HTTP sin autenticación. El worker PDF conserva la misma resolución segura. Las pruebas generan un PDF legible con una firma real de prueba e impiden incorporar rutas externas, inexistentes o fuera del directorio autorizado. Las imágenes opcionales inválidas se omiten.

## Verificación de desarrollo

Desde backend:

```powershell
npx.cmd jest --runInBand --reporters=default --runTestsByPath src/modules/upload/upload-ht11.spec.ts src/common/upload-path.spec.ts src/modules/informes/services/pdf-storage.spec.ts
npm.cmd run typecheck
```

Desde frontend:

```powershell
node --test lib/service-worker-uploads.test.mjs
```

En el sandbox local está prohibido crear enlaces simbólicos (EPERM). Se permite ejecutar el resto de las comprobaciones con `$env:HT11_OMITIR_SYMLINK='1'`, que marca **una prueba omitida**, nunca aprobada. No configurar esa variable en CI: allí debe ejecutarse la comprobación real del enlace que sale de uploads.

Resultados locales: 42 pruebas backend aprobadas, una omitida por esa restricción; siete pruebas del service worker aprobadas. Ocho comprobaciones de la consulta de autorización real en PostgreSQL 18, con una base sintética aislada en modo monousuario, aprobaron: sustento propio, sustento de otro programa, segundo programa, firma propia, firma de otro programa, firma de usuario activo, membresía inactiva y archivo sin entidad. Estas consultas no modificaron una base de negocio. Las pruebas unitarias de permisos/controlador no sustituyen una ejecución HTTP con la estrategia JWT real.

## Despliegue y evidencia para revisión

- Publicar el cambio mediante PR y comprobar CI. La suite backend incluye los casos nuevos en su ejecución general; la suite frontend detecta el test `.test.mjs` con `node --test`.
- Comprobar el mismo archivo sin token, con token inválido, con usuario autorizado y con usuario de otro programa, tanto en el backend como en el origen público. Sin token el acceso debe dar 401 o 404.
- Revisar Nginx/Apache/CDN: ninguna regla `alias`, `root` o publicación de volumen debe servir `/uploads` directamente. El proxy debe enviarlo al endpoint del backend con sus cookies/cabecera Authorization, o responder 404. La configuración real del servidor no se cambió desde esta sesión.
- Verificar que una firma/sustento previamente visto no reaparezca desde la caché del service worker tras cerrar sesión.
- Generar los PDF del entorno con sus firmas/fotos, comprobar visualización y descarga y adjuntar evidencia sin publicar datos personales.

El veredicto funcional, las solicitudes HTTP del entorno desplegado y los enlaces de CI/PR quedan para su revisión; no se registran aquí como aprobados.
