# ADR-005 · Pasarela de pago y activación de capacidades

Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Estado de decisión: **diferida; alcance comercial y proveedor por confirmar**.
Implementación: no se identificó integración de cobro en el código revisado.
Revisión: Product Owner, Arquitecto de Software y responsable comercial, por confirmar.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Plantilla: [plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).

## Contexto

La historia de origen menciona pasarela de pago, pero no aporta flujos de venta,
moneda, país de cobro, suscripciones, requisitos de facturación ni proveedor.
La búsqueda en módulos, esquema y dependencias no identificó una integración de
pagos verificable. El webhook de ausencias de RRHH y una propiedad visual llamada
`stripe` no son evidencia de una pasarela.

Sí existe configuración de módulos por programa. Esa capacidad técnica no
demuestra que ya haya planes comerciales, cobros o habilitación por suscripción.
No se inspeccionaron contratos ni servicios fuera del repositorio.

## Opciones

1. No integrar cobros hasta confirmar el alcance. Mantiene la operación actual
   y evita introducir estados de pago sin reglas de negocio.
2. Integrar un checkout alojado por un proveedor, mediante un adaptador del
   backend y notificaciones verificadas. Requiere selección comercial y técnica.
3. Construir una captura de pagos directamente en la plataforma. Amplía la
   responsabilidad sobre información y operación, sin necesidad demostrada.

No se han comparado precios, cobertura ni condiciones actuales de proveedores;
no se recomienda uno sin los datos necesarios.

## Decisión

Documentar la opción 1 como decisión **propuesta de aplazamiento**, pendiente de
confirmación del Product Owner; no afirmar que el negocio haya renunciado al
cobro online. Abrir una revisión específica si se confirma esa necesidad.

Para esa revisión, proponer como punto de partida la opción 2: catálogo interno
de productos/capacidades desacoplado del proveedor y correlación de operaciones
con un programa. El estado confirmado debe provenir del backend y de evidencia
verificada del proveedor, nunca únicamente del retorno del navegador.

Requerir idempotencia, autenticidad de notificaciones, conciliación, auditoría y
reglas explícitas para cancelaciones y habilitaciones. Evitar persistir datos
de tarjeta en SIGMA. Estos son requisitos de diseño futuro, no capacidades
implementadas ni una declaración de cumplimiento regulatorio.

## Consecuencias

- No se añaden proveedores, secretos de pago ni dependencias con HT-28.
- El modelo comercial y su esfuerzo siguen pendientes; no se incluyen ahorros,
  fechas de lanzamiento ni costes supuestos.
- La habilitación de módulos continuará siendo configuración de programa hasta
  que una decisión aceptada establezca otra fuente de autorización comercial.
- La falta de definición se registra como DT-008 del
  [registro de deuda](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md), como
  pendiente de alcance, no como defecto de una pasarela existente.

## Evidencia y límites

- [Dependencias backend](../../backend/package.json) y [frontend](../../frontend/package.json).
- [Módulos por programa](../../backend/src/db/schema/configuracion.ts): `programaModulos`.
- [Webhook de RRHH](../../backend/src/modules/ausencias/ausencias.controller.ts),
  diferente de una notificación de pago.
- [Relevamiento de decisiones](SIGMA_RelevamientoArquitectura_v1.0.md).

## Verificación y revisión

La aceptación requiere definir quién paga, qué compra, jurisdicción/moneda,
facturación, cancelaciones y conciliación; después comparar proveedores con
fuentes vigentes. Antes de activar una integración, probar notificaciones
falsificadas, duplicadas, tardías y desordenadas, devolución y separación entre
programas, usando el entorno de pruebas del proveedor elegido.
