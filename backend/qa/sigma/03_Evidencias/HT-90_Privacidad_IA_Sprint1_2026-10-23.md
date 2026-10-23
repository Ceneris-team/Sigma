# HT-90 · Privacidad en el asistente IA · Validar criterios, flujos y errores

Fecha: 23/10/2026. SIGMA Sprint 1. Jira: SIG-828 (QA de HT-90; subtareas de
desarrollo SIG-759 a SIG-762, hoy en «Listo»). Rama `jorge`. Ejecutó: Jorge Luis
Sacayco Rojas (QA). Método: solo código (Jest con proveedor de IA guionizado,
sin red, sin clave, sin navegador).

**Veredicto: NO PASA. CA1 cumple en el flujo normal pero falla en textos libres
y en el historial del chat; CA2 no está implementado. 5 defectos (DEF-08 a
DEF-12) y 1 observación (OBS-14).**

## Qué toca la IA en el módulo

- Endpoints: `POST asistente` (análisis por serie), `POST asistente/chat` y
  `GET asistente/estado`. Los tres exigen JWT, el permiso `campo:fichas_revisar`
  y el módulo `analisis_datos` activo en el espacio; el programa sale de la
  sesión.
- Proveedores en cadena (Gemini → Groq → Anthropic → motor de reglas), elegidos
  por variables de entorno **del servidor**, una por despliegue.
- Caché `gas_analisis_ia` por programa: con caché no se llama al proveedor.
- **Sale** al proveedor: cifras, horas, límites y gases; el equipo como
  `EQUIPO-1`; el destinatario como `PERSONA-n`; las justificaciones por hora
  (texto que escribe la persona, máx. 2000 caracteres); la pregunta del chat
  (máx. 2000 en pantalla) y el historial (hasta 12 mensajes).
- **No sale** (verificado): monitorista y acompañante estructurados,
  observaciones de la jornada, justificaciones de alarma, coordenadas, el usuario
  que consulta.

## Qué se ejecutó

- `qa-ht90-privacidad-ia.spec.ts`: 16 pruebas (6 normales, 10 `it.failing`).
- `qa-ht90-flujos.spec.ts`: 13 pruebas (11 normales, 2 `it.failing`).
- Regresión del asistente `qa-cp-ia.spec.ts`: 58/58.
- Total 87/87 en verde; 12 de ellas son defecto abierto (la aserción pide lo que
  dice la HT y el producto no lo da). Resultado de Jest en
  `HT-90_Privacidad_IA_Sprint1_2026-10-23.json`.

Cómo se mide CA1: el proveedor falso copia **toda** la petición (sistema, turnos
y resultados de herramientas) y la prueba busca los nombres en ese texto.

## Criterios de aceptación

| # | Criterio | Resultado |
|---|---|---|
| CA1 | Ningún nombre de persona se envía al proveedor de IA | **Cumple en el flujo normal; no cumple en textos libres ni en el historial con error** |
| CA2 | Un programa con la IA deshabilitada usa solo el motor de reglas | **No cumple**: no existe la configuración (DEF-11) |

### CA1 · lo que cumple

| Flujo | Resultado |
|---|---|
| Análisis: destinatario, monitorista, acompañante y observaciones | No salen. Destinatario como `PERSONA-1`; monitorista y acompañante en `null` |
| Equipo (número de serie) | Sale como `EQUIPO-1`, también en la pregunta |
| Chat con la herramienta `resumen_exposicion` | Hechos y contexto con seudónimos; la respuesta vuelve con el nombre real |
| Historial con una respuesta previa del asistente que trae el nombre real | Se limpia (con los hechos cargados) |
| Justificación de alarma (otra tabla) | No viaja |
| El modelo pide una herramienta con un `equipo` ajeno | Se ignora: solo se consulta el equipo de la pantalla |
| Lo que el 28/09 «empeoró» (nombre del monitorista) | Corregido en el campo estructurado; sigue saliendo por texto libre (DEF-08) |

### CA1 · lo que no cumple

| Caso | Qué sale | Defecto |
|---|---|---|
| Justificación o pregunta del chat con el nombre del **monitorista** o del **acompañante** | El nombre completo | DEF-08 |
| Justificación con el nombre del destinatario en minúsculas o mayúsculas, o solo el nombre de pila | Tal cual | DEF-09 |
| Chat con historial que ya trae un nombre real, cuando falla la carga de la jornada o el rango no tiene lecturas | El nombre real | DEF-12 |

