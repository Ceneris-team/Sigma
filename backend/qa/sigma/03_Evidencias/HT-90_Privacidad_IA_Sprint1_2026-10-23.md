# HT-90 · Privacidad en el asistente IA · Validar criterios, flujos y errores

Fecha: 23/10/2026. SIGMA Sprint 1. Jira: SIG-828 (QA de HT-90; subtareas de
desarrollo SIG-759 a SIG-762, hoy en «Listo»). Rama `jorge`. Ejecutó: Jorge Luis Sacayco
Rojas (QA). Método: solo código (Jest con proveedor de IA guionizado, sin red,
sin clave, sin navegador).

**Veredicto: NO PASA. CA1 cumple en el flujo normal pero falla en los bordes;
CA2 no está implementado. 4 defectos (DEF-08 a DEF-11) y 1 observación
(OBS-14).**

## Qué se ejecutó

`src/modules/monitoreo/qa-ht90-privacidad-ia.spec.ts`: 17 pruebas, 6 `it`
normales (cumplen) y 11 `it.failing` (defecto abierto: la aserción pide lo que
dice la HT y el producto no lo da). Regresión del asistente
(`qa-cp-ia.spec.ts`): 58/58. Total 75/75 en verde.
Resultado de Jest: `HT-90_Privacidad_IA_Sprint1_2026-10-23.json`.

Cómo se mide CA1: el proveedor falso copia **toda** la petición (sistema,
turnos y resultados de herramientas) y la prueba busca los nombres en ese
texto. No se mira lo que el código «pretende» enviar, sino lo que sale.

## Criterios de aceptación

| # | Criterio | Resultado | Detalle |
|---|---|---|---|
| CA1 | Ningún nombre de persona se envía al proveedor de IA | **Cumple en el flujo normal; no cumple en los bordes** | Ver tabla de abajo |
| CA2 | Un programa con la IA deshabilitada usa solo el motor de reglas | **No cumple** | No existe la configuración (DEF-11) |

### CA1 · lo que sí cumple (verificado)

| Flujo | Resultado |
|---|---|
| Análisis: destinatario, monitorista, acompañante y observaciones | No salen. El destinatario va como `PERSONA-1`; `monitorista` y `acompanante` van en `null`; `observaciones` no forma parte de los hechos |
| Equipo (número de serie) | Sale como `EQUIPO-1` |
| El mismo nombre es siempre el mismo seudónimo | Sí |
| Chat con la herramienta `resumen_exposicion` | Hechos y contexto con seudónimos; la respuesta vuelve con el nombre real |
| Chat: la persona escribe en su pregunta el nombre del destinatario | Sale como `PERSONA-1` |
| Lo que el 28/09 «empeoró» (se enviaba el nombre del monitorista) | **Corregido en el campo estructurado** (`monitorista: null`). Sigue saliendo por texto libre: DEF-08 |
| Sin proveedor (control) | Respuesta del motor de reglas, sin llamada saliente |

### CA1 · lo que no cumple

| Caso | Qué sale al proveedor | Defecto |
|---|---|---|
| Justificación de una hora con el nombre del **monitorista** («la tomó Ana Quispe…») | El nombre completo | DEF-08 |
| Justificación con el nombre del **acompañante** | El nombre completo | DEF-08 |
| Pregunta del chat que nombra al monitorista | El nombre completo | DEF-08 |
| Justificación con el nombre del destinatario en minúsculas o mayúsculas («juan pérez», «JUAN PÉREZ») | Tal cual | DEF-09 |
| Justificación con solo el nombre de pila («se llamó a Juan») | «Juan» | DEF-09 |

Causa de DEF-08: `seudonimizarHechos` pone `monitorista` y `acompanante` en
`null` pero **nunca los registra** en `Seudonimos`, así que `ocultar()` no los
conoce al limpiar los textos libres ni la pregunta. Causa de DEF-09:
`ocultar()` compara con `split(real)`, distingue mayúsculas y solo reconoce el
nombre completo tal como se registró.

## Procedimiento

| Paso | Resultado |
|---|---|
| P1 Reemplazar acompañantes y destinatarios por roles o identificadores | **Cumple** para los campos estructurados (`PERSONA-n`, `EQUIPO-n`). Para el texto libre, ver DEF-08/09 |
| P2 Filtrar o recortar las justificaciones libres | **No cumple.** Una justificación de 5 000 caracteres viaja completa, y un teléfono, un DNI y un correo escritos a mano viajan sin tocar (DEF-10). Solo se sustituyen los nombres ya conocidos |
| P3 Configuración por programa para habilitar o deshabilitar la IA | **No existe** (DEF-11) |

