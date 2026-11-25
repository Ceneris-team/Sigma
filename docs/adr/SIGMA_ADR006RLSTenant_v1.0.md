# ADR-006 · Aislamiento por tenant en PostgreSQL con RLS y rol de aplicación

Versión: 1.1. Fecha: 2026-11-20. Historia: HT-21 (código anterior HT-SA12) / SIG-261.
Catálogo (declarado): #69. Pendiente de cotejo con el CSV original (ver OBS-HT14-01).
Estado de implementación: **implementada en código** (rama `jorge`), aplicada y
probada en la base local; **no desplegada** en producción.
Estado de decisión: **implementada, pendiente de aceptación** del Arquitecto de Software.
Revisión: Arquitecto de Software y responsable de base de datos.
Implementación inicial: `f3f85583` (SIG-258 a SIG-261). Corrección de
DEF-HT21-01: registrada en el historial de `qa/correcciones` con el commit de esta corrección.
Sustituye: la propuesta de [ADR-001](SIGMA_ADR001RLS_v1.0.md), que la anticipaba.
Depende de: HT-20 ([organizaciones y `tenant_id`](../ht-20-organizaciones-tenant.md)).
Plantilla: [plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).

## Contexto

HT-20 dio a cada fila de negocio un `tenant_id` obligatorio (71 tablas en una base
completa: 61 de la migración 0117 y 10 posteriores), con claves compuestas que
impiden referencias entre organizaciones. Aun así, **qué filas se leen** dependía
solo de la aplicación: `filtroPrograma` y condiciones escritas a mano en cada
consulta. Un filtro olvidado bastaba para mostrar datos de otro cliente.

No es un riesgo teórico. Al comparar la API conectada como superusuario contra la
misma API sometida a RLS (648 peticiones GET, 6 sesiones, 16/11/2026, base local),
aparecieron fugas que ya existían:

| Endpoint | Sin RLS (hoy) | Con RLS |
|---|---|---|
| `GET /personal/export` | Exporta el personal de **todas** las organizaciones. | Solo el de la organización del usuario. |
| `GET /personal/proyectos-asignables` | Un usuario de CV ve 14 proyectos. | Ve sus 3. |
| `GET /monitoreo/fichas/revisadas-mias` | Usuarios de CV y MINSUR reciben una ficha de SM. | 0. |
| `GET /programas` | Cualquier usuario recibe los 5 espacios. | El suyo; el owner, todos. |

Restricciones del código, que el diseño debía respetar:

- **Dos clientes de BD**: postgres-js (token `DB`, 65 servicios) y `pg.Pool`
  (`db/client.ts`, 11 archivos). Los dos con pool y conexiones reutilizadas.
- El tenant de la petición vive en `AsyncLocalStorage` (`programaActual()`); el
  id del programa **es** el tenant (`programas.tenant_id = programas.id`).
- Hay trabajo legítimo que cruza organizaciones: resolver el espacio de la
  petición, login, cambio de espacio y refresh, el panel del owner, el webhook
  de RRHH, la aceptación de invitaciones, la retención programada y dos tareas
  de arranque.
- Las consultas de drizzle son perezosas: se ejecutan al hacer `await`, no
  cuando se construyen.

## Opciones

1. **Solo filtros de aplicación** (lo que había). Sin coste nuevo, pero cada
   consulta nueva puede olvidar el filtro; las fugas de arriba lo demuestran.
2. **RLS + `SET app.tenant_id`, con acceso de plataforma como `OR` en la
   política.** Una sola política, pero medido en `gas_lecturas`: el `OR` impide
   usar el índice por tenant y obliga a recorrer la tabla en **todas** las
   consultas, no solo en las de plataforma.
3. **RLS + `SET app.tenant_id`, con acceso de plataforma por un rol aparte que
   tiene su propia política.** Las consultas normales conservan el índice. Exige
   gestionar dos roles nuevos.
4. **RLS con un segundo rol con `BYPASSRLS`** para login y tareas. Más simple,
   pero esas rutas quedarían sin ninguna política y saltarse RLS sería un
   atributo del rol, no una decisión visible en el código.
5. **Esquema o base por cliente.** Mayor aislamiento operativo, pero multiplica
   migraciones, conexiones y respaldos, y rompe las operaciones de plataforma.
   Desproporcionado para el número actual de organizaciones.

