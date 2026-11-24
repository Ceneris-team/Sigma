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