### CA2 / P3 · qué se comprobó

- `programas` y `programa_modulos` (únicas tablas de configuración por
  programa) no tienen ninguna columna de IA; no hay migración en `drizzle/` que
  la agregue.
- `AnalisisDatosAsistenteService` decide solo por el proveedor que le inyecta
  `PROVEEDOR_IA`, que sale de variables de entorno **del servidor** (una por
  despliegue, no por programa). Con un doble que responde «IA apagada» para el
  programa, el servicio igual llama al proveedor.
- Lo único que se acerca: `analisis_datos` como módulo (HT-03) apaga todo el
  análisis, no solo la IA; y en producción el nivel gratuito de Gemini no se
  activa sin `GEMINI_NIVEL_PAGO` o `GEMINI_PERMITIR_GRATUITO_EN_PRODUCCION`
  (también global).

## Defectos (a registrar en `Registro_de_Defectos.xlsx`)

| ID propuesto | Título | Severidad / Prioridad | Prueba que lo reprueba |
|---|---|---|---|
| DEF-08 | El nombre del monitorista y del acompañante sale al proveedor cuando está en una justificación o en la pregunta del chat | Alta / Alta | 3 `it.failing` de CA1 |
| DEF-09 | `ocultar()` distingue mayúsculas y no reconoce nombre de pila ni apellido sueltos | Media / Media | 2 `it.failing` de CA1 |
| DEF-10 | Las justificaciones libres viajan sin recorte de longitud ni filtro de DNI, teléfono o correo | Media / Media | 2 `it.failing` de P2 |
| DEF-11 | No existe configuración por programa para deshabilitar la IA (CA2 sin implementar) | Alta / Alta | 4 `it.failing` de CA2 |

Corrección sugerida:
- DEF-08: en `seudonimizarHechos`, llamar a `s.de(j.monitorista, 'PERSONA')` y
  `s.de(j.acompanante, 'PERSONA')` antes de limpiar los textos, aunque luego
  se envíen en `null`.
- DEF-09: `ocultar()` insensible a mayúsculas y acentos, y registrar también
  cada palabra del nombre (≥ 3 letras) como alias del mismo seudónimo.
- DEF-10: tope de longitud por justificación (p. ej. 300 caracteres) y
  sustituir patrones de DNI (8 dígitos), teléfono (9 dígitos) y correo.
- DEF-11: columna `programas.ia_habilitada boolean not null default true`,
  leída por el servicio con el `programaId()` de la petición; apagada →
  `analisisPorReglas` / `chatPorReglas` sin tocar al proveedor ni a la caché.
  Decidir el valor por defecto con el PO (el criterio sugiere que un cliente
  sin autorización debe nacer apagado).

## Observaciones

- **OBS-14 (abierta, no verificable por código).** Pregunta abierta de la HT:
  «¿está autorizado enviar datos del cliente a un tercero?». Requiere
  confirmación contractual. Mientras tanto siguen saliendo cifras, horas,
  límites y nombres de gas del cliente (con seudónimos), y el nivel gratuito de
  Gemini puede usarlos para mejorar sus productos (la pantalla ya lo advierte).
  Sin esa respuesta, CA2 es la única salida si el cliente no autoriza: razón
  más para priorizar DEF-11.
- Los seudónimos no son anonimización perfecta (lo dice `seudonimos.ts`): un
  nombre que el sistema no conoce y que está en un texto libre viaja. Es el
  límite que DEF-08/09/10 estrechan, no eliminan.

## Qué no se probó

- Un proveedor real (Gemini/Groq): el formato de la petición es el de
  `qa-cp-ia.spec.ts`; lo enviado por la red es lo que arma el código aquí.
- La pantalla (solo código, por indicación).
- Restringir el contexto consultado según los permisos del usuario (SIG-761): no se probó
  a fondo; el chat solo ofrece herramientas acotadas al equipo y rango de la pantalla.

## Registro en los libros

CP-029 a CP-032, RQ-23 a RQ-25, DEF-08 a DEF-11, OBS-14 y EV-027 a EV-030,
registrados el 23/10/2026. Estado propuesto: SIG-828 **No pasa**; SIG-759 a SIG-762
marcadas «Listo» deberían reabrirse (SIG-760 por DEF-08 a DEF-10, SIG-761/762 por DEF-11 y la cobertura).
