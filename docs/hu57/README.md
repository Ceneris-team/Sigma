# HU-57 · Landing de presentación de SIGMA

Rama: **Ccasani**. Fecha: **11 de noviembre de 2026**.

La ruta pública `/` presenta SIGMA a clientes y visitantes. El acceso al software continúa en `/login`, en el mismo dominio de la instalación. La landing no consulta datos de clientes ni necesita una sesión.

## Diseño y contenido · SIG-839

Diseño claro con fondo suave, tipografía del proyecto, tonos verdes y azul oscuro. Se reutiliza `frontend/public/images/sigma-logo.png`. La portada explica el propósito de SIGMA y representa el recorrido campo → análisis → revisión → entregables mediante una ilustración hecha con código; está identificada como datos de ejemplo y no es una captura de datos reales.

Los textos se apoyan en el [brief comercial existente](../comercial/BRIEF_SIGMA_INGENIERO.md), sección «Disponible hoy». No se anuncian como disponibles las integraciones propuestas en «Siguiente versión», ni se incluyen cifras de ahorro, certificaciones, testimonios o clientes sin respaldo.

Contacto: `https://ceneris.com/`, indicado expresamente por el usuario. El correo `desarrollo@ceneris.com` procede del apartado «Contacto del cierre» del brief. No se inventan teléfono ni dirección. El sitio corporativo se abre en otra pestaña con aviso accesible; el correo abre el cliente de correo del visitante. La página no envía formularios ni mensajes por sí sola.

## Secciones y acceso · SIG-840 / SIG-841

| Criterio | Implementación |
|---|---|
| CA1 · Nombre, propósito y acceso | Marca SIGMA, encabezado «Del campo al informe. Todo conectado.», explicación y «Ingresar a SIGMA». |
| CA2 · Menú y destinos | Inicio, Funcionalidades, Beneficios y Contacto enlazan a secciones de la misma página. |
| CA3 · Explicación de la solución | Flujo de registro, análisis y entregables; beneficios de centralización y trazabilidad. |
| CA4 · Acceso al software | Los enlaces de acceso apuntan a `/login`; se conserva el comportamiento existente para usuarios con sesión. |
| CA5 · Contacto | Web corporativa indicada y correo documentado. |
| CA6 · Adaptación | Composición de dos columnas en escritorio, una columna y menú desplegable en celular; navegación con teclado y Escape. |

El proxy permite únicamente la ruta exacta `/` como presentación pública. La protección de las rutas del software conserva la sesión y el parámetro de regreso `next`. La landing usa estilos aislados para que el tema del área privada no altere el diseño público.

## Verificación · SIG-842

```powershell
node scripts/qa/hu57-smoke.mjs http://localhost:3002
```

La comprobación HTTP no envía cookies ni credenciales: valida la landing pública, sus destinos, el login y la redirección de rutas privadas. El script admite solo direcciones locales.

La revisión visual se registra en `evidencias`. Incluye navegación de secciones, acceso al software y adaptación del contenido y el menú a computadora, tableta y celular. La construcción de producción y ESLint se ejecutan sobre los archivos de esta HU.

Resultados: cinco comprobaciones HTTP aprobadas; ESLint sin errores; construcción de producción y TypeScript correctos. Se comprobaron escritorio de 1280 × 720, tableta de 768 × 1024 y celular de 390 × 844. También se revisó el ancho mínimo de 320 px: se corrigió el salto de línea del recorrido de etapas para evitar cortes.

- [Comprobaciones HTTP anónimas](evidencias/http.json).
- [Validación visual](evidencias/visual.json).
- [Portada de escritorio](evidencias/escritorio.jpg).
- [Página completa](evidencias/pagina-completa.jpg).
- [Celular](evidencias/celular.jpg) y [menú móvil](evidencias/menu-celular.jpg).
- [Tableta](evidencias/tableta.jpg).

Esta entrega es local. No publica el sitio en producción ni modifica Jira. Los cambios previos de HU-56 se conservan en la misma rama.

## SS-48 · Revisión de la landing para clientes

La página pública conserva Inicio, Funcionalidades, Beneficios y Contacto. En
celular, el botón **Ingresar** queda visible en la cabecera con el menú cerrado.
El menú se puede desplazar en pantallas bajas. Al elegir una sección el menú se
cierra y el foco pasa a esa sección. Escape cierra el menú y devuelve el foco al
botón que lo abrió.

Con el frontend en ejecución y las dependencias del backend instaladas, ejecuta
desde la raíz del repositorio:

```powershell
$env:SS48_BROWSER_CHANNEL = 'msedge'
node scripts/qa/ss48-landing.mjs http://127.0.0.1:3000
node scripts/qa/hu57-smoke.mjs http://127.0.0.1:3000
```

La prueba de navegador recorre las cuatro secciones, comprueba el menú móvil con
teclado y verifica que **Ingresar a SIGMA** abre el formulario en `/login`.
El informe y las capturas quedan en `.artifacts/ss48/`. Si no se configura el
canal de Edge, la prueba usa el Chromium instalado por Playwright.

El 18 de diciembre de 2026 pasaron las cinco comprobaciones HTTP y los cinco
escenarios de Edge. Se probaron escritorio (1440 × 900), tableta (768 × 1024),
celular (390 × 844), celular estrecho (320 × 640) y celular horizontal
(667 × 260). El alcance de la comprobación de acceso fue abrir el formulario
de inicio de sesión.
