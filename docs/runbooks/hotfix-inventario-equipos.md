# Corrección del inventario de equipos

Fecha de validación local: 15/12/2026. Base: `main` en `9cee498f`.

## Problema y causa

El listado recibía una página de la API, pero descartaba `total`, `page`, `limit`
y `totalPages` y no ofrecía controles para consultar las páginas siguientes.
Un equipo podía encontrarse mediante búsqueda sin estar en la primera página.
Además, la tarjeta «Vigente» cuenta un estado de calibración, no el inventario total.
La exportación anterior conservaba los filtros de la pantalla.

## Resultado de la corrección

- «Todos los equipos» muestra el total del resumen del espacio y permite quitar los filtros.
- El listado muestra el intervalo de registros y tiene navegación entre páginas de 20 equipos.
- Cambiar o quitar un filtro vuelve a la primera página. Tras editar se conservan la página
  y los filtros; si se elimina el último registro de la última página se consulta la anterior.
- Las respuestas atrasadas de búsquedas anteriores no sustituyen la consulta más reciente.
- «Exportar todo» solicita el Excel sin filtros ni paginación. «Exportar filtrados» conserva
  los filtros e incluye todas las coincidencias, no solo la página visible.
- Al terminar una importación se refrescan listado y resumen, incluso si todas las series
  fueron omitidas por existir previamente. El resultado de la importación permanece visible.

El backend conserva sus filtros de programa, permisos y registros activos. No se modifican
asignaciones de equipos entre San Martín y Cerro Verde ni se activan registros desactivados.
El cambio no requiere migración de base de datos ni repetir la importación.

## Validación local

Desde `frontend`:

```powershell
npm.cmd test
node node_modules/eslint/bin/eslint.js modules/equipos/hooks.ts modules/equipos/equipos.service.ts modules/equipos/inventario.test.mjs "app/(espacios)/espacios/[codigo]/(app)/equipos/page.tsx"
npm.cmd run typecheck
```

- Pruebas: 14 aprobadas, 0 fallidas y 0 omitidas; 9 cubren inventario y 5 el almacenamiento offline existente.
- ESLint de los archivos afectados: aprobado.
- El chequeo completo de tipos encuentra validadores antiguos en `.next/types` que apuntan
  a rutas de otras ramas, ya inexistentes en esta versión. La comprobación separada de
  tipos del código fuente, excluyendo las carpetas de compilación locales, terminó con
  código 0, sin errores. Se utilizó una configuración temporal que extiende `frontend/tsconfig.json`,
  desactiva el modo incremental y excluye `node_modules`, `.next` y `.next-*`.
- La compilación en una copia aislada se detuvo por `EPERM` al crear una carpeta de tipos
  de Next.js. No se acredita una compilación de producción aprobada en este entorno.
- Las dependencias instaladas contienen Next.js 16.4.6; el archivo de bloqueo de `main`
  corresponde a 16.4.1. No se modificaron dependencias para este arreglo. CI debe instalar
  con el archivo de bloqueo y ejecutar sus validaciones en un entorno limpio.

Las pruebas de interfaz usan un harness con servicios simulados; no son E2E de producción.
Los totales 155, 82 y 112 usados en ellas son datos de prueba, no una consulta al inventario
actual de producción. No se ha ejecutado una carga, publicación ni consulta de datos de producción.

## Verificación después del despliegue

1. Entrar como usuario autorizado en `/espacios/SM/equipos`.
2. Pulsar «Todos los equipos». Comprobar el total del espacio y el texto «Mostrando … de …».
   «Vigente» puede seguir mostrando 82 si esa es la cantidad con calibración vigente.
3. Recorrer «Siguiente» y «Anterior»; comprobar que aparecen registros posteriores a los primeros 20.
4. Buscar una serie importada, quitar la búsqueda con «Ver todos» y comprobar que vuelve a la primera página.
5. Activar y desactivar un filtro de calibración después de cambiar de página; debe comenzar en la primera.
6. Con un filtro activo, descargar «Exportar todo» y «Exportar filtrados». Comparar las series
   con el inventario completo y con la consulta filtrada, respectivamente, sin incluir otros espacios.
7. Registrar el SHA desplegado, enlace del PR/revisión, ejecución de CI y capturas del listado
   y del Excel para la validación de QA. Estos resultados quedan pendientes hasta ejecutar el despliegue.
