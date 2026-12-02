# SS-17 · HU-12 — Corrección de la ronda 1 de QA

Fecha de desarrollo: 02/12/2026. Informe de entrada: SS-253, validación sobre develop `eb49e132`, defectos DEF-40 a DEF-44. Los resultados siguientes son verificaciones de desarrollo; no cambian el veredicto ni la subtarea de QA.

| Hallazgo | Corrección implementada | Resultado para el retest |
|---|---|---|
| DEF-40 · Falta de lecturas duplicada | El panel conserva el motivo de cobertura o indisponibilidad del backend y no añade un segundo aviso de muestreo para la misma causa. Mantiene el respaldo cuando ese diagnóstico no llega y conserva cadencia y otros avisos. | Con 94/250 min se explica la cobertura una sola vez; el contador no incluye el duplicado. |
| DEF-41 · Gas seleccionado ignorado | La selección respeta `gas` sin exigir `equipo`. Resuelve primero el detector predeterminado y conserva ese detector al cambiar entre sus gases, aunque otro tenga más lecturas del gas elegido. Mantiene la prioridad del equipo explícito; solo busca otro detector si el predeterminado no contiene el gas solicitado. No muestra la serie anterior mientras carga otra selección ni tras un error. | `?gas=PID` mantiene PID y el detector predeterminado, incluso con empate de lecturas entre O2 y PID; la fuente, ayudas y avisos se corresponden con la nueva serie. |
| DEF-42 · Siglas sin definición | Se incorporan COV, PID, IA, O₂, D.S. y ACGIH al diccionario compartido, junto con H₂S, SO₂, CO, CO₂ y NO₂. Las fórmulas explican sus alias de archivo (O2, H2S, SO2, CO2 y NO2). El panel muestra también el nombre original cuando existe. | Ayuda → Glosario → Siglas y unidades muestra los nombres y definiciones, incluso sin lecturas. |
| DEF-43 · Códigos internos en norma | Se corrige la cita del catálogo y se añade la migración `0148_ss17_fuente_o2_lenguaje_claro.sql` para la cadena heredada exacta de O2. Conserva la advertencia de fuente máxima pendiente, todos los valores y otras fuentes. Registra el cambio en auditoría. | La fuente vigente ya no contiene `OBS-02/CP-018`; no se presenta como validada una fuente pendiente. |
| DEF-44 · Ayuda sobre límites | La FAQ y la ayuda del indicador indican Configuración → Límites del equipo para usuarios autorizados para configurar. Quien no tiene acceso debe solicitar la información al responsable del espacio. Se retira la indicación de alternar juegos bajo los indicadores. | Retest CP-354 / SS-299: la ayuda coincide con la ubicación real y los permisos de acceso; gráficos y resultados siguen usando límites vigentes del programa. |

OBS-205 se atiende aclarando que el promedio medido se compara con el límite STEL; STEL designa el límite, no la medición. No se cambian las fórmulas, límites, permisos ni reglas de aislamiento.

## Migración necesaria antes del retest

Publicar el código y, con la configuración del backend apuntando a la base de **pruebas**, ejecutar:

```powershell
cd backend
npm.cmd run db:migrate
```

La migración es idempotente: una segunda ejecución no vuelve a cambiar ni auditar esas filas. Modifica solo `fuente_norma` cuando el gas es O2 y el texto coincide exactamente con la cita heredada; actualiza su fecha y añade la trazabilidad. No altera fuentes personalizadas, límites, otros gases ni migraciones históricas. Sin aplicarla, los registros previamente guardados pueden seguir mostrando el texto anterior aunque el catálogo nuevo esté corregido.

## Verificaciones realizadas

- Frontend completo: **96/96 pruebas aprobadas**, incluidas 18 regresiones y comprobaciones de render de SS-17. Se cubren el detector predeterminado con varios equipos, empate de lecturas, enlace a un gas ausente del detector predeterminado y el borde de cobertura 49,5–50 %. La FAQ se prueba desde su función de producción, no desde una copia de su texto.
- Las dos pruebas de render React están incluidas en esa suite: el bloque real de avisos muestra el contador 2 sin cobertura duplicada; la vista del glosario, fijada en esa pestaña y sin lecturas, muestra las siglas reportadas, todas las fórmulas del selector y el nombre completo de ACGIH. Son pruebas de render, no E2E de navegación ni de tamaños de pantalla.
- Backend focalizado (`analisis-datos-ss17`, `analisis-datos-calidad-jornada`, `normas-gases`): **18 aprobadas y una omitida**. La prueba omitida necesita `DATABASE_URL` y no se contabiliza como aprobada.
- Migración ejecutada por separado en PostgreSQL 18, en una base sintética aislada en modo monousuario: cinco comprobaciones aprobadas (actualización en dos programas, conservación de fuentes propias y otro gas, límites intactos, auditoría e idempotencia). No se aplicó a una base operativa desde esta sesión.
- Typecheck backend/frontend y ESLint de los archivos modificados: sin errores. Numeración y cadena de migraciones: correctas.

Comandos de reproducción:

```powershell
# Desde frontend
npm.cmd test
npm.cmd run typecheck

# Desde backend
npx.cmd jest --runInBand --reporters=default --runTestsByPath src/modules/analisis-gases/analisis-datos-ss17.spec.ts src/modules/analisis-gases/analisis-datos-calidad-jornada.spec.ts src/modules/analisis-gases/normas-gases.spec.ts
npm.cmd run typecheck
npm.cmd run db:verificar-migraciones
```

Los tests nuevos son aserciones ordinarias, sin `it.failing`. No se modificaron los scripts o veredictos de QA ni se intentó ocultar sus fallos esperados.

## Evidencia pendiente de cierre

Crear un PR específico con clave SS-17 y revisión, enlazar su ejecución de CI y confirmar el retest en navegador, a 1440 y 375 px, de los cinco defectos. Verificar en especial URL solo con gas, cambio rápido de selección, apertura del glosario por teclado y texto de las fuentes después de migrar la base de pruebas.

No se ejecutó aquí E2E de la aplicación desplegada ni la regresión completa con conexión a base. OBS-206, sobre fixtures/fecha de aislamiento, conserva su seguimiento técnico independiente. OBS-204 se resuelve con la trazabilidad de entrega y revisión, no declarando aprobado un PR inexistente. La aceptación de QA/PO sigue pendiente.
