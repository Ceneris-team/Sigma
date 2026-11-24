# HU-22 / SIG-85 — Catálogos maestros de la organización

Revisión local del 23/11/2026. Subtareas: SIG-406, SIG-407 y SIG-408.
Esta historia corresponde a datos maestros; no al catálogo de detectores SIG-799–802.

## Entrega y alcance

- **SIG-406:** gestión de opciones por espacio e intercambio XLSX; botones Importar Excel y Exportar Excel en Catálogos. PATCH, DELETE y la importación con ID consultan por ID **y programa de la petición**. Un ID de otro espacio no permite modificar, desactivar ni importar sobre esa fila (DEF-23).
- **SIG-407:** DELETE conserva la opción y cambia activo a false. La pantalla ofrece Desactivar y Reactivar y muestra las inactivas. Las listas para fichas nuevas filtran las inactivas; una lista configurada completamente desactivada no recupera automáticamente los valores iniciales. Las fichas ya guardadas conservan sus textos.
- **SIG-408:** alta, modificación, baja, reactivación e importación registran usuario, registro, antes/después y programa en auditoria_acciones. Cada cambio y su auditoría se confirman en la misma transacción. La exportación también deja un evento.
- La validación REST rechaza orden fuera del entero de PostgreSQL, fracciones y valores null antes de consultar la base.

La entrega local existente incluye EPP, NRR, calibradores, áreas, superintendencias y actividades como opciones de fichas en catalogo_opciones. Monitoristas y supervisores utilizan las cuentas y fichas de personal existentes, con su Excel desde Usuarios del espacio; su desactivación conserva los identificadores de cuenta y personal y revoca sesiones. No se crea un segundo padrón de personas ni un inventario independiente de calibradores.

## Contrato de opciones y Excel

| Operación | Ruta | Comportamiento |
|---|---|---|
| Consultar todos | GET /catalogos | Opciones del espacio, incluidas inactivas para administración |
| Consultar campo | GET /catalogos/:campo | Solo activas; incluirInactivas=true permite consultar su estado |
| Crear | POST /catalogos/:campo | Crea una opción del espacio |
| Modificar/reactivar | PATCH /catalogos/opciones/:id | Actualiza únicamente una opción del espacio |
| Desactivar | DELETE /catalogos/opciones/:id | Conserva la fila; mantiene la respuesta compatible eliminado=true |
| Exportar | GET /catalogos/exportar | XLSX, incluidas inactivas e IDs, sin caché HTTP |
| Importar | POST /catalogos/importar | Multipart, campo archivo, XLSX hasta 5 MB y 500 filas |

Hoja exportada **Catálogos**. Columnas: ID, Campo, Valor, Orden, Activo.
Campo y Valor son obligatorias. Una fila sin ID crea una opción o actualiza la coincidencia exacta Campo/Valor del mismo espacio; con ID modifica esa opción. No se puede cambiar de campo usando un ID existente.
Activo admite Sí/No y equivalentes booleanos; omitir Orden o Activo mantiene el valor anterior o usa 0/true en altas. No se admiten fórmulas, encabezados duplicados o desconocidos ni identificadores inválidos. El archivo completo se revierte si falla una fila; el mensaje indica su número.

Personal: GET /usuarios/personal-maestro/exportar y POST /usuarios/personal-maestro/importar.
Hoja Personal, columnas ID, Rol, Nombres, Apellidos, Email, DNI, Activo y Contrasena.
Solo monitorista y supervisor; las altas requieren contraseña inicial y el monitorista necesita DNI. No se exportan contraseñas ni hashes, ni se cambia el rol o contraseña de cuentas existentes desde Excel. Hasta 50 altas por archivo; este importador devuelve resultados y errores por fila y **no es atómico para todo el archivo**, a diferencia del de opciones.

## Autorización y observaciones de QA

La historia solicita gestión por Administrador del cliente. El código local la permite al administrador, al supervisor y al owner para opciones; mantiene la gestión de cuentas en owner/administrador. La decisión del PO sobre OBS-75 y la suficiencia de las opciones actuales frente a entidades independientes (OBS-76) sigue sin aprobación registrada. Los roles propios con permisos reducidos de HU-20 conservan su política de denegar operaciones sin permiso delegable explícito.

La migración local 0145 configura la visibilidad de Catálogos; requiere aplicar la cadena de migraciones antes de validar el entorno completo. No se ejecutaron migraciones sobre la base existente ni se verificó RLS de producción.

## Comprobaciones ejecutadas

Comando desde backend:

```powershell
npx jest --runInBand --runTestsByPath src/modules/catalogos/libro-catalogos.spec.ts src/modules/catalogos/catalogos-sql-aislado.integration.spec.ts src/modules/usuarios/usuarios.service.acceso.spec.ts src/modules/auth/endpoints-publicos.spec.ts
```

**33 pruebas aprobadas**, en cuatro suites:

| Suite | Casos | Evidencia |
|---|---:|---|
| libro-catalogos.spec.ts | 17 | XLSX, fórmulas, límites, entradas inválidas y autorización de los cinco métodos de escritura/intercambio |
| catalogos-sql-aislado.integration.spec.ts | 5 | SQL real, bajas conservadas, auditoría, DEF-23, exportación/reimportación y rollback |
| usuarios.service.acceso.spec.ts | 7 | Aislamiento administrativo y baja lógica del monitorista; dobles de base de datos |
| endpoints-publicos.spec.ts | 4 | Regresión de la superficie pública |

Las cinco pruebas SQL crean únicamente tablas temporales dentro de transacciones con rollback, usando PostgreSQL local y sin tocar datos de negocio. Comprueban el filtro explícito incluso sin RLS; **no sustituyen** la comprobación de políticas y triggers tenant reales.

- CP-197 / DEF-23: actualización, baja e importación de ID ajeno rechazadas; fila ajena intacta y sin auditoría de cambios.
- CP-198: fila conservada tras la baja; desaparece de las opciones activas y puede reactivarse.
- CP-199: eventos reales de crear, modificar y desactivar con actor y antes/después.
- CP-200/201: archivo XLSX legible, incluye inactivas; reimportación conserva IDs.
- CP-202: fila inválida revierte tanto las altas anteriores del archivo como su auditoría.
- Typecheck de backend y frontend: aprobado.

**Comprobación integral pendiente:** catalogos-maestros.integration.spec.ts se intentó y falló antes de ejecutar el flujo porque la base local no tiene programas.tenant_id. Esta suite también cubre el Excel de personas y requiere el esquema migrado. No se ocultó el fallo ni se migró la base compartida automáticamente.

No se ejecutaron Playwright, la regresión completa ni pruebas en producción. La equivalencia con los casos oficiales CP-197–202 describe la cobertura local, no una reaprobación de QA ni el cierre de Jira. Los cambios siguen en el árbol de trabajo; este documento no acredita un commit ni una subida a develop.

