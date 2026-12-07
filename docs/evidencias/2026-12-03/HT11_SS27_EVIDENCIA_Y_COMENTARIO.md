# HT-11 / SS-27 — Evidencia de descargas protegidas y PDF

**Fecha de verificación:** 03/12/2026, Lima. **Desarrollo:** Josmer Jauregui. **Rama:** develop.

**Base del checkout:** `08dc59cc0df5c7274a07aed85c3e2b7e468b1e04`. Las correcciones adicionales de la entrega todavía no tienen SHA publicado. Este documento registra evidencia de desarrollo; la aprobación corresponde a QA/PO.

## Comentario para pegar en Jira

> Adjunto la evidencia de desarrollo de HT-11 / SS-27. Aprobaron 28 pruebas de autorización/descarga y 6 de PDF con almacenamiento seguro, sin fallos en estas dos suites. Se verificaron permisos por programa, rechazo sin usuario, rutas inseguras, cabeceras de descarga y generación de PDF con recursos locales. Las pruebas de autenticación usan simulación y no sustituyen JWT real. Quedan pendientes el PR revisado, CI del SHA final y el retest en el entorno desplegado, incluido el proxy/CDN. Solicito verificar los casos indicados en el adjunto; no se declara el DoD cerrado.

## Criterios y resultados

| Criterio | Evidencia disponible | Resultado observado | Estado |
|---|---|---|---|
| Sustituir la publicación estática por endpoint autenticado y autorizado | Arranque y servicio de descarga; `upload-ht11.spec.ts` | El servicio exige autorización sobre una entidad del programa; el controlador no envía bytes de una entidad no autorizada | Cubierto localmente; falta revisar origen público |
| Firmas y sustentos restringidos por programa y permisos | Tests de firmas, firmas de usuarios, monitoristas, sustentos y roles personalizados | Sin permiso no se consultan entidades; otro programa queda oculto, también para owner; owner sin programa se rechaza | Pruebas locales aprobadas |
| PDF desde almacenamiento seguro | `pdf-storage.spec.ts` | Se genera un PDF legible con firma local; se rechazan/omiten recursos externos, ausentes o fuera de uploads | Pruebas locales aprobadas |
| Sin token devuelve 401 o 404 | Prueba del guard sin usuario, con autenticación simulada | 401; el servicio no entrega bytes sin entidad autorizada | Falta login/JWT y HTTP del entorno real |

## Evidencia automatizada conservada

Resultados del retest dirigido del 03/12/2026:

| Suite | Aprobadas | Fallidas | Omitidas |
|---|---:|---:|---:|
| `backend/src/modules/upload/upload-ht11.spec.ts` | 28 | 0 | 0 |
| `backend/src/modules/informes/services/pdf-storage.spec.ts` | 6 | 0 | 0 |
| **Total específico** | **34** | **0** | **0** |

Estos casos forman parte del retest de 23 suites (489 aprobadas, 0 fallidas y una medición opcional omitida). No se suman otra vez a ese total. [Resumen sanitizado del retest](retest-corregido.md).

Entre los casos aprobados: aislamiento de entidades entre programas; permisos personalizados sin herencia indebida; GET/HEAD sin habilitar POST/PUT/DELETE; rutas con `..`, separadores, porcentajes, consultas y flujos alternativos de Windows; PDF/SVG/HTML como adjuntos con caché privada; imágenes autorizadas; PDF real con firma local.

La exclusión de uploads de la caché del service worker está cubierta por `frontend/lib/service-worker-uploads.test.mjs`, incluida en las 108 pruebas frontend aprobadas de la entrega. La regresión amplia encontró una restricción del sandbox Windows para crear enlaces en `upload-path.spec.ts`; esa comprobación debe ejecutarse completa en CI Linux y no se presenta como aprobada aquí.

## Reproducción

Desde backend:

```powershell
npx.cmd jest --runInBand --runTestsByPath src/modules/upload/upload-ht11.spec.ts src/modules/informes/services/pdf-storage.spec.ts
npm.cmd run typecheck
```

Desde frontend:

```powershell
node --test lib/service-worker-uploads.test.mjs
```

## Retest y cierre pendientes

- [ ] Publicar el SHA final, enlazar el PR y su revisión aprobada.
- [ ] Adjuntar la ejecución completa de CI de ese SHA en verde.
- [ ] Probar el mismo archivo sin token, con token inválido, con usuario autorizado, sin permiso y desde otro programa. Sin token: 401/404; el no autorizado no recibe bytes.
- [ ] Revisar que Nginx/Apache/CDN no sirva uploads mediante alias, root o volumen estático.
- [ ] Activar el service worker nuevo, cerrar sesión y comprobar que no reaparezcan firmas desde caché.
- [ ] Generar y descargar PDF desplegado con sus recursos; adjuntar evidencia sanitizada.
- [ ] Registrar el veredicto de QA/PO.

**Estado de cierre:** pendiente. No se adjuntan tokens, firmas operativas ni documentos personales.

Detalle técnico: [uploads protegidos](../../../backend/docs/ht11-uploads-protegidos.md). La evidencia local no acredita configuración real del proxy ni despliegue.