Para fijar el contexto también se compararon dos formas:

- `SET LOCAL` dentro de una transacción por consulta, como sugería ADR-001:
  supone BEGIN + SET + consulta + COMMIT, es decir, 4 viajes por consulta.
- Fijarlo **en cada toma de conexión del pool**, siempre (también para vaciarlo):
  1 viaje extra como máximo, y la conexión nunca conserva el tenant anterior.

## Decisión

Se adopta la **opción 3**, con el contexto fijado en cada toma de conexión. La
autorización de la aplicación (JWT, permisos, módulos, filtros) **se mantiene**:
RLS es una segunda barrera, no la reemplaza.

**Base de datos**

- [0127_rls_tenant.sql](../../backend/drizzle/0127_rls_tenant.sql) (SIG-258):
  `ENABLE ROW LEVEL SECURITY` y la política `tenant_aislamiento` (`FOR ALL`,
  `USING` y `WITH CHECK`) en cada tabla con `tenant_id`. Toda política usa
  `sigma_tenant_permitido(tenant_id)`, que compara con
  `nullif(current_setting('app.tenant_id', true), '')::uuid`. Sin valor da `NULL`
  y no hay filas: **falla cerrado**. Un valor que no es UUID da error.
- [0128_rol_aplicacion_rls.sql](../../backend/drizzle/0128_rol_aplicacion_rls.sql) (SIG-259):
  - `sigma_app`: rol con el que conecta el backend. `NOSUPERUSER`,
    `NOBYPASSRLS`, `NOINHERIT` y **no es dueño de ninguna tabla**; la migración
    aborta si lo fuera. Tiene permisos de lectura y escritura sobre las tablas.
  - `sigma_plataforma`: sin login y sin `BYPASSRLS`. Ve todo mediante la
    política `plataforma_total`, que solo aplica a ese rol. `sigma_app` es
    miembro, pero, por `NOINHERIT`, la política solo le aplica tras
    `SET ROLE sigma_plataforma`.
- No se usa `FORCE ROW LEVEL SECURITY`: la aplicación no es dueña de las tablas,
  así que no le hace falta. El dueño (migraciones) no pasa por RLS, a propósito.
