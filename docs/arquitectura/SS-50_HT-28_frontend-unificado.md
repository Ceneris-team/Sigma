# SS-50 · HT-28 · Frontend único por espacio

Fecha de desarrollo: 14/12/2026. Historia: SS-50. Subtareas: SS-144, SS-145, SS-146 y SS-147.

El espacio usa `/espacios/[codigo]` y el mismo AppShell. El código del espacio identifica los datos; no elige componentes ni una aplicación diferente. El formulario y la exportación se eligen por `motorExport` (`excel_plantilla` o `pdf_descriptor`).

## Inventario (SS-144)

El inventario histórico `HT-26_inventario.json` registra los 45 movimientos de páginas y componentes ya integrados antes de esta entrega. No se atribuyen a SS-50 como cambios nuevos. Las comprobaciones actuales verifican que los archivos retirados no reaparezcan y que existan sus sustitutos compartidos.

| Área | Ubicación compartida / cambio de SS-50 |
| --- | --- |
| Captura de los 14 agentes | `frontend/app/(espacios)/espacios/[codigo]/(app)/campo/` |
| Cadenas, borradores, revisión, informes y sincronización | `frontend/components/fichas-plantilla/` |
| Formularios por motor | `FormularioExcel`, `FormularioDescriptor`, `SegunMotor` |
| Menú y acceso a módulos | `frontend/lib/menu-tenant.ts`, `modulos-rutas.ts` y `AppShell.tsx` |
| Exportadores de vibración, iluminación y sonometría | Seis servicios `*-cv-*` pasan a `*-plantilla-*`, con sus clases e inyección actualizadas |
| Plantillas Excel/PDF | Quince archivos `cadena-*-cv*.xlsx` pasan a `cadena-*-plantilla*.xlsx` |
| Contratos HTTP restantes | Ocho rutas con `-cv` pasan a `-plantilla` |

`SS-50_inventario.json` contiene cada ruta anterior y nueva, el commit base y SHA-256 original. Las quince plantillas conservan exactamente los mismos bytes. Los nombres legales, códigos de formularios, marcas e imágenes del cliente se mantienen como datos, sin crear rutas ni componentes por cliente.

## Navegación y retirada (SS-145 / SS-146)

`GET /configuracion-espacio/:codigo/navegacion` suministra módulos activos y visibles para el rol. El menú ordena esa lista, elimina duplicados y usa el mapa común de rutas. Una ruta secundaria también exige un módulo activo y visible. El proxy utiliza el mismo mapa para bloquear módulos desactivados. Los módulos que son pestañas conservan su presentación dentro de la página correspondiente.

No se agregan comprobaciones `codigo === 'CV'` al frontend. Un espacio distinto puede usar el mismo motor y los mismos formularios.

Rutas HTTP nuevas (prefijo `/monitoreo`):

| Método | Ruta canónica |
| --- | --- |
| GET | `/fichas/:id/export/vibracion-plantilla-excel` |
| GET | `/fichas/:id/export/vibracion-plantilla-pdf` |
| GET | `/fichas/:id/export/iluminacion-plantilla-excel` |
| GET | `/fichas/:id/export/iluminacion-plantilla-pdf` |
| GET | `/fichas/:id/export/sonometria-plantilla-excel` |
| GET | `/fichas/:id/export/sonometria-plantilla-pdf` |
| POST | `/vibracion-plantilla/extraer-pdf` |
| POST | `/fichas/vibracion-plantilla` |

Las rutas anteriores se retiran, sin aliases en el servidor. Los clientes deben publicar backend y frontend de esta entrega juntos y actualizar cualquier consumidor externo de esos ocho endpoints. Se conservan DTO, autor del guardado, guards, restricciones por motor, anotación de exportaciones y nombre de descarga.

Compatibilidad offline: los borradores de vibración ya guardados pueden contener el endpoint antiguo. `endpoints-pendientes.ts` lo convierte al canónico justo al sincronizar. No cambia fotos, DTO, identificadores del servidor ni claves de idempotencia. Las claves persistidas de IndexedDB y preferencias mantienen sus nombres históricos para recuperar trabajo existente.

## Verificación reproducible (SS-147)

Desde la raíz del repositorio:

```powershell
npm.cmd --prefix frontend run test:ht28
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run lint
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend run build
$env:SS50_PDF_EVIDENCIAS_DIR='.artifacts/ss50/pdfs'
npm.cmd --prefix backend test -- --runInBand ss50.spec.ts --json --outputFile=../.artifacts/ss50/jest-backend.json
npm.cmd --prefix frontend run test:ht28:e2e
```

El E2E compila y abre el frontend de producción con Next y Chromium/Edge reales y una API aislada de fixtures. Usa roles monitorista y gabinete en CV, más un segundo espacio, y comprueba los 14 agentes, regreso a Cadenas, menú, módulos apagados, revisión, histórico, borradores, cifrado offline y rutas de descarga. Los archivos de descarga de esa API son fixtures y no prueban generación de documentos. El build previo evita depender de la compilación de rutas durante la navegación y deja el detalle de preparación en `next.log`.

La suite backend sí ejecuta el renderer PDF real sobre las plantillas reales de vibración, iluminación y sonometría. Sustituye la consulta del workbook y la firma por dependencias de prueba: no certifica datos de PostgreSQL, identidad real ni una firma productiva. También verifica los contratos del controlador y sus guards.

La prueba offline interrumpe las peticiones del API y emite los eventos de conectividad en el navegador, manteniendo disponible el servidor Next. Comprueba la cola cifrada y su recuperación; no certifica la instalación del Service Worker ni la navegación con toda la red desconectada.

El control de lint ahora reconoce renombres de Git y compara cada archivo con su origen. Esto evita tratar toda la deuda previa de un servicio movido como si fuera nueva, y sigue bloqueando aumentos de errores por regla. Sus cuatro pruebas, junto con las 24 existentes del pipeline y del resumen Jest, están en `scripts/ci/`.

El workflow `frontend-unificado.yml` conserva el nombre del check `paridad`, corre en PR y push a `develop` y `main` y publica el inventario, informe E2E, capturas y reporte Jest como `ss50-frontend-unificado`. El CI general conserva lint, tipos, pruebas y builds completos. Los informes históricos de HT-26 no se sobrescriben al ejecutar `test:ht28:e2e`.

## Evidencia y cierre

Consultar `SS-50_validacion.md` para los resultados reales de esta entrega. El informe de navegador se guarda en `SS-50_e2e.json`; capturas y logs locales en `.artifacts/ss50/e2e/`; PDF de prueba en `.artifacts/ss50/pdfs/`.

Antes de marcar Terminado: enlazar el PR de SS-50 hacia develop, obtener una revisión aprobada, adjuntar la ejecución de Actions del SHA entregado y pedir la validación QA/PO. La ejecución local no acredita por sí sola esos pasos.