Causas: `seudonimizarHechos` pone `monitorista` y `acompanante` en `null` pero no
los registra en `Seudonimos` (DEF-08); `ocultar()` compara con `split(real)`,
distingue mayúsculas y solo reconoce el nombre completo (DEF-09); los nombres solo
se registran como efecto de cargar los hechos, así que si esa carga falla o no hay
gas en pantalla, el historial no se limpia (DEF-12).

## Procedimiento

| Paso | Resultado |
|---|---|
| P1 Reemplazar acompañantes y destinatarios por roles o identificadores | Cumple en campos estructurados; falla en texto libre (DEF-08/09/12) |
| P2 Filtrar o recortar las justificaciones libres | Solo se sustituyen nombres conocidos. No hay recorte antes de enviar: viajan completas (hasta 2000 caracteres). DEF-10, **Baja**. El filtro de DNI, teléfono o correo no se exige: ningún campo del sistema los guarda |
| P3 Configuración por programa para habilitar o deshabilitar la IA | **No existe** (DEF-11) |

### CA2 / P3 · qué se comprobó

- `programas` y `programa_modulos` no tienen columna de IA; no hay migración que
  la agregue.
- `AnalisisDatosAsistenteService` decide solo por el proveedor que inyecta
  `PROVEEDOR_IA`. Con un doble que responde «IA apagada», igual llama al proveedor.
- Lo más cercano: apagar el módulo `analisis_datos` (HT-03) apaga todo el
  análisis, no solo la IA; y en producción los planes gratuitos de Gemini y Groq
  no se activan sin aceptarlo por variable de entorno (también global).
- **Ninguna de las subtareas SIG-759 a SIG-762 cubre este paso**: es el paso 3 del
  procedimiento y el criterio 2 de la HT.

## Permisos del contexto (SIG-761)

`PermisosGuard` con los metadatos reales del controlador: sin
`campo:fichas_revisar` los tres endpoints responden 403; con él pasan; sin sesión,
403. El programa sale de la sesión y el modelo no puede elegir equipo ni programa.
**Cumple.**

## Defectos (en `Registro_de_Defectos.xlsx`)

| ID | Título | Severidad | Subtarea |
|---|---|---|---|
| DEF-08 | Nombre del monitorista y del acompañante sale al proveedor desde textos libres | Alta | SIG-760 |
| DEF-09 | `ocultar()` distingue mayúsculas y no reconoce nombre de pila ni apellido sueltos | Media | SIG-760 |
| DEF-10 | Las justificaciones viajan sin recorte previo | Baja | SIG-760 (opcional) |
| DEF-11 | No existe configuración por programa para deshabilitar la IA | Alta | **Sin subtarea asignada** |
| DEF-12 | El historial del chat viaja con nombres reales si falla la carga de hechos o no hay lecturas | Media | SIG-760 |

## Estado propuesto de las subtareas

| SIG | Estado | Motivo |
|---|---|---|
| SIG-759 · Identificar datos enviados y riesgos | Listo | Los datos que salen están identificados |
| SIG-760 · Aplicar anonimización | En curso | DEF-08, DEF-09, DEF-12 (DEF-10 opcional) |
| SIG-761 · Restringir el contexto según permisos | Listo | Permisos, módulo y programa validados |
| SIG-762 · Probar que no se expongan datos | En curso | Faltan los casos de texto libre, mayúsculas, historial con error y rango sin lecturas |
| SIG-828 · Validar criterios, flujos y errores | En revisión | No pasa hasta corregir los defectos y crear la subtarea de DEF-11 |

## Observaciones

- **OBS-14 (abierta, no verificable por código).** «¿Está autorizado enviar datos
  del cliente a un tercero?» requiere confirmación contractual. Mientras tanto
  salen cifras, horas, límites y gases del cliente (con seudónimos) y el nivel
  gratuito de Gemini puede usarlos para mejorar sus productos. Sin autorización,
  CA2 es la única salida: razón más para priorizar DEF-11.
- Los seudónimos no son anonimización perfecta (lo dice `seudonimos.ts`).

## Qué no se probó

- Un proveedor real (Gemini/Groq) y la pantalla (solo código, por indicación).
- Pruebas propias de SIG-762: no las encontré en el repositorio de esta rama.

## Registro en los libros

CP-029 a CP-033, RQ-23 a RQ-25, DEF-08 a DEF-12, OBS-14 y EV-027 a EV-031,
registrados el 23/10/2026.
