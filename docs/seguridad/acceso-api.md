# Acceso a la API de SIGMA

Para publicar una operación, identifica la credencial, el espacio, el módulo, el permiso y los recursos que toca. Una ruta visible en la interfaz puede seguir restringida en la API. El [modelo de autenticación y autorización](../arquitectura/SIGMA_ModeloAuthNAuthZ_v1.0.md) describe la arquitectura general.

## Sesión y excepciones públicas

El [registro global](../../backend/src/app.module.ts) activa la protección JWT por defecto. Reservar `@Public()` para el método que lo requiera. La [lista de excepciones y su prueba](../../backend/src/modules/auth/endpoints-publicos.spec.ts) es la referencia para consultar los métodos y rutas exactos.

| Familia | Qué verificar al revisar un cambio |
| --- | --- |
| Inicio, cierre y renovación de sesión | Validar la credencial propia de cada operación, incluida la cookie de renovación. |
| Recuperación e invitaciones | Comprobar límites, caducidad y consumo único al completar la operación. La solicitud de recuperación debe responder igual para correos registrados y desconocidos. |
| Integraciones | Validar la credencial de la fuente. Una integración sin JWT de usuario sigue necesitando autenticación propia. |
| Verificación documental | Limitar la respuesta al resultado de verificación y evitar exponer la cadena completa. |
| Salud del servicio | Excluir datos de negocio, credenciales y detalles internos. |

Al proponer una excepción, documentar qué la autentica o por qué puede ser anónima, qué devuelve y qué controles limitan su uso. Revisar la lista de excepciones junto con los casos negativos.

## Espacio y autorización

El [middleware de programa](../../backend/src/modules/programas/programa-contexto.middleware.ts) obtiene el espacio de la sesión. Solo considera `X-Programa` para un `owner` autenticado. Sin JWT válido, la cabecera no establece el espacio. El código de la URL de la interfaz tampoco concede acceso.

Orden de los controles globales en [AppModule](../../backend/src/app.module.ts):

1. `MonitoristaScopeGuard` aplica las restricciones de alcance del monitorista.
2. `JwtAuthGuard` valida la sesión salvo las excepciones declaradas.
3. [ModuloActivoGuard](../../backend/src/common/guards/modulo-activo.guard.ts) comprueba el módulo del espacio y su visibilidad para el rol efectivo.
4. [RolTenantPermisosGuard](../../backend/src/modules/roles-tenant/rol-tenant-permisos.guard.ts) comprueba los permisos del perfil restringido cuando corresponda.
5. [ProyectoDelProgramaGuard](../../backend/src/common/guards/proyecto-del-programa.guard.ts) verifica la pertenencia de los recursos cubiertos por sus reglas.

### Elegir el módulo

- Declarar `@RequiereModulo` en el controlador cuando sus operaciones compartan requisito. El método puede sustituir las claves de la clase. Sin claves, el guard de módulo deja continuar y permanecen los demás controles.
- Con varias claves basta una que esté activa y visible para el rol efectivo. Por ejemplo, una lectura de opciones compartida por fichas y catálogos puede aceptar ambos módulos. Revisar por separado la operación de editar opciones.
- Un módulo requerido sin espacio o sin ninguna clave activa produce 403, también para el propietario. El propietario está exento de la ocultación por rol. Para los demás usuarios importa el rol efectivo, incluida una reasignación temporal vigente.
- Ocultar un módulo al rol mediante la configuración del espacio afecta a la API. Ocultar un botón en la interfaz por sí solo no protege la operación.

### Aislar los datos

Usar los [filtros del contexto](../../backend/src/common/programa-contexto.ts) en listados, búsquedas y exportaciones. Al añadir una ruta con identificadores en URL o cuerpo, comprobar que las reglas del guard cubren el recurso y que la consulta mantiene el alcance del espacio. Revisar las relaciones entre proyecto, agente y organización, incluso cuando dos organizaciones usan nombres iguales. Consultar también la [decisión sobre RLS](../adr/SIGMA_ADR006RLSTenant_v1.0.md).

## Matriz mínima de regresión

| Caso | Resultado esperado |
| --- | --- |
| Ruta protegida sin sesión válida | 401 en la ruta protegida por JWT. |
| Sesión ordinaria con cabecera de otro espacio | Se conserva el ámbito de la sesión. |
| Ruta con módulo requerido sin espacio o con módulo apagado | 403. |
| Rol con todas las claves activas ocultas | 403 salvo la excepción del propietario. |
| Clave activa y visible, pero permiso de operación insuficiente | La operación sigue restringida. |
| Recurso de otro espacio cubierto por el guard de pertenencia | 404 sin revelar sus datos. |
| Listado o exportación con datos de dos espacios | Solo aparecen registros del espacio autorizado. |

Desde la raíz, ejecutar las pruebas de los controles afectados:

```sh
npm --prefix backend run test:ci -- "endpoints-publicos|modulo-activo.guard|proyecto-del-programa.guard|rol-tenant-permisos.guard"
```

Estas pruebas verifican controles específicos. Para una ruta nueva, probar además la operación real con dos espacios y comprobar el contenido de la respuesta o del archivo.
