# Equipos: inventario completo, filtros e importación

## Problema corregido

Las tarjetas de calibración cuentan equipos por estado; «82 Vigente» no significa
82 equipos en todo el inventario. Al seleccionar una tarjeta, el listado y la
exportación anterior se reducían a ese estado sin indicar claramente su alcance.
Además, el frontend recibía una página del API y descartaba el total y la
paginación, impidiendo recorrer todos los resultados.

## Comportamiento

- «Todos los equipos» muestra el total del espacio y quita todos los filtros.
- El listado indica el total de resultados y ofrece Anterior/Siguiente.
- «Exportar todo» descarga todos los equipos activos del espacio actual sin filtros
  ni límite a la página visible. «Exportar filtrados» mantiene los filtros y abarca
  todas sus páginas.
- Al importar, la lista y los contadores se refrescan incluso cuando todas las
  series fueron omitidas porque ya existían. Se limpian los filtros y se vuelve a
  la primera página. El resultado de la importación permanece visible.
- Una respuesta anterior ya superada no sustituye los resultados de una petición
  más reciente.

## San Martín y equipos existentes

El destino de la importación es el programa de la sesión/petición, no el nombre
del Excel. Para el owner, cargar desde `/espacios/SM/equipos` con el espacio San
Martín activo. Se conservan el middleware de programa y los filtros del backend;
no se cambió el aislamiento ni se ejecutaron modificaciones en producción.

«Omitidos: 112» significa que esas 112 series ya están registradas en el programa
consultado por el importador. No significa que el inventario total deba ser 112:
puede contener otros equipos anteriores. La importación no actualiza ni reactiva
equipos existentes. Los inactivos tampoco aparecen en el listado/exportación de
activos; no se deben reactivar automáticamente para hacer coincidir contadores.

## Verificación local

Desde `frontend`:

```powershell
node --test modules/equipos/inventario.test.mjs
npm.cmd run typecheck
npx.cmd eslint "app/(espacios)/espacios/[codigo]/(app)/equipos/page.tsx" modules/equipos/hooks.ts modules/equipos/equipos.service.ts modules/equipos/inventario.test.mjs
```

Las pruebas usan los métodos y componentes reales con respuestas y entorno de
navegador simulados. Cubren envío de página/límite, alcance de exportación,
metadatos de paginación, respuestas fuera de orden, total frente a tarjeta
filtrada, navegación de páginas y reimportación con 0 creados/112 omitidos.
No constituyen una ejecución de QA o de CI ni una validación contra producción.

Para comprobar tras desplegar: abrir Equipos de SM, seleccionar Vigente, descargar
ambas exportaciones y comparar su alcance; volver a Todos, recorrer las páginas y
buscar una serie sin certificado. Reimportar un archivo ya cargado debe conservar
su resultado en el modal y refrescar el listado completo sin duplicados.
