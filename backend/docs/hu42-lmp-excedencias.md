# HU-42 / SIG-148 — LMP, alertas y reporte de excedencias

Entrega local del 24/11/2026. Subtareas SIG-658, SIG-659 y SIG-660; evidencia para SIG-661.
Base revisada: e3fc68cf más los cambios locales de HU-40. El informe QA del 20/11/2026 describe una versión anterior sin esta funcionalidad.

**Decisión confirmada por el usuario:** catálogo editable, sin valores normativos precargados. La migración no incorpora valores ni atribuye a una norma real los datos ficticios de las pruebas.

## Alcance por subtarea

| Subtarea | Entrega |
| --- | --- |
| SIG-658 | Catálogo global con código, versión, agente, parámetro, campo del resultado, unidad, comparador, valor y fuente. El owner publica versiones; el cliente selecciona la norma de su agente y configura un límite igual o más estricto. |
| SIG-659 | Evaluación en aprobarFicha, dentro de la transacción de aprobación e historial. Se guarda la evaluación y se registra el evento ficha_excedencia en el outbox de HU-40 cuando algún parámetro incumple. Un fallo revierte toda la aprobación. |
| SIG-660 | Endpoint de reporte y pantalla Campo → Límites y excedencias. Filtros por agente, proyecto, fecha y estado, con paginación de 50 resultados. |
| SIG-661 | Pruebas locales disponibles. No se cambió Jira ni se declara reaprobación de QA. |

El enlace del menú se muestra al owner/administrador cuando Campo está habilitado. El API también comprueba el módulo y el espacio. Los perfiles con permiso campo:fichas_revisar pueden consultar catálogo, configuración y reporte; la configuración se reserva a administrador/owner y la publicación global al owner.

## Modelo y reglas

- **lmp_normas_globales:** compartida, solo lectura para el rol de aplicación. Código, versión, parámetros y valores publicados son inmutables en PostgreSQL. Retirar una versión impide nuevas selecciones; no borra evaluaciones ni desactiva configuraciones existentes.
- **lmp_configuraciones:** por tenant y agente, con un límite por campo de resultado. Para máximos, el cliente puede usar un valor menor o igual al global; para mínimos, uno mayor o igual. El cambio queda auditado.
- **lmp_evaluaciones:** una copia por aprobación y configuración del resultado comparado, límite, fuente, versión, unidad y criterio. Las claves compuestas impiden asociar evaluaciones a fichas, historiales o configuraciones de otro tenant. El rol de aplicación no puede modificar evaluaciones ya guardadas.

Se admiten valorTwa, valorMax, valorMin, valorPico o un campo escalar explícito datosAgente.nombreDelCampo. No se infiere una métrica alternativa, se ejecutan fórmulas ni se convierten unidades. La clave normativa del agente debe coincidir con la del agente del espacio.

Los números deben ser finitos, con hasta ocho decimales. El modelo admite valores negativos para parámetros físicos cuya fuente normativa los requiera; no asigna por sí mismo validez normativa a ningún valor ingresado.

| Situación | Evaluación |
| --- | --- |
| Resultado mayor que un máximo | excedido |
| Resultado menor que un mínimo | excedido |
| Resultado igual al límite | conforme |
| Cero numérico válido | Se compara normalmente |
| Resultado ausente, ND, texto, fórmula o valor no finito | sin_resultado |
| Unidad diferente a la declarada por la norma | unidad_incompatible |

Los dos últimos estados no generan falsas alertas y pueden consultarse en el reporte. La interfaz muestra los agentes que aún no tienen un límite activo. Un agente sin configuración activa conserva su flujo de aprobación y no genera evaluaciones normativas.

La nueva evaluación utiliza el resultado y la norma configurados, no confía en el indicador supera_limite recibido en la ficha. Los campos de límite y resaltado de los formularios/PDF previos siguen siendo del flujo existente; el reporte de HU-42 es la referencia de estas evaluaciones normativas.

## Aprobación y alertas

La transición a estado aprobada y su historial, las evaluaciones y el evento de excedencia se confirman juntos. La combinación aprobación/configuración es única; se genera un solo evento de excedencia por aprobación aunque incumplan varios parámetros. Una segunda aprobación de una ficha ya aprobada se rechaza.