- [0135_retencion_vista_rls.sql](../../backend/drizzle/0135_retencion_vista_rls.sql):
  `retencion_recursos_vivos` usa `security_invoker=true` (PostgreSQL >= 15).
  Sus tablas se evalúan con los permisos y políticas del invocador; el dueño de
  la vista deja de permitir eludir RLS. Referencia:
  [CREATE VIEW de PostgreSQL](https://www.postgresql.org/docs/18/sql-createview.html).
  El verificador recorre dependencias de vistas, incluso indirectas, aunque no
  expongan `tenant_id`. Las vistas tenant de `public` deben usar esta opción.
- [0136_completar_politicas_rls.sql](../../backend/drizzle/0136_completar_politicas_rls.sql):
  activa RLS y completa ambas políticas donde falten, para cubrir tablas añadidas
  después de 0127/0128 o instaladas fuera de orden. No sustituye políticas existentes.
- **Tablas globales (OBS-63):** `usuarios` (incluye `password_hash`), `sesiones`
  (incluye `token_hash`), `organizaciones` y `auditoria_acciones` son legibles sin
  tenant por el diseño de HT-14. Este ADR no les atribuye aislamiento por RLS:
  requieren la autorización y filtros de aplicación. Es una limitación explícita
  del alcance, no una garantía de confidencialidad de esas tablas.

**Backend**

- [contexto-rls.ts](../../backend/src/db/contexto-rls.ts): `contextoRlsActual()`
  toma el tenant de `programaActual()`. `comoPlataforma(motivo, fn)` y
  `comoTenant(id, fn)` cambian el alcance de forma explícita. Las dos esperan el
  resultado **dentro** del alcance, porque drizzle es perezoso.
- [pools-rls.ts](../../backend/src/db/pools-rls.ts): `PoolRls` (para `pg`)
  sobrescribe `connect()`, que también usa `pool.query()`. El envoltorio de
  postgres-js reserva la conexión para cada consulta y fija el contexto en las
  transacciones. Ambos ejecutan, al tomar la conexión,
  `set_config('app.tenant_id', …)` y `set_config('role', …)` en una sola sentencia.
- Usos de plataforma (se listan con `grep -rn "comoPlataforma(" backend/src`):

  | Dónde | Por qué cruza organizaciones | Después |
  |---|---|---|
  | `ProgramaContextoService.recargar` | Resuelve el espacio antes de conocer el tenant. | — |
  | `AuthService.login / cambiarPrograma / refresh` | Decide a qué programa pertenece la sesión. | Siempre filtrado por usuario. |
  | `OwnerPlataformaInterceptor` (programas, configuracion-espacio) | El owner administra todos los espacios. | Solo si el rol es owner; los demás siguen con su tenant. |
  | Webhook `POST /ausencias/sync` | Ubica al trabajador por DNI o id. | El alta corre con `comoTenant` del trabajador. |
  | `InvitacionesService.aceptar` | Ubica el token de la invitación. | El alta corre con `comoTenant` de la invitación. |
  | Cron de retención | Lista los programas con trabajo. | Cada ejecución corre con `comoTenant` de su programa. |
  | Arranque: exportaciones interrumpidas y cola del bump | No hay petición. | — |

**Operación**

- `DATABASE_URL` → `sigma_app`. `DATABASE_URL_ADMIN` → dueño de las tablas, solo
  para migraciones y scripts (el runner y el verificador lo usan si existe).
- `npm run db:rol-app` habilita el login de `sigma_app` con
  `SIGMA_APP_DB_PASSWORD`, tomada del entorno y nunca del repositorio, y
  comprueba que queda aislado.

## Consecuencias

- **Un filtro olvidado ya no filtra datos entre clientes** cuando la app
  conecta como `sigma_app`: la base devuelve solo las filas del tenant, y nada
  sin contexto. Las fugas de la tabla anterior quedan corregidas por esto.
- **Cambia lo que ven algunos endpoints** (la tabla de Contexto). Es la
  corrección de una fuga, pero quien probaba con datos de varias organizaciones
  lo notará.
- **Coste**: postgres-js hace 1 viaje extra por consulta fuera de transacción;
  `pg` lo evita si la conexión ya tenía el mismo contexto. No se midió bajo
  carga.
- **Nuevas tablas con `tenant_id`**: deben activar RLS y crear las dos políticas
  en su propia migración. `db:verificar:organizaciones` y CI fallan si falta.
- **Scripts y seeds** que corran con `DATABASE_URL=sigma_app` sin contexto no
  ven ni escriben nada: deben usar `DATABASE_URL_ADMIN`.
- **Nuevo trabajo fuera de una petición** (crons, colas, webhooks) debe declarar
  `comoTenant` o `comoPlataforma`; si no, verá 0 filas (falla cerrado, no filtra).
- **Riesgo que se conserva**: `comoPlataforma` y `SET ROLE` están al alcance de
  `sigma_app`. Una inyección SQL podría fijar otro tenant o cambiar de rol: RLS
  protege contra olvidos, no contra SQL arbitrario. La defensa ante eso sigue
  siendo usar siempre consultas parametrizadas.
- **Observación**: un owner que cambia de espacio solo con la cabecera
  `X-Programa` (sin `cambiar-programa`) obtiene 404 en invitaciones, porque
  `resolverOrganizacion` prioriza el programa del JWT. El frontend alinea el JWT
  al entrar a un espacio, así que no ocurre en la app; antes de RLS ese caso
  mostraba en silencio las invitaciones de otro programa.
- Deuda: [DT-004](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md) queda
  implementada en código, pendiente de despliegue. DT-005 avanza (los dos pools
  comparten el contrato de contexto), pero consolidarlos sigue abierto.

## Evidencia y límites

### Corrección de DEF-HT21-01 · 20/11/2026

Prueba de desarrollo sobre copia desechable local (PostgreSQL 18.4), sin cambios
en la base original ni en producción. `test:ht21` pasa 16 comprobaciones sobre
73 tablas y una vista. `qa-ht21-vistas.ts` verifica 647 recursos: sin contexto 0,
por tenant 2 y 645 propios respectivamente, tenant sin recursos 0, plataforma 647.
El control negativo reproduce 647 filas expuestas y el verificador lo detecta;
también detecta una vista indirecta sin `tenant_id`. Los cambios de control se
revierten. Evidencias y límites de regresión:
[corrección HT-21](../../backend/qa/correcciones/HT-21/README.md).

### Evidencia histórica · 16/11/2026

Todo lo siguiente se ejecutó el 16/11/2026 en la base local `sigma_db`
(PostgreSQL 18.4) y en una base desechable que reproduce el workflow de CI.
**No se ejecutó contra producción.**

- **0 filas sin contexto**: `npm run test:ht21`
  ([qa-ht21-rls.ts](../../backend/scripts/qa-ht21-rls.ts)), 16 comprobaciones
  como `sigma_app`.
  - En local: 0 de 29 400 filas en las 69 tablas, por conexión directa, `PoolRls`
    y postgres-js, también tras reutilizar la conexión.
  - Controles positivos: el tenant ve exactamente sus filas y plataforma, todas.
  - Sin contexto, UPDATE y DELETE afectan 0 filas y el INSERT se rechaza.
- **La prueba detecta fugas**: con `sigma_tenant_permitido` cambiada a `true`,
  falló ("agentes_monitoreo: 58 filas sin contexto"); restaurada, pasó.
- **CI**: [tenant-organizaciones.yml](../../.github/workflows/tenant-organizaciones.yml)
  aplica 0127 y 0128, crea `sigma_app` con una clave de un solo uso y corre
  `test:ht21` antes del verificador. Simulado en local: 61 tablas, verde.
- **API completa como `sigma_app`**: 648 GET y 6 sesiones, comparadas con la API
  como superusuario. Login, `/auth/me`, permisos y JWT, idénticos. De las 15
  diferencias, 13 son las fugas corregidas de la tabla de Contexto (incluido
  `GET /programas` para no-owners) y 2 son `/usuarios/invitaciones` del owner
  por cabecera: la tabla 0124 falta en la base local y aplica la observación
  de Consecuencias.
- **Concurrencia**: 300 peticiones simultáneas de tres organizaciones, 0
  respuestas con datos de otra.
- **Índice**: `EXPLAIN` con contexto usa `idx_fichas_monitoreo_tenant`; con la
  opción 2, `gas_lecturas` pasaba a recorrido secuencial.
- **Pruebas existentes**: 27 suites y 253 tests de los módulos tocados, más 7
  tests nuevos en [contexto-rls.spec.ts](../../backend/src/db/contexto-rls.spec.ts).

Límites: no se probaron los crons ni el webhook de RRHH en ejecución real, solo
por revisión de código y tests. La base local no tiene las tablas de 0121
(plantillas) ni de 0124 (invitaciones), así que la aceptación de invitaciones no
se ejecutó de punta a punta. El documento HT-14
[AuthN/AuthZ](../arquitectura/SIGMA_ModeloAuthNAuthZ_v1.0.md) todavía describe RLS
como «no implementado»: es un entregable versionado y se actualiza en su próxima
versión.

## Verificación y revisión

Para aceptar la decisión:

1. Revisión del Arquitecto de Software de este ADR y del diseño de plataforma.
2. Despliegue en producción, con el backend detenido o en ventana:
   ```bash
   npm run db:migrate -- 0127_rls_tenant.sql
   npm run db:migrate -- 0128_rol_aplicacion_rls.sql
   npm run db:migrate -- 0135_retencion_vista_rls.sql
   npm run db:migrate -- 0136_completar_politicas_rls.sql
   SIGMA_APP_DB_PASSWORD=<secreto> npm run db:rol-app
   ```
   Luego `DATABASE_URL` → `sigma_app`, `DATABASE_URL_ADMIN` → dueño, reiniciar
   y correr `npm run test:ht21`, `npx ts-node scripts/qa-ht21-vistas.ts`
   y `npm run db:verificar:organizaciones`.
   Para revertir: el backend vuelve al rol anterior y se aplican
   `0128_…down.sql` y `0127_…down.sql`.
3. Medir el coste por consulta con la prueba de estrés vigente (k6) contra una
   instancia conectada como `sigma_app`.
4. Validación de criterios por QA (SIG-845).

Revisar este ADR al añadir otro cliente de BD o un pool, al crear trabajo fuera
de una petición, al cambiar el rol de conexión o al introducir una tabla global
que deba aislarse.
