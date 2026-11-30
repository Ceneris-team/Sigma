# Fases 2–3 — Análisis técnico/funcional y estrategia

## Fase 2 · Análisis

Revisa: objetivo, descripción, CA, DoD, subtareas, reglas de negocio, arquitectura, endpoints, modelos de datos (Drizzle), migraciones, permisos y roles, **aislamiento entre programas** (San Martín, Cerro Verde, Minsur), infraestructura, pruebas existentes y riesgos.

- Numera CA-01, CA-02… y RQ-nn **continuando la RTM del alcance**.
- Clasifica cada elemento: **requisito obligatorio · criterio transversal · recomendación adicional · regla de negocio pendiente de confirmación**. En el JSON: `obligatorio: true` para los dos primeros, `false` + `clasificacion` para los otros.
- No inventes requisitos. **El código actual no es fuente del esperado**: el esperado sale del CA, DoD, documentación o decisión del PO. Si es ambiguo → OBS «Decisión del PO».
- Transversales típicos en SIGMA: aislamiento por programa (siempre), 401/403 sin sesión o rol, validación de entrada, mensajes de error, auditoría, migraciones reversibles.

## Fase 3 · Estrategia

### Nivel
1–2 SP Ligero · 3–5 Estándar · 8–13 Completo (13: recomienda dividir). Ver tabla en SKILL.md.

### Tipos de prueba
Evalúa y **justifica aplicadas y descartadas**: funcionales, positivas/negativas, límites, particiones de equivalencia, integración, API, E2E, humo, regresión, seguridad, autenticación/autorización, aislamiento entre programas, usabilidad, accesibilidad, compatibilidad, rendimiento, carga, estrés, concurrencia, integridad de datos, migraciones, recuperación, configuración, CI.

- **Carga/estrés solo con meta concreta** (p95, RPS, usuarios, error rate). Una meta entre corchetes es propuesta y no aprueba nada.
- **Seguridad activa (OWASP ZAP)** solo con objetivo y alcance confirmados por escrito.

### Herramientas (inspecciona y reutiliza lo que ya existe)

| Herramienta / script | Aplicación |
|---|---|
| Jest con PostgreSQL (specs `qa-*.spec.ts`) | API, reglas, negativas, regresión, aislamiento |
| `npm run test:reporte` / `test:evidencia` / `test:trazabilidad` | Reporte HTML de Jest y cruce libro ↔ ejecución |
| Playwright (Edge/Chromium) | UI, E2E y seguridad HTTP observable |
| k6 (`npm run test:estres:k6`) | Carga, estrés, concurrencia |
| ESLint / tsc | Criterios estáticos |
| SQL / PostgreSQL | Integridad y aislamiento de datos |
| Gitleaks / Trivy / CodeQL | Secretos, vulnerabilidades, análisis estático |
| GitHub Actions | CI |
| OWASP ZAP | Solo alcance autorizado |

Junto a la tabla de estrategia, indica por herramienta qué salida conservarás, si la ejecución emitirá un reporte HTML y en qué carpeta se guardará. Consulta [reportes HTML por herramienta](execution-and-results.md#reportes-html-por-herramienta) para planificar el reporter y sus recursos.

Regla de elección: la capa más baja que demuestra el CA. API/reglas → Jest; flujo visible → Playwright; nunca Playwright para lo que Jest prueba mejor. No dupliques specs existentes: extiéndelas.

La primera sección de la propuesta es la tabla de pruebas. Usa una fila por propósito de validación y vincula cada prueba a un CA, RQ o detalle documentado. Si cubre un criterio transversal o un riesgo adicional, indícalo en «Criterio». En «Justificación», explica en una frase por qué la herramienta y la capa elegidas permiten comprobar ese criterio.

| Tipo de prueba | Herramienta | Criterio | Justificación |
|---|---|---|---|

### Estimación (Fibonacci, solo esfuerzo QA, no horas)
1 mínima · 2 sencilla · 3 baja-moderada · 5 media · 8 alta · 13 muy alta (dividir). Considera complejidad, alcance, incertidumbre, riesgo, datos/roles a preparar y si hay que crear automatización nueva.

Título de la subtarea QA: `{CLAVE} - QA | [Acción y alcance de validación]`

### Matriz preliminar de casos
`assets/plantilla-casos-prueba.md` (mismas columnas que el libro). IDs CP-nnn continuando el último del libro. Prioriza por **impacto × probabilidad** (Alta = aislamiento, datos, cálculo normativo, CA principal). Cada CA con ≥ 1 caso; marca los huecos.

### Contenido mínimo de la propuesta (Fase 4)
Después de la tabla de pruebas, presenta el resumen, la rama y el commit, el método de detección, la integración, el nivel, la dificultad, los SP, la matriz preliminar, los riesgos, los supuestos, las dependencias y los cambios previstos en el repo (specs nuevas o modificadas y carpetas `0X_`). Cierra con la pregunta de aprobación literal de SKILL.md.
