# SS-12 / HU-02 — corrección de ronda 1

Fecha: 01/12/2026. Referencia: QA SS-250, commit evaluado por QA `d5a41f8e`.

## DEF-36 — permiso duplicado

Se retira `umbrales_editar` de la siembra RBAC. La nueva migración
`0147_ss12_retirar_permiso_umbrales_editar.sql` conserva las concesiones
globales antes de borrar el permiso obsoleto y sus asignaciones. En roles
propios del espacio sustituye la clave antigua por `campo:gases_configurar`,
elimina duplicados y aumenta su versión. El panel de roles, alimentado desde
la tabla de permisos, deja de ofrecer la clave retirada al aplicar la migración.
Las migraciones históricas 0106/0109 se conservan; la nueva corrección se ejecuta
después. No se restaura el alias mediante un down: una reversión requiere revisar
la compatibilidad con el backend anterior.

## DEF-37 — llamadas de pruebas sin autor

Se pasan autores de fixture en `qa-cp-jornada`, `qa-cp-registro` y
`analisis-datos-simulacion.integration`. En las dos primeras se crean rol y usuario
dentro de la transacción que se revierte al terminar cada caso; simulación
reutiliza su usuario existente. Son 13 puntos de llamada, varios compartidos
entre casos parametrizados. Se conservan las aserciones funcionales originales.
El servicio sigue rechazando guardados sin autor: no se retira el control 401.

Se añaden pruebas de regresión del catálogo, bloqueo sin autor y migración SQL
real en `analisis-datos-permiso-unico.spec.ts`. La prueba SQL usa tablas temporales
y rollback. Se habilita el workflow `analisis-datos.yml` también para push a
`develop`; los pull requests ya lo activaban.

## Comprobaciones locales

- Migración real ejecutada dos veces en PostgreSQL 18 temporal sin red: retiro
  del alias, conservación de concesiones, sustitución en roles tenant, ausencia
  de cambios al lector e idempotencia satisfactorios.
- Suites de normas, valores y partes sin SQL de simulación: 30 pruebas aprobadas.
  Las 85 pruebas que requieren conexión fueron omitidas explícitamente; no se
  presentan como aprobadas.
- Typecheck del backend aprobado.
- Cuatro pruebas nuevas sin conexión aprobadas; la prueba SQL de Jest queda
  omitida localmente y la migración se verificó separadamente en PostgreSQL temporal.
- Cadena de 158 migraciones válida. Lint del nuevo archivo de regresión aprobado;
  el lint de las suites antiguas detecta además usos de `any` y `require` previos
  fuera de los cambios de autor. No se presenta el lint global como aprobado.

La conexión local devuelve `EACCES`. Queda pendiente la ejecución completa de las
17 regresiones reportadas y los cuatro fallos previos en la base de CI. No se
afirma aprobación de CI ni cierre de los defectos por QA.

## Observaciones y publicación

OBS-187: no se añade auditoría de justificaciones en esta corrección.
OBS-188 y OBS-189: se mantienen los permisos actuales de historial y seguridad;
requieren decisión del PO y no bloqueaban esta ronda según el informe.

OBS-190: entregar mediante PR con clave SS-12 y revisión de otro integrante.
La actualización de `develop` se intentó y fue rechazada por permisos sobre
`.git/FETCH_HEAD`. Esta corrección parte del develop local; no se afirma que
incluya los últimos commits remotos. Tampoco se creó ni publicó un commit.

Antes de reverificar: actualizar e integrar el remoto, publicar mediante PR,
aplicar `npm.cmd run db:migrate` en pruebas y renovar la sesión de los usuarios
con permisos antiguos. Adjuntar el PR y la ejecución de CI a SS-250.
