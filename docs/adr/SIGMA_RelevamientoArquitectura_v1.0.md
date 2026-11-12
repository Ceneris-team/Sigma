# Relevamiento de decisiones de arquitectura · HT-28-T01

Proyecto: SIGMA. Versión: 1.0. Fecha: 2026-10-27.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`, incluida en `develop`.
Estado: relevamiento técnico completado; validación documental y ratificación pendientes.

## Alcance y método

Se inspeccionaron fuentes versionadas de backend/frontend, esquema y migraciones,
dependencias, exportaciones, almacenamiento offline y el ADR preexistente 0115.
Se contaron líneas físicas de servicios del backend y se compararon fragmentos
de dibujo PDF. Los documentos locales no versionados y archivos de otros
proyectos no se incorporaron como evidencia de decisiones de SIGMA.

No se consultaron variables ni roles del servidor, no se ejecutaron migraciones
y no se realizaron cambios de infraestructura. Los argumentos reconstruidos
son propuestas de revisión, no actas de decisiones históricas.

## Inventario de decisiones

| ID | Tema | Observado en la línea base | Resultado para HT-28-T02 |
|---|---|---|---|
| ADR-001 | RLS/aislamiento | Contexto por JWT y filtros de programa; modo histórico condicionado por `TENANCY_ESTRICTA`; dos pools; sin sentencias RLS encontradas en fuentes. | Propuesta de RLS adicional, condicionada a diseño y pruebas del contexto transaccional. |
| ADR-002 | Formularios | Formularios por agente, datos JSONB/snapshots y selección por capacidades de preset. | Documentar el diseño observado, sin declarar un motor declarativo universal. |
| ADR-003 | PDF | Motor común Excel→PDF y renderizadores directos; bloques de dibujo/orquestación repetidos. | Propuesta de servicio común con adaptadores, conservando formatos diferentes. |
| ADR-004 | Colas | Pendientes del navegador y tareas programadas; sin broker durable identificado en las dependencias y esquema revisados. | Separar captura offline de trabajos del servidor; proponer un prototipo durable, sin seleccionar proveedor. |
| ADR-005 | Pasarela | No se identificó integración de cobro verificable; requisitos comerciales ausentes. | Aplazar selección e implementación hasta confirmar alcance. |

El [índice](SIGMA_IndiceADR_v1.0.md) contiene los documentos, su estado y las
condiciones de revisión. No hay aprobaciones atribuidas a personas del equipo.

## Evidencia reproducible

[Resultado de auditoría](SIGMA_EvidenciaArquitectura_v1.0.json), obtenido con:

```powershell
node scripts/auditar-arquitectura.mjs --ref 4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8
```

El comando se ejecuta desde la raíz del repositorio. Lee el commit indicado con
Git; no depende del estado del árbol de trabajo ni se conecta a la base.
Las referencias a símbolos en cada ADR corresponden a ese commit, aunque su
posición pueda cambiar posteriormente.

La auditoría automatizada cuenta servicios y coincidencias textuales. La
comparación de bloques PDF es una inspección manual documentada en DT-003;
no es un informe de similitud global ni una prueba de PDFs completos duplicados.

## Matriz de comprobación de HT-28

| Criterio | Resultado | Evidencia |
|---|---|---|
| CA1: ADR con contexto, opciones, decisión y consecuencias | Elaborado para las cinco decisiones del alcance; las propuestas mantienen su estado pendiente. | ADR-001 a ADR-005 en el índice. |
| CA2: índice con estado | Elaborado, incluido el ADR 0115 preexistente sin alterar su historia. | `SIGMA_IndiceADR_v1.0.md`. |
| CA3: deuda actual | Registrada con medición, evidencia, impacto y criterios de cierre. | [Registro de deuda](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md). |
| CA4: nombre, carpeta del catálogo y plantilla oficial | **Parcial: no verificable contra el catálogo original.** Los nuevos nombres siguen la forma solicitada; prefijo/carpeta y plantilla local son provisionales. | [Plantilla de trabajo](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md); DT-010. |

## Pendientes documentales

No se proporcionaron el CSV del catálogo de entregables ni su plantilla oficial
de `01_Plantillas_y_Estandares`. Tampoco se encontraron en las rutas versionadas
inspeccionadas. No se puede asignar de forma fiable cada archivo a los números
69, 70 y 71 ni afirmar que las carpetas locales sean las del catálogo original.

Para cerrar CA4: obtener esos materiales, confirmar el código de proyecto,
mapear cada entregable, cotejar la plantilla y mover/ajustar los documentos
conservando enlaces o redirecciones. No duplicar versiones como si fueran
decisiones diferentes. Esta incertidumbre no impide revisar ahora el contenido.
