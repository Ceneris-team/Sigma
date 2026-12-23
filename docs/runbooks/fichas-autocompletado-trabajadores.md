# Autocompletado de trabajadores en fichas de campo

Fecha: 15/12/2026. Corrección para publicar junto con el cambio de calibración
informativa de equipos, sin migraciones ni cambios de credenciales.

## Problema corregido

El buscador comparaba literalmente «apellidos nombres», de modo que escribir
«Luis Gonzales» no encontraba «Gonzales Luis». En las plantillas SAP también
se comparaba la consulta completa contra una sola palabra, fallando las búsquedas
con nombre y apellido juntos.

Además, el buscador compartido dependía del personal guardado por la precarga
de equipos y trabajadores. Si fallaba el catálogo de equipos se descartaba
también la respuesta correcta del personal. Una carga tardía tampoco era una
fuente de datos propia del buscador.

## Comportamiento final

- Buscar desde «Nombre del trabajador o DNI» por nombre, apellidos o DNI.
- Aceptar «Luis Gonzales» o «Gonzales Luis», espacios adicionales, tildes y mayúsculas.
- Mostrar la lista del personal permitido del proyecto, con DNI, puesto y área.
- Al seleccionar un trabajador, entregar esos datos a los campos del formulario.
- Al editar otra vez el nombre, limpiar la identidad y los datos del trabajador anterior.
- Cargar el personal directamente, sin depender de que los equipos estén disponibles.
- Mostrar un aviso de carga, de ausencia de resultados o del error real de la API.
- Conservar el personal guardado cuando falla la conexión; no usarlo para ocultar un 403.
- Descartar respuestas de un proyecto que se dejó de consultar.
- Mantener la búsqueda por prefijo de código SAP en las plantillas que lo utilizan.

La corrección se aplica a los dos buscadores compartidos por las fichas que evalúan
trabajadores. No agrega trabajadores a fichas ambientales que no tienen ese campo.
San Martín comparte ahora su padrón activo entre todos sus proyectos, conservando
los permisos existentes y el aislamiento de otros espacios. Ver
`fichas-personal-compartido-san-martin.md` para la ampliación del backend.

## Pruebas y comprobaciones

Desde `frontend`:

```powershell
npm.cmd test
node node_modules/eslint/bin/eslint.js "app/(espacios)/espacios/[codigo]/(app)/campo/components/NombreTrabajadorBuscador.tsx" "app/(espacios)/espacios/[codigo]/(app)/campo/components/useTrabajadoresProyecto.ts" components/cerro-verde/PersonalSapCampos.tsx modules/monitoreo/trabajadores-campo.test.mjs
```

Las nueve pruebas nuevas verifican nombres en ambos órdenes, payload con DNI,
puesto y área, carga tardía, cambio de proyecto, uso sin red, rechazo por permisos,
precargas con fallos parciales y selección en plantillas SAP.

Suite completa de frontend: 28/28 aprobadas, 0 fallidas y 0 omitidas, incluida
la regresión del inventario y la selección de equipos por calibración.

Se usan datos sintéticos y servicios simulados, no una sesión de producción.
ESLint de los buscadores y del nuevo test aprobado. Los tipos del código fuente
pasaron mediante una configuración temporal que extiende `frontend/tsconfig.json`
y excluye `.next` y `.next-*` por validadores antiguos de otras ramas.
El build de frontend y el retest en producción siguen pendientes del despliegue.

## Retest en San Martín

1. Elegir un proyecto de San Martín y un trabajador activo registrado en el padrón SM.
2. En Dosimetría, Gases u otra ficha con trabajador evaluado, escribir nombre y apellido.
3. Comprobar que aparece la lista y elegir la persona correcta por su DNI.
4. Verificar nombre, DNI, puesto y área; guardar la ficha.
5. Cambiar el nombre: no deben quedar DNI, puesto ni área de la persona anterior.
6. Cambiar de proyecto y comprobar que no se ofrecen resultados de la consulta anterior.
7. Adjuntar capturas reales, SHA desplegado y ejecución de CI al ticket correspondiente.

Los campos se completan con la información registrada. Si puesto o área están vacíos
en el catálogo, siguen vacíos. En SM no hace falta asignar al trabajador a cada
proyecto; debe pertenecer al padrón activo de San Martín.
