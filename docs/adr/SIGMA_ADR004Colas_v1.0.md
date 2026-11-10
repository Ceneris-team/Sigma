# ADR-004 · Colas locales y trabajos durables del servidor

Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Estado de decisión: **propuesta; colas offline existentes documentadas**.
Implementación: pendientes en localStorage y tareas programadas; broker durable no identificado.
Revisión: Arquitecto de Software y operación de plataforma, por confirmar.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Plantilla: [plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).

## Contexto

Campo guarda pendientes en el navegador para trabajar sin red. Hay implementaciones
con claves y formatos diferentes: `cv-offline` y `campo-offline`. La primera
sincroniza secuencialmente y fuerza borrador; tras aceptar la ficha intenta
adjuntar fotos y luego elimina el pendiente. Un fallo de foto puede necesitar
readjuntarla manualmente. Son colas del dispositivo, no colas de trabajos del API.

El backend tiene tareas con `@nestjs/schedule`, por ejemplo la expiración del modo
híbrido cada 15 minutos. Un cron no aporta por sí mismo persistencia de trabajos,
confirmación de entrega o control de reintentos. No se encontraron dependencias
de Bull/BullMQ/Redis en los manifiestos revisados ni un outbox de trabajos en el
esquema inspeccionado. Esto no descarta infraestructura externa no documentada.

## Opciones

1. Mantener todo síncrono y las colas del dispositivo actuales. Es simple, pero
   el usuario espera operaciones largas y algunos fallos requieren repetición.
2. Incorporar un broker (por ejemplo una cola con Redis). Aporta consumidores y
   reintentos, a cambio de operación, disponibilidad y configuración adicionales.
3. Empezar con trabajos/outbox persistidos en PostgreSQL y un consumidor acotado.
   Reutiliza infraestructura, pero requiere diseñar bloqueos, leases y retención.

Estas son alternativas de diseño; no se contrata ni se selecciona un producto.

## Decisión

Mantener diferenciadas las dos necesidades: captura offline y ejecución durable
del servidor. Proponer para la segunda un prototipo de la opción 3 antes de
añadir otro componente operativo; revisar la opción 2 si volumen o latencia
justifican un broker. La elección final queda pendiente de mediciones y revisión.

Todo trabajo propuesto debe transportar programa, identidad, versión del payload
y clave de idempotencia; exponer estado, intentos, error y resultado autorizado.
Definir reintentos acotados, tiempo de espera, recuperación tras reinicio,
tratamiento de fallos permanentes y retención. No prometer «exactamente una vez»:
los consumidores deben tolerar entregas repetidas.

En el navegador, proponer una evolución compatible de la cola que incluya
programa y usuario en la identidad y conserve los adjuntos fallidos. No mezclar
formatos existentes ni vaciar pendientes para adoptar el diseño nuevo.

## Consecuencias

- El servidor puede desacoplar trabajo lento del ciclo HTTP si se implementa.
- Se añade complejidad de consistencia y operación incluso sin Redis.
- Un trabajo fuera de la petición no hereda AsyncLocalStorage: deberá resolver y
  validar explícitamente su programa, coherente con [ADR-001](SIGMA_ADR001RLS_v1.0.md).
- Las colas actuales siguen expuestas a cuotas/pérdida del almacenamiento local;
  no se han demostrado reintentos idempotentes de extremo a extremo.
- Deudas DT-006 y DT-007 del [registro](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md).

## Evidencia y límites

- [Cola por formularios de plantilla](../../frontend/modules/cerro-verde/cv-offline.ts):
  `CLAVE_PENDIENTES`, `sincronizarPendienteCv`, `sincronizarPendientesCv`.
- [Cola de campo](../../frontend/app/(espacios)/espacios/[codigo]/(app)/campo/campo-offline.ts):
  `esDelEspacioActivo`, `sincronizarFichasPendientes`.
- [Cron de expiración](../../backend/src/modules/usuarios/equipo-trabajo-expiracion.cron.ts).
- [Dependencias backend](../../backend/package.json).

No se probó aquí un broker ni se verificó el contenido de dispositivos reales.

## Verificación y revisión

Antes de aceptar: desconexión antes/después de confirmar; reenvío duplicado;
reinicio de consumidor; fallo de adjuntos; dos programas y dos usuarios en un
dispositivo; cuota llena; trabajo venenoso y limpieza de resultados. Medir una
carga representativa de PDF/importación antes de fijar concurrencia o proveedor.
