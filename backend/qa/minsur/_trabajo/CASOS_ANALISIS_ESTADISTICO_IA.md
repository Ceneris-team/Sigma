# Casos nuevos · motor estadístico y asistente con Gemini (12/10/2026)

Rama `feat/analisis-estadistico-gemini`. Los doce casos ya están automatizados y
**pasan** (48 pruebas). Falta pasarlos al libro `Casos_de_Prueba.xlsx` y a la RTM
con su clave Jira: hoy no existe historia en el tablero MIN para este trabajo,
por eso van como `MIN-?`.

Regla del módulo que verifican: **el código calcula, la IA interpreta**. Ninguna
prueba sale a la red ni necesita clave: Gemini se sustituye por un `fetch`
falso y el chat por un proveedor guionizado.

| Caso | Qué verifica | Requisito propuesto | Spec | Estado |
|---|---|---|---|---|
| CP-053 | La petición a Gemini tiene el formato de `generateContent` (modelo en la ruta, clave en la cabecera `x-goog-api-key` y nunca en la URL, `systemInstruction`, JSON pedido) y el turno con `functionCall` se reenvía con su `thoughtSignature` intacta | RQ-35 · Proveedor de IA intercambiable | `qa-cp-ia.spec.ts` | Aprobado |
| CP-054 | 429 (con `RetryInfo`), clave inválida, 403, 503, bloqueo, respuesta vacía y red caída se clasifican; el análisis cae al motor de reglas con un aviso que dice por qué | RQ-36 · Fallback a reglas | `qa-cp-ia.spec.ts` | Aprobado |
| CP-055 | El proveedor se elige por el entorno; en producción el nivel gratuito de Gemini queda apagado salvo aceptación expresa | RQ-35 | `qa-cp-ia.spec.ts` | Aprobado |
| CP-056 | A la IA no salen nombres de personas, número de serie del equipo ni coordenadas GPS; la respuesta vuelve con los nombres reales | RQ-37 · Privacidad de lo enviado | `qa-cp-ia.spec.ts` | Aprobado |
| CP-057 | Media, mediana, desviación, percentiles (tipo 7) y perfil por hora del día contra el cálculo a mano | RQ-38 · Motor estadístico | `qa-cp-estadistica.spec.ts` | Aprobado |
| CP-058 | Anomalías por z robusto (MAD, y su respaldo cuando MAD = 0) e IQR; el último dígito del sensor no cuenta; episodios | RQ-38 | `qa-cp-estadistica.spec.ts` | Aprobado |
| CP-059 | Correlación de Pearson emparejada por minuto, con aviso cuando n < 30 | RQ-38 | `qa-cp-estadistica.spec.ts` | Aprobado |
| CP-060 | Calidad del sensor: negativos, línea base corrida, deriva por hora, valor congelado | RQ-38 | `qa-cp-estadistica.spec.ts` | Aprobado |
| CP-061 | Puntos calientes GPS en celdas de 25 m, ordenados por el peor valor (en O₂, el más bajo) | RQ-38 | `qa-cp-estadistica.spec.ts` | Aprobado |
| CP-062 | Tendencia (Mann-Kendall) y comparación de grupos (Kruskal-Wallis) contra valores de tabla; se activan solas con datos suficientes y dicen por qué no cuando faltan | RQ-38 | `qa-cp-estadistica.spec.ts` | Aprobado |
| CP-063 | Con base: otro programa con el mismo número de equipo y el bump test no entran en ninguna cifra (HT-02 y `es_prueba`) | RQ-39 · Aislamiento de la estadística | `qa-cp-estadistica.spec.ts` (necesita `DATABASE_URL`) | Aprobado |
| CP-064 | El chat ejecuta las herramientas de solo lectura, no sale del equipo de la petición, corta a las 5 vueltas y cae a reglas con un 429 | RQ-36, RQ-37 | `qa-cp-ia.spec.ts` | Aprobado |

## Casos existentes que cambiaron

- **CP-030**: el título dice ahora «sin clave de IA (ni GEMINI_API_KEY ni ANTHROPIC_API_KEY)».
  El aviso sigue nombrando `ANTHROPIC_API_KEY`, que es lo que afirma la prueba.
- **CP-031**: la llamada de red falsa pasa a ser un proveedor falso. La caché además
  se invalida cuando cambia el modelo, no solo cuando cambian los hechos.
- **CP-036**: el módulo tiene **18 endpoints** (antes 16): `POST asistente/chat` y
  `GET estadistica`. Las aserciones de seguridad del caso confirman que los dos quedan
  cerrados sin sesión y heredan `campo:fichas_revisar` y el módulo `analisis_datos`.

## Lo que no prueban estas pruebas

- Que Google no cambie el formato: se fijó el 12/10/2026 contra el documento de
  descubrimiento oficial de la API v1beta. Se confirma con la clave en local.
- La calidad de lo que redacta el modelo: solo que las cifras le llegan calculadas.
- Volumen: la base local tiene una jornada de un equipo. Los comparativos solo se
  vieron activarse con datos armados en la prueba.
