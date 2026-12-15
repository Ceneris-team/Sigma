# Inventario compartido entre proyectos de San Martín

Fecha: 15/12/2026. Amplía el fix `fc07bac3` para Shougang y todos los demás
proyectos del espacio `SM`.

## Resultado

- Las consultas de equipos de las fichas devuelven todo el inventario activo de SM,
  aunque el equipo no esté asignado al proyecto seleccionado.
- La lista incluye todos los estados de operatividad y calibración. Ambos estados
  permanecen visibles y no se alteran los datos del inventario ni sus certificados.
- No hay tope de 100 registros en el catálogo compartido de SM.
- El filtro por tipo de instrumento sigue aplicándose en cada ficha.
- Dosimetría puede generar la ficha con un equipo propio de SM sin asignación previa.
- Radiación UV aplica la misma regla y conserva su filtro de instrumentos UV.
- Los equipos desactivados y los pertenecientes a otros espacios no se incluyen.
- CV y los demás espacios conservan sus reglas de asignación y operatividad.
- El campo se llama «Nombre del trabajador o DNI»: buscar por cualquiera de los
  dos datos muestra las coincidencias y seleccionarlas completa DNI, puesto y área.

Compartir el inventario en las fichas no crea asignaciones logísticas ni modifica
la ubicación física de los equipos. La selección guarda la referencia al equipo.
El catálogo de trabajadores mantiene sus permisos. La ampliación posterior
`fichas-personal-compartido-san-martin.md` comparte también el padrón activo de SM
entre sus proyectos, sin exigir asignaciones individuales.

## Validación local

Desde `backend`:

```powershell
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/monitoreo/equipos-campo-espacio.spec.ts src/modules/equipos/equipos-calibracion-campo.spec.ts src/modules/equipos/equipos.service.spec.ts src/modules/equipos/equipos.service.hu04.spec.ts --reporters=default --silent
npm.cmd run build
```

Desde `frontend`:

```powershell
npm.cmd test
```

Resultados: 44/44 pruebas de backend, 30/30 de frontend y compilación de backend
aprobadas. Las pruebas usan datos sintéticos y una base simulada con predicados SQL
compilados por Drizzle; no son ejecuciones sobre PostgreSQL de producción.
Cubren Shougang y otro proyecto SM con el mismo inventario, más de 100 equipos,
estados pendientes de revisión, aislamiento de CV, ausencia de contexto, generación
en Dosimetría y búsqueda de trabajadores por DNI.

Los tipos del código fuente del frontend pasaron con una configuración temporal
que excluye los validadores locales antiguos de `.next` y `.next-*`. El build del
frontend y el retest en producción deben confirmarse al publicar.

## Comprobación después del despliegue

1. En SM, abrir una ficha de Shougang y seleccionar el tipo de instrumento requerido.
2. Comprobar que aparece un equipo de SM que no tenga asignación a Shougang.
3. Repetir en otro proyecto SM: con el mismo tipo deben aparecer las mismas series.
4. Seleccionar un equipo sin certificado o pendiente de revisión y verificar que
   se conserva el estado mostrado. Guardar y generar una ficha de Dosimetría.
5. Confirmar que no aparece un equipo registrado únicamente en CV.
6. Escribir nombre/apellidos o DNI en «Nombre del trabajador o DNI», elegir una
   coincidencia del proyecto y revisar DNI, puesto y área.
7. Adjuntar SHA desplegado, ejecución de CI y capturas reales del retest.

Este cambio requiere recompilar backend y frontend. No requiere migraciones,
volver a importar el Excel ni ejecutar actualizaciones masivas en la base.