HU-40 incorpora «Excedencia de LMP al aprobar» en configuración, preferencias, correo y push. El administrador define destinatarios y canales, y se respetan las preferencias personales. La regla inicial incluye al autor por push; puede modificarse o desactivarse. Una alerta de aprobación general y una de excedencia son eventos independientes.

Las evaluaciones no se recalculan al cambiar los límites. El reporte usa la copia registrada al aprobar y muestra fichas actualmente aprobadas. No se crean retrospectivamente evaluaciones para aprobaciones anteriores a la configuración. Si una ficha deja de estar aprobada, su evaluación histórica permanece almacenada y se excluye del reporte actual.

## API

Todas las rutas requieren sesión y el módulo Campo habilitado en un espacio.

| Método | Ruta | Acceso |
| --- | --- | --- |
| GET | /lmp/normas | campo:fichas_revisar |
| POST | /lmp/normas | owner |
| PATCH | /lmp/normas/:id | owner; solo activo |
| GET | /lmp/configuracion | campo:fichas_revisar |
| PUT | /lmp/agentes/:id | administrador/owner del espacio |
| GET | /lmp/reporte | campo:fichas_revisar |

POST de norma: codigo, version, agenteClave, parametro, campo, unidad, comparador (maximo/minimo), valor y fuente.
PUT por agente: normaId, valor y activo.

El reporte admite agenteId, proyectoId, desde/hasta (YYYY-MM-DD), pagina y estado (excedido por defecto; conforme, sin_resultado, unidad_incompatible o todos). Devuelve filas, pagina y hayMas. Rechaza identificadores, fechas, rangos y páginas inválidos.

## Verificación ejecutada

Desde backend:

```powershell
npm run test:hu42
npm run test:hu40
npx jest --runInBand --runTestsByPath src/modules/lmp/lmp.spec.ts src/modules/notificaciones-organizacion/notificaciones.spec.ts src/modules/roles-tenant/rol-tenant-permisos.guard.spec.ts src/modules/auth/endpoints-publicos.spec.ts
npm run typecheck
npm run db:verificar-migraciones
```

- **52 pruebas aprobadas** en cuatro suites de lógica, entradas, plantillas, permisos y superficie pública.
- **1 prueba integrada HU-42 aprobada**, con numerosas comprobaciones HTTP/SQL: catálogo inicialmente vacío, permisos del owner y administrador, fuentes/versiones, límites más estrictos, dos tenants con distintos umbrales, igualdad, resultado ausente, unidad incompatible, alerta solo después de aprobar y entrega por HU-40.
- La integración también comprueba lectura sin tenant vacía, imposibilidad de cruzar una configuración de otro tenant por SQL, inmutabilidad de la norma, prohibición de editar evaluaciones, conservación de la versión usada y rollback de ficha/historial/evaluación cuando falla el outbox.
- **1 prueba integrada HU-40 aprobada** como regresión del flujo de notificaciones con el nuevo evento.
- Typecheck de backend y frontend aprobado; **157 migraciones** verificadas.
- Proveedores de correo/push simulados. No se enviaron mensajes reales.

Los comandos de integración crean únicamente sus bases locales desechables sigma_hu42_test y sigma_hu40_test, usan un rol sin superusuario ni BYPASSRLS, y eliminan las bases y credenciales temporales al terminar. Rechazan bases de ese nombre ya existentes. El esquema de negocio de DATABASE_URL no se migra ni se modifica. Preparan los roles estándar de RLS en el servidor local, sin cambiar contraseñas de aplicación.

La identidad de sesión está sustituida en estas pruebas; se ejecutan los guards de permisos y el RLS reales. No se probaron el inicio de sesión completo, Playwright, la regresión completa, Redis/BullMQ real ni proveedores externos.

## Despliegue y estado

Aplicar la cadena de migraciones, incluida **0146_lmp_excedencias.sql**, antes de arrancar la versión nueva. La migración está incluida en el registro, el bootstrap de migraciones, la preparación del esquema de CI y el flujo de organizaciones/tenant. No se aplicó a datos de negocio desde esta sesión.

Cargar las fuentes y valores aprobados desde la pantalla del owner y configurar los límites del cliente. Configurar el evento de excedencia y los transportes de HU-40. Los valores de las pruebas son ficticios y no se trasladan al catálogo del producto.

Los cambios de HU-42 y la revisión previa de HU-40 permanecen locales. No hay commit ni subida nuevos desde esta ejecución.

