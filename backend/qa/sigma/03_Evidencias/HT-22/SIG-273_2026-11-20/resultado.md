# Verificación integrada de HT-22 · SIG-273

La ejecución del 20 de noviembre de 2026 se hizo en PostgreSQL 18.4 desechable, con el esquema generado por `npm run db:migrate`, dos organizaciones sintéticas y la aplicación conectada como `sigma_app` bajo RLS. Se comprobó la revisión `98f036fe` más los cambios locales de SIG-273 y HU-39.

| Criterio | Evidencia |
| --- | --- |
| CA-1 · Recorrer todas las rutas registradas | **432 de 432** rutas, sin rutas fuera del inventario. Se sembraron datos en **75 de 75** tablas con `tenant_id` para ambas organizaciones. |
| CA-2 · Fallar al detectar acceso cruzado | **461 intentos** con RLS, 241 de lectura y 220 de escritura, con **0 fugas detectadas** y salida **0**. La primera corrida devolvió **1** al detectar una diferencia en un PDF. Corregida la lectura del archivo en el verificador, el reporte dejó de disparar ese resultado. La prueba con el rol propietario devolvió **2** antes de ejecutar la suite por falta de RLS efectiva. |
| CA-3 · Ejecutar en cada PR | El [flujo de GitHub Actions](../../../../../../.github/workflows/aislamiento-tenants.yml) usa `pull_request` sin filtros de ruta. El paso de la suite propaga su código de salida y los reportes se adjuntan incluso cuando falla. El flujo se validó localmente y queda pendiente observar la primera corrida de un PR en GitHub. |

## Reprueba del modo híbrido

El cambio de modo híbrido valida que la cuenta pertenezca a la organización activa antes de consultarla o actualizarla. La petición de otro espacio devolvió **404**, igual que el control inexistente. El control con el usuario propio devolvió **200**. La suite registró **AISLADO**.

## Alcance observado

Los 432 endpoints recibieron peticiones. En 253 se obtuvo un código 2xx con los datos propios y en 177 apareció su marcador. Cinco intentos devolvieron HTTP 500 tanto con datos cruzados como con el control inexistente. Esos casos constan en la matriz y no aportan un control positivo de aislamiento.

La comprobación de superficie pública y del guard de proyectos pasó **17 de 17** pruebas. La consulta de integridad de HU-31 quedó registrada entre los endpoints públicos de solo lectura.

- [Resumen de la ejecución](resumen.json)
- [Matriz por ruta e intento](intentos.csv)
