# Personal compartido entre proyectos de San Martín

Fecha: 15/12/2026. Corrige la restricción por asignación individual que todavía
impedía encontrar trabajadores de SM desde Shougang y otros proyectos del espacio.

## Regla final

Todos los proyectos del espacio `SM` consultan el mismo padrón de personal activo
registrado en San Martín (`personal.programa_origen_id` del espacio actual).
La asignación a un proyecto puntual deja de ser un requisito para seleccionar,
autocompletar o guardar al trabajador evaluado en una ficha de SM.

La regla se aplica al listado para buscar por nombre o DNI, a la búsqueda por DNI
exacto o prefijo, a los 12 servicios de precarga de trabajadores y a la validación
compartida de guardado de fichas. Incluye al personal activo registrado como
monitorista: compartir el padrón no cambia los permisos del usuario que consulta.

Se mantienen:

- Autenticación, autorización y acceso al proyecto del espacio actual.
- Exclusión de trabajadores de Cerro Verde, Minsur y otros espacios.
- Exclusión del personal inactivo y rechazo de IDs ajenos al guardar.
- Validación de ausencias para la fecha de campo.
- Los datos reales de DNI, nombre, puesto y área registrados en el padrón.
- Las reglas de los demás espacios, sin ampliar sus catálogos a personal de SM.

No se reasignan trabajadores, no se cambian sus estados ni se crean personas.
Si un trabajador carece de puesto o área en el padrón, esos datos siguen vacíos.
El indicador de asignación que algunas precargas devuelven conserva su valor
logístico real; no se transforma en una asignación ficticia.

## Verificación local

```powershell
cd backend
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/monitoreo/personal-compartido-campo.spec.ts src/modules/monitoreo/equipos-campo-espacio.spec.ts src/modules/equipos/equipos-calibracion-campo.spec.ts src/modules/equipos/equipos.service.spec.ts src/modules/equipos/equipos.service.hu04.spec.ts --reporters=default --silent
npm.cmd run typecheck
npm.cmd run build
```

Resultado local: 79/79 pruebas aprobadas, sin omisiones; tipos y compilación de
backend aprobados. Las 35 pruebas nuevas cubren padrón compartido entre dos
proyectos de SM, consulta por DNI y prefijo, igualdad de DNI entre SM y CV,
aislamiento frente a CV/Minsur, personas inactivas, proyecto ajeno, guardado sin
asignación, ausencias y precarga de las 12 familias de fichas.

Los casos usan datos sintéticos y una base simulada que evalúa los predicados
relevantes de las consultas Drizzle. No acreditan una ejecución sobre PostgreSQL
de producción ni una aprobación de QA. Adjuntar el run de CI y el retest reales
después de publicar el commit.

## Despliegue y retest

Este arreglo modifica el backend. Tras subir su commit a `main`, aplicar únicamente
ese SHA en el servidor, compilar `backend` y reiniciar `sigma-backend`. No requiere
migraciones, importación de personal ni reinstalar dependencias. La interfaz de
búsqueda por nombre/DNI corresponde a los fixes anteriores ya publicados.

1. Entrar al espacio San Martín y abrir una ficha de Shougang.
2. Buscar por nombre a un trabajador activo del padrón SM que no esté asignado a Shougang.
3. Elegirlo y comprobar DNI, puesto y área; repetir buscando directamente su DNI.
4. Abrir otro proyecto SM y confirmar que encuentra a la misma persona.
5. Guardar un borrador de prueba y comprobar que no se rechaza por falta de asignación.
6. Comprobar que un trabajador registrado solo en CV o Minsur no aparece ni puede
   introducirse por ID en una ficha SM. El personal inactivo tampoco debe aparecer.
7. Adjuntar el SHA desplegado, resultados de CI y capturas reales del retest.
