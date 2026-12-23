# SS-307 y SS-308 · Consulta de gases y menú móvil

La migración `0151_ss307_consulta_gases.sql` añade `campo:gases_consultar`
al rol base Monitorista. Las rutas de lectura usadas por Panel y Jornadas
aceptan ese permiso o el permiso de revisión que ya usaban los supervisores.
La sesión determina el espacio de las consultas. El módulo debe estar
habilitado y las restricciones de visibilidad configuradas por espacio
siguen vigentes. Los perfiles personalizados conservan sus permisos.

La consulta incluye los avisos de cobertura y cadencia de la misma serie que
ve el supervisor. Las escrituras y la configuración siguen exigiendo sus
permisos actuales. La concesión a `solo_lectura` queda pendiente de Producto.

En pantallas inferiores a 1024 px, abre el menú de módulos con el botón de
la cabecera. El botón de cierre y Escape cierran el menú. En escritorio
se mantiene la barra lateral fija de 250 px.

## Reprueba

1. Inicia sesión como monitorista en un espacio con gases habilitado y datos
   de una jornada con cobertura o cadencia insuficiente. Abre Panel y Jornadas
   y compara los avisos con la misma selección bajo una sesión de supervisor.
2. Como monitorista, comprueba que la configuración y la edición de umbrales
   devuelvan 403 y que las consultas sigan usando el espacio de la sesión si
   se envía el código de otro espacio.
3. A 375 px, abre el Panel como supervisor. Comprueba que se pueda leer
   el aviso entero y que el documento tenga el mismo ancho que la pantalla.
   Abre y cierra el menú. Repite a 1440 px y verifica la barra lateral fija.

Con la cadena de migraciones aplicada a PostgreSQL de pruebas, ejecuta desde
`backend`:

```powershell
npx jest --runInBand --runTestsByPath src/modules/analisis-gases/analisis-datos-ss19-sql.integration.spec.ts src/modules/analisis-gases/qa-ht03-acceso-espacio.spec.ts src/modules/analisis-gases/qa-cp-ejecucion.spec.ts src/modules/analisis-gases/qa-cp-configuracion.spec.ts src/modules/roles-tenant/rol-tenant-permisos.guard.spec.ts
```

En PostgreSQL local pasaron 211 pruebas. En Edge se comprobó el Panel como
supervisor a 375 y 1440 px, y Panel y Jornadas como monitorista a 375 px.
La jornada de prueba tenía 120 minutos de cobertura y una lectura cada
5 minutos, con un máximo configurado de 2. Se reprodujeron ambos avisos.
