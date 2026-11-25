# HU-20 · Roles y permisos por tenant

SIG-286, SIG-287 y SIG-288 · 2026-11-23.
Implementación local; pendiente aplicar la migración y verificarla en PostgreSQL.

## Qué cambia

- `roles_tenant` guarda nombre, etiqueta, descripción, permisos, estado y versión
  para cada organización. Los nombres son únicos dentro de ese tenant.
- `roles_tenant_asignaciones` vincula usuario, espacio y rol propio con FK
  compuestas que impiden referencias a otra organización.
- La migración **0143_roles_tenant.sql** precarga las bases en tenants existentes
  y añade un trigger para precargarlas al crear nuevas organizaciones.
- Owner sigue siendo identidad de plataforma. El administrador base está protegido
  para conservar acceso administrativo.
- Precarga, creación, edición, desactivación, reactivación y asignación se auditan.
  Las escrituras administrativas y su auditoría comparten transacción.

## Roles propios y autorización

Se conservan las plantillas funcionales globales porque los flujos de negocio
dependen de monitorista, supervisor, líder, etc. Los roles propios son variantes
de esas plantillas, con nombre visible propio y un subconjunto de sus permisos.
No se concede un permiso ajeno a la plantilla ni se usa owner/administrador como
plantilla de un rol propio.

La asignación exige un usuario activo perteneciente al espacio y la misma
plantilla funcional. Para cambiar de función se usa primero el flujo existente
de Usuarios. Asignar de nuevo la base retira el efecto de la variante.

Login, cambio de espacio, refresh y cada validación de JWT consultan el perfil
vigente. Desactivar el rol corta su autorización sin esperar a que venza el token.
Los permisos vigentes reemplazan los anteriores y no se suman a los del JWT.
Las respuestas de identidad y permisos incorporan el perfil del tenant.

Un guard global adicional evita heredar facultades por el nombre del rol:
los perfiles propios o bases editadas solo ejecutan operaciones con permiso
explícito presente en su lista. Una operación de negocio sin permiso delegable
declarado devuelve 403. Identidad propia y navegación siguen disponibles con
sus controles de pertenencia. Antes de delegar un endpoint sin permiso explícito,
debe declararse y revisarse ese permiso; no se infiere por la ruta o por ser GET.

Las bases intactas conservan el funcionamiento de híbridos. Un perfil propio o
base editada no recupera permisos retirados por activar el modo híbrido.

## Backoffice y API

En **Usuarios → Roles de la organización** se crean, editan, desactivan, reactivan
y asignan roles; también se consulta la auditoría.

Prefijo: `/configuracion-espacio/:codigo/roles-tenant`.
Todos los endpoints exigen sesión, owner/administrador y `roles:gestionar`.
El servicio valida el espacio autorizado y obtiene su tenant desde la BD.

| Método y ruta | Uso |
|---|---|
| GET / | Roles del tenant, plantillas de plataforma y asignaciones del espacio |
| POST / | Crear: nombre, etiqueta, descripción, rolBaseId y permisos |
| PATCH /:id | Editar o cambiar activo; la plantilla es inmutable |
| PUT /:id/usuarios/:usuarioId | Asignar variante compatible o volver a la base |
| GET /:id/historial | Consultar auditoría del rol del tenant |

Un UUID de otro tenant no se edita ni se consulta: se responde 404.
Ambas tablas tienen RLS de tenant y política de plataforma separada.
Las consultas también filtran explícitamente por tenant. Las plantillas globales
son definiciones de plataforma, nunca roles personalizados de otro cliente.

## Validaciones realizadas

- 38 pruebas backend aprobadas: servicio y guard de roles propios, regresiones de
  acceso de usuarios, versiones de permisos y superficie pública.
- Comprobaciones de tipos en backend y frontend.
- Cadena de migraciones: 154 archivos, con prefijos únicos y ordenados.
- Pruebas del servicio con adaptadores simulados de los dos clientes PostgreSQL.
  Comprueban filtros y decisiones, no prueban RLS ni triggers en una base real.

Desde backend:

```powershell
node node_modules/jest/bin/jest.js --runTestsByPath src/modules/roles-tenant/roles-tenant.spec.ts src/modules/roles-tenant/rol-tenant-permisos.guard.spec.ts src/modules/auth/endpoints-publicos.spec.ts src/modules/auth/permisos-version.spec.ts src/modules/usuarios/usuarios.service.acceso.spec.ts --runInBand --reporters=default
npm run typecheck
npm run db:verificar-migraciones
```

## Puesta en marcha y comprobación pendientes

Aplicar `npm run db:migrate` mediante el procedimiento del entorno y el rol
de migraciones **antes de arrancar esta versión**: autenticación necesita las
tablas nuevas. Esta tarea no ejecutó migraciones contra bases reales.

QA debe comprobar en una base de pruebas:

1. Crear dos tenants: cada uno nace con bases propias, sin owner local.
2. Crear nombres iguales en ambos y verificar que no se comparten filas.
3. Intentar listar, editar, asignar y consultar auditoría de otro tenant.
4. Asignar variante a cuenta compatible; probar permiso concedido, retirado y
   endpoint sin permiso explícito.
5. Editar con sesión abierta, desactivar, reactivar y volver a asignar la base.
6. Verificar FK cruzadas, RLS con sigma_app y rollback si falla la auditoría.
7. Recorrer visualmente el panel y validar etiquetas, estados e historial.

La migración, persistencia real, RLS, trigger y recorrido visual quedan pendientes.
Las pruebas simuladas no cierran por sí solas los criterios del padre.

