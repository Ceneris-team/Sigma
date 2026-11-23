# HU-56 · Optimización de Análisis de datos

SIG-832 · Rama Ccasani · 11 de noviembre de 2026.

El asistente deja de aparecer al final de Resumen. Se consulta desde un panel fijo a la derecha, también mientras se revisan gráficos, alarmas o el registro de la jornada. Los gráficos se navegan mediante un carrusel manual y la ayuda ampliada queda al final de la página.

## Alcance aplicado

La exportación de backlog aportada no contiene descripción ni criterios del padre HU-56. El alcance se toma de la solicitud del usuario y de las cinco subtareas de su captura; la lista de validación de esta entrega es una comprobación local de ese alcance, no una transcripción de criterios ausentes de Jira.

| Subtarea | Resultado |
|---|---|
| SIG-834 · Reorganizar vista y simplificar textos | Medición y filtros antes de la ayuda; historial y glosario al final; preguntas breves y avisos comprensibles del asistente. Se conservan las advertencias de riesgo. |
| SIG-835 · Implementar carrusel de gráficos | Lecturas, media móvil, acumulado y comparación en una navegación manual con botones, selección directa, contador y teclado. |
| SIG-836 · Integrar chatbot flotante de IA | Panel lateral fijo, plegable, con conversación desplazable y entrada siempre accesible. Usa los servicios de IA existentes. |
| SIG-837 · Validar criterios de aceptación | Comprobaciones de la solicitud: ubicación, acceso entre pestañas, conversación y navegación de gráficos. |
| SIG-838 · Validar flujos y errores; registrar evidencias | Comprobaciones de cambios de contexto, fechas, modo sin IA, teclado, tamaño móvil, tipado, lint, pruebas y construcción. |

## Uso

Entrar a un espacio con el módulo Análisis de datos habilitado y permisos existentes para consultarlo. Elegir detector, gas y rango como antes.

- En pantallas de 1280 px o más, el asistente se abre a la derecha y la vista reserva espacio para él.
- En pantallas menores, se abre con **Asistente IA**, en la esquina inferior derecha. Puede cerrarse y reabrirse sin perder el hilo de la selección actual.
- **Escape**, con el foco dentro del panel, lo cierra y devuelve el foco al botón. El panel es no modal: se puede continuar trabajando con la jornada.
- **Enter** envía la pregunta; **Shift+Enter** permite otra línea. Se impiden envíos vacíos o simultáneos.
- Cambiar de tenant, detector, gas o rango inicia otro hilo. Cambiar de pestaña, plegar el panel o comparar archivos de la misma selección lo conserva.
- En Gráficos, usar las flechas o elegir una vista. La selección también queda en `grafico` en la URL. Los enlaces de la ayuda abren la pestaña y el gráfico correspondientes.
- No hay avance automático del carrusel. Solo se monta el gráfico activo; los cálculos y los límites proceden del backend existente.

Si no hay IA disponible, la vista ofrece **Resumir jornada**, identifica el motor automático y muestra un aviso breve. No se habilita un proveedor externo ni se cambian permisos como parte de esta HU.

Los rangos inválidos se señalan antes de solicitar la serie y mantienen el asistente inhabilitado hasta corregirlos. Las respuestas antiguas de solicitudes de serie que terminan tarde no sustituyen la selección nueva.

## Verificación y entorno

La revisión usa exclusivamente `sigma-hu29`, con dos detectores y dos gases ficticios de MINSUR. La IA externa permanece deshabilitada. No se enviaron los datos de prueba a un proveedor de IA.

```powershell
node scripts/docker/hu56-demo.mjs
cd frontend
npm test
npm run typecheck
```

El script exige el indicador de demo y el programa ficticio con IA externa deshabilitada. No elimina datos ni modifica permisos. Sus datos son idempotentes y están identificados como HU56.

Se ejecutaron diez pruebas del frontend (cinco existentes y cinco de validación de fechas) y 60 pruebas existentes de comunicación, privacidad y configuración del asistente. Dos pruebas que requieren otro entorno se omitieron; no se presentan como aprobadas. Se revisaron los archivos modificados con ESLint y se construyó la imagen de producción del frontend.

El reporte y las capturas de `evidencias` registran los escenarios visuales efectivamente comprobados. La revisión de chat valida la integración y la respuesta automática disponible; no acredita una respuesta de un modelo externo.

- [Registro de los 18 escenarios visuales](evidencias/validacion-visual.json).
- [Asistente junto al gráfico](evidencias/asistente-lateral.jpg).
- [Panel en viewport móvil](evidencias/panel-movil.jpg).

La construcción final de producción y su verificación de TypeScript finalizaron correctamente. La imagen probada es `sigma-hu56-frontend:local`, con identificador `sha256:0bada36401696c161344f7b1c97234550ebefd23548e5fa9e20b7bf67daca030`. Docker Compose confirmó el frontend saludable en el puerto 3002.

Durante la revisión se corrigieron la pérdida de hilo al comparar orígenes, el acceso de la ayuda a gráficos no montados, el foco al plegar el panel, la presentación de rangos invertidos y los avisos técnicos del resumen sin IA. Los cambios no modifican los permisos ni habilitan proveedores externos.

## Límites observados

El panel se ajusta al viewport móvil probado de 390 × 844. La navegación global existente de la aplicación conserva su barra lateral y puede desbordar el contenido de fondo en ese tamaño. Rediseñar esa navegación compartida no forma parte de HU-56. La captura móvil permite distinguir ese límite del ajuste del panel.

La comparación por archivo conserva su comportamiento existente; la semilla visual no incluye los archivos originales ni un lote real de importación. El cambio no altera importaciones, umbrales, alertas ni cálculos de exposición.

Esta entrega corresponde al trabajo local en Ccasani. No cambia estados ni comentarios de Jira.
