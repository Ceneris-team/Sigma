# Notificaciones de la organización

El administrador configura las alertas en **Administración → Notificaciones**. Para cada evento elige los destinatarios, los canales y el texto de cada plantilla. En fichas también puede incluir al autor. Cada miembro puede habilitar o deshabilitar los canales de cada alerta desde **Mis notificaciones**. El historial de administración muestra los últimos 100 envíos de su organización.

Las plantillas admiten texto plano y las variables `{{organizacion}}`, `{{referencia}}` y `{{fecha}}` según el evento. Las alertas de fichas se registran al guardar la observación o aprobación. Por defecto, el autor sigue siendo el destinatario push de las fichas observadas. El resto de alertas se activa en el panel. Calibraciones se revisa a las 07:00 de Lima y avisa una vez por equipo y fecha de vencimiento dentro de los siguientes 30 días, incluido el día del vencimiento. Si el detector y el inventario registran la misma serie, se usa la fecha del catálogo de detectores.

## Configuración de servicios

- Correo usa `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASS`.
- Push usa Firebase HTTP v1 con `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` y `FCM_PRIVATE_KEY`. Asigna a la cuenta de servicio permisos de envío en el proyecto. Se usan dispositivos registrados en `/push-tokens`. [Documentación de Firebase](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- Los eventos y los envíos pendientes se guardan en PostgreSQL. La cola HT-34 dispara el despacho por organización. «Aceptado» indica que el proveedor recibió el mensaje. Si el proceso se interrumpe durante el envío, el intento queda «Sin confirmar» y evita un reenvío automático que podría duplicarlo.

## Eventos externos

Cada receptor usa su propia clave de al menos 32 caracteres en `Authorization: Bearer <clave>`. En producción las claves se guardan en el secreto del backend. Se requiere HTTPS para el tráfico de integraciones.

| Método y ruta | Clave | Cuerpo |
| --- | --- | --- |
| `POST /notificaciones-organizacion/integracion/emo` | `NOTIFICACIONES_EMO_SECRET` | `{"tenantId":"<UUID de la organización>","eventoId":"<UUID estable del aviso>","fecha":"2026-12-01"}` |
| `POST /notificaciones-organizacion/integracion/rebote` | `NOTIFICACIONES_REBOTE_SECRET` | `{"envioId":"<UUID del envío>"}` |

La plataforma de EMO envía el vencimiento y un identificador opaco. El aviso por defecto solo comunica la fecha. Para registrar un rebote posterior a la aceptación SMTP, el adaptador de correo debe verificar el evento de su proveedor y recuperar el UUID de la cabecera `X-Sigma-Notificacion` o del `Message-ID` con formato `sigma-notificacion.<UUID>@<dominio>`. Los rechazos inmediatos de destinatario se registran desde SMTP.

## Prueba integrada

Con la cadena de migraciones aplicada a PostgreSQL local, crea una base desechable llamada `sigma_hu40_test`. Define `HU40_TEST_ADMIN_URL` para sembrar los datos y `HU40_TEST_APP_URL` con el rol `sigma_app`. Ambas conexiones apuntan a `127.0.0.1`. Ejecuta `npm test -- --runInBand notificaciones.integration`. La prueba sustituye los proveedores de correo y push por simulaciones.


## Entrega SIG-654 / SIG-655 / SIG-656 — revisión 24/11/2026

El informe QA del 20/11/2026 describe el código anterior a la entrega e3fc68cf. La revisión actual verificó las tablas y el módulo ya incorporados en ese commit y corrigió la integración de preferencias con los roles propios de HU-20.

| Subtarea | Implementación y comprobación |
| --- | --- |
| SIG-654 | Reglas y plantillas correo/push almacenadas por tenant; destinatarios limitados a miembros activos. API y pantalla de administración, con asuntos y mensajes independientes por canal. |
| SIG-655 | Preferencias por tenant, usuario y evento. El servicio identifica al usuario desde la sesión y comprueba su membresía. Los roles propios reducidos pueden usar sus preferencias sin obtener acceso a configuración ni historial. |
| SIG-656 | Registro persistente por evento, destinatario y canal. Aceptación del proveedor, errores, omisiones, rebotes inmediatos, rebotes posteriores e intentos interrumpidos se distinguen en el historial. |
| SIG-657 | Evidencia local disponible para repetición por QA; no se ha cambiado el estado de Jira ni se presenta como reaprobación. |

Las preferencias personales restringen los canales elegidos por la organización: no habilitan un envío que la regla administrativa desactivó. Una preferencia vacía desactiva todos los canales de ese evento para ese usuario. Sin preferencia guardada se permite recibir los canales de la regla.

La corrección de permisos abre únicamente las rutas propias GET mis-preferencias y PUT mis-preferencias/:evento; mantiene cerradas las rutas administrativas para un perfil reducido sin permiso delegable.

### Pruebas reproducibles y resultados

Desde backend, con DATABASE_URL apuntando a un administrador de PostgreSQL **local**:

```powershell
npm run test:hu40
npx jest --runInBand --runTestsByPath src/modules/notificaciones-organizacion/notificaciones.spec.ts src/modules/push-notifications/push-notifications.service.spec.ts src/modules/roles-tenant/rol-tenant-permisos.guard.spec.ts src/modules/auth/endpoints-publicos.spec.ts
npm run typecheck
```

El comando test:hu40 crea exclusivamente sigma_hu40_test, prepara el esquema actual, triggers y políticas RLS, genera una credencial temporal de prueba y ejecuta la integración. Rechaza una base de ese nombre ya existente. Al terminar elimina solo la base y el rol temporal creados por esa ejecución; no modifica los datos de negocio de DATABASE_URL. Las migraciones de roles de aplicación crean/reafirman los roles estándar sigma_app y sigma_plataforma en el servidor local, sin habilitarles login ni cambiar contraseñas.

- **27 pruebas aprobadas** en cuatro suites: plantillas, configuración inválida, preferencias, claves de integraciones, resultados SMTP/FCM, permisos y superficie pública.
- **1 prueba integrada aprobada** con múltiples comprobaciones HTTP y SQL, usando RLS y un rol sin superusuario ni BYPASSRLS. Verifica dos organizaciones, preferencias independientes, eventos de calibración/EMO/fichas, procesamiento concurrente sin duplicar envíos y rebote posterior. Incluye lecturas sin tenant y de otro tenant sin exponer envíos.
- Typecheck de backend y frontend aprobado.
- Proveedores SMTP y FCM sustituidos: no se enviaron mensajes reales.
- La identidad de sesión está sustituida en la integración; se ejecutan los guards reales de roles, perfiles propios e integraciones. No sustituye una prueba completa del inicio de sesión.

La primera ejecución detectó un fallo de limpieza de la prueba por historial_ficha; se corrigió el orden de eliminación de las filas de prueba. No era un fallo de envío del producto.

### Pendientes operativos

Aplicar la cadena de migraciones, incluida 0142_notificaciones_organizacion.sql, en el entorno de despliegue. Configurar SMTP, FCM y las dos claves de integración antes de probar proveedores reales. Para rebotes posteriores se necesita un adaptador del proveedor que valide su evento antes de llamar al receptor; no se ha desplegado ese adaptador ni un proveedor de correo específico. EMO se recibe por la integración descrita arriba. No se ejecutaron Playwright, Redis/BullMQ real, proveedores externos ni la regresión completa.

Estos cambios de revisión están locales; no se ha creado un commit ni se han subido desde esta ejecución.
