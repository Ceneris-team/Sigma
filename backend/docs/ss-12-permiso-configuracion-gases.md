# SS-12 — HU-02: permiso para editar umbrales y justificaciones

Fecha: 2026-11-27. Rama de trabajo: `jos_cambios`.
Alcance: desarrollo. La validación y aceptación de QA corresponden a otro integrante.

## Permiso y control de acceso

El permiso existente es `campo:gases_configurar`. Está incluido en:

- `src/db/rbac-catalogo.ts`: catálogo RBAC y asignación a los roles base
  administrador y líder de proyecto.
- `drizzle/0109_permiso_gases_configurar.sql`: creación idempotente y
  conservación de asignaciones del permiso anterior `umbrales_editar`.
- `src/db/migraciones.ts`: migración incorporada a la cadena de instalación.

No se crea otro permiso equivalente ni otra migración. La asignación efectiva
continúa bajo el RBAC del tenant; no se concede acceso únicamente por mostrar
un botón o por disponer del permiso de consulta.

El controlador de Análisis de datos usa `JwtAuthGuard` y `PermisosGuard`.
Los siguientes endpoints tienen `@RequierePermiso('campo', 'gases_configurar')`:

| Método y ruta, bajo `/monitoreo/analisis-datos` | Operación |
|---|---|
| `PUT /umbrales/:gas` | Guardar los límites vigentes del gas |
| `PUT /justificaciones` | Guardar o retirar la justificación de una hora |
| `PUT /alarmas/justificaciones` | Guardar o retirar la justificación de una alarma |

La retirada usa texto vacío y pasa por los mismos endpoints protegidos.
Un usuario autenticado sin el permiso recibe 403 antes de entrar al servicio.
El acceso del owner conserva la política global de superusuario de la plataforma;
esta historia no añade excepciones por nombre de usuario o de cliente.

El frontend existente usa `usePuedeConfigurarGases` para limitar la edición de
umbrales y justificaciones. La protección efectiva sigue estando en el backend.

## Refuerzo de auditoría implementado

`AnalisisDatosUmbrales.guardarUmbral` ahora exige un identificador de usuario
no vacío antes de resolver el programa o abrir una transacción. Una llamada
sin autor recibe 401; no puede dejar una modificación con auditoría anónima.
El identificador procede de la sesión en el controlador, no del DTO de umbrales.

Cada alta o cambio efectivo conserva la transacción existente:

1. Lectura del umbral con bloqueo `FOR UPDATE`.
2. Guardado de los límites vigentes.
3. Inserción de `gas_umbral.actualizar` en `auditoria_acciones`, con autor,
   valores anteriores y nuevos, programa, gas e IP cuando esté disponible.
4. Confirmación conjunta: si falla la auditoría, se revierte el cambio.

La fecha se obtiene de `auditoria_acciones.created_at`, obligatoria y con
`DEFAULT now()` en PostgreSQL. No se acepta una fecha de auditoría enviada
por el navegador. Un guardado sin cambios no produce un evento ficticio.

Los historiales de un gas y de Configuración devuelven `usuarioId`, junto a
`usuario` y `fecha`, desde la referencia de auditoría. Se conserva el formato
existente de los snapshots `datos_antes` y `datos_despues`. Los eventos históricos
sin referencia de usuario continúan devolviendo `null`; no se inventa un autor.

El contrato declara `usuarioId` opcional para mantener compatibilidad con
consumidores y respuestas anteriores. Los campos de usuario, fecha y diferencias
existentes se mantienen. Los límites importados del equipo no se convierten en
límites manuales ni se vuelven editables mediante esta operación.

## Archivos modificados

- `src/modules/analisis-gases/umbrales/analisis-datos-umbrales.ts`: autor
  obligatorio y lectura del identificador en historiales.
- `src/modules/analisis-gases/analisis-datos.contrato.ts`: campo aditivo
  `CambioUmbral.usuarioId`.

Se reutilizan el permiso, sus guards, los endpoints y las migraciones de auditoría
existentes. No se cambian asignaciones de usuarios ni datos productivos.

## Entrega de desarrollo

No se agregan ni modifican suites de QA ni se registra una aprobación formal.

Resultados locales del 27/11/2026: `npm run typecheck` correcto en backend y
frontend; ESLint correcto en los dos archivos TypeScript modificados; bloqueo
de llamadas sin autor comprobado antes de acceder a persistencia. No se abrió
una conexión a la base de datos durante esas comprobaciones.

## Comprobación de desarrollo del checklist de HU-02

Ejecutada el 27/11/2026 a las 11:48 (Perú). Se utilizó una instancia temporal
independiente de PostgreSQL 18.4, con tablas creadas desde las migraciones reales
y datos sintéticos. Se ejecutaron el guard, los metadatos del controlador y los
servicios reales en el proceso de Node; no se sustituyó la persistencia por un mock.
Se usó el modo single-user y un adaptador temporal al ORM porque las conexiones
TCP locales devolvían `EACCES`. No se conectó a la base productiva.

| Caso | Resultado esperado | Resultado observado | Veredicto local |
|---|---|---|---|
| RBAC | Existe un único `campo:gases_configurar`; migración repetible | Dos ejecuciones de `0109` conservaron un único permiso y las asignaciones de administrador y líder; lector sin asignación | Pasa |
| Editar umbral con permiso | Guardar y recuperar el cambio | TWA pasó de 10 a 5; historial devolvió identificador, nombre y fecha del autor | Pasa |
| Justificación horaria con permiso | Crear y reemplazar texto | Una fila con el texto editado y `creado_por` del usuario | Pasa |
| Justificación de alarma con permiso | Crear y reemplazar texto de una alarma existente | Una lectura sintética generó una alarma alta real; se guardaron ambos textos sucesivos | Pasa |
| Sin permiso | Rechazar la edición y mantener los datos | El guard lanzó 403 en cinco intentos: umbral, edición/borrado horario y edición/borrado de alarma; comparación completa de las tres tablas y auditoría sin diferencias | Pasa |
| Cada cambio auditado | Autor y fecha por modificación; sin evento extra si no cambia | Dos cambios produjeron dos eventos con usuario y fecha válidos; repetir el último valor no añadió evento | Pasa |
| Error en auditoría | Revertir también el umbral | Una restricción temporal rechazó el INSERT de auditoría; TWA conservó el valor 6 | Pasa |
| Autor ausente | Rechazar antes de modificar datos | 401 y comparación completa de persistencia sin diferencias | Pasa |

Las cifras de umbrales de estas pruebas son fixtures y no referencias normativas.
El usuario autorizado tenía solamente `campo:gases_configurar`; el lector tenía
solamente `campo:fichas_revisar`, para comprobar que consultar no habilita editar.
La fecha de los eventos se contrastó con el reloj de ejecución; los snapshots
de auditoría conservaron los valores anteriores y posteriores.

Resultado de desarrollo: 8/8 comprobaciones satisfactorias, sin defectos observados
en ese alcance. No se ejecutó HTTP, autenticación JWT completa, navegador ni RLS
del despliegue. Esta evidencia no reemplaza la validación funcional de QA en su
entorno. El responsable de QA debe adjuntar sus evidencias, vincular los defectos
que encuentre y registrar el veredicto general en la subtarea. La aprobación
de QA/PO, revisión de PR y ejecución verde en CI siguen pendientes.
