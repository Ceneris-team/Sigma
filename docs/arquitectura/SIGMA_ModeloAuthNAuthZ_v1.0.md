# Modelo de autenticación y autorización de SIGMA

Versión: 1.0. Fecha: 2026-11-16. Historia: HT-14 / SIG-256 (código anterior HU-DOC15).
Referencia de catálogo declarada: #65 (sin verificar contra el CSV original).
Línea base: `2bcd28305b6f89aff0c616dedcc49a4f3deeae52` (rama `jorge`).
Estado: **elaborado, pendiente de revisión** del Arquitecto de Software.
Plantilla: [plantilla de arquitectura](../01_Plantillas_y_Estandares/SIGMA_PlantillaArquitectura_v1.0.md).
Vistas relacionadas: [modelo conceptual](SIGMA_ModeloConceptual_v1.0.md) ·
[mapa de integraciones](SIGMA_MapaIntegraciones_v1.0.md).

## Alcance y método

Se inspeccionaron `backend/src/modules/auth`, los guards globales de
`app.module.ts`, `common/guards`, el middleware de contexto de programa y el
catálogo RBAC (`db/rbac-catalogo.ts`). Los valores por defecto se citan del
código; los de producción dependen de variables de entorno no consultadas.

**Alcance aprobado:** JWT, refresh, roles y aislamiento por organización están
implementados. **SSO (RF-72) y RLS (ADR-001, RNF-19) no están implementados**;
se documentan como diseño objetivo, marcados «propuesto».

## 1. Autenticación (AuthN)

### 1.1 Credenciales locales

| Control | Implementación | Valor por defecto |
|---|---|---|
| Almacenamiento de contraseña | `bcrypt`, solo el hash en `usuarios.password_hash` | Costo 12 |
| Bloqueo por cuenta | `bloqueo-login.ts`: suma `intentos_fallidos`; al llegar al máximo fija `bloqueado_hasta`. No corta sesiones ya abiertas | 5 intentos → 15 min |
| Límite por IP | `limite-login.ts` (`LOGIN_LIMITE_IP`, `LOGIN_VENTANA_SEG`; `0` lo apaga). Con `REDIS_URL` el conteo es compartido entre instancias (`limite-login-redis.ts`, SS-274); sin ella, en memoria del proceso | 30 intentos / 60 s |
| Recuperación | `recuperacion-contrasena.ts`: token aleatorio, se guarda su SHA-256 en `usuarios.token_reset` con caducidad; al restablecer se revocan todas las sesiones | Envío por SMTP (INT-04) |
| Invitación | `invitaciones_organizacion`: token con hash SHA-256, 72 h, de un solo uso, revocable; al aceptar se crea la membresía con el rol invitado | |

### 1.2 Tokens: acceso JWT + refresh rotativo (HU-19)

```mermaid
sequenceDiagram
  autonumber
  participant N as Navegador
  participant B as Backend
  participant D as PostgreSQL
  N->>B: POST /auth/login (email, contraseña)
  B->>D: usuario, bloqueo, membresía del espacio
  B->>D: INSERT sesiones (hash del refresh, expira, espacio)
  B-->>N: Cookie sigma_token (JWT 15 min) + cookie sigma_refresh (opaco)
  N->>B: Petición con sigma_token
  B->>D: usuario activo, sesión(sid) activa, permisos_version
  B-->>N: 200 / 401
  N->>B: POST /auth/refresh (sigma_refresh)
  B->>D: UPDATE sesiones SET token_hash=nuevo WHERE token_hash=hash(viejo)
  alt refresh ya rotado (fuera de 30 s de gracia)
    B->>D: cerrar la sesión completa (reúso detectado)
    B-->>N: 401
  else válido
    B-->>N: JWT nuevo + refresh nuevo
  end
```

| Elemento | Detalle |
|---|---|
| JWT de acceso | HS256 con `JWT_SECRET` (en Secrets Manager). Vida `JWT_ACCESS_MINUTOS` = **15 min**. Viaja en cookie `sigma_token`; `Authorization: Bearer` solo como alternativa para herramientas. |
| Contenido del JWT | `sub`, `email`, `rolNombre`, `rolId`, `permisos[]`, `programaId`, `programaCodigo`, `permisosVersion`, `sid` (`jwt-payload.interface.ts`). El rol y los permisos son **los del espacio activo**, no globales. |
| Refresh token | 32 bytes aleatorios en cookie `sigma_refresh`; en BD solo su SHA-256 (`sesiones.token_hash`). Rota en cada uso. |
| Vida de la sesión | Se desliza: vence a los **7 días** sin uso y siempre a los **30 días** del login. Gracia de **30 s** para pestañas simultáneas. |
| Revocación inmediata | En cada petición `JwtStrategy.validate` comprueba: cuenta activa, sesión `sid` activa, JWT emitido después de `sesiones_revocadas_en`, y `permisos_version` igual a la de la BD. Un cambio de rol o un «cerrar en todos los dispositivos» invalida el token al momento. |
| Cookies | `HttpOnly`, `Secure` (salvo `COOKIE_SECURE=false`), `SameSite=Lax`. |
| Cambio de espacio | `POST /auth/cambiar-programa` reemite el JWT con el rol y permisos del espacio elegido. |

### 1.3 SSO corporativo — **propuesto** (RF-72 / SIG-143)

No hay código de OIDC, SAML ni proveedor externo de identidad. Diseño objetivo
para cuando se apruebe la historia:

1. Configuración **por organización**: proveedor (OIDC recomendado; SAML si el
   cliente lo exige), emisor, `client_id`, dominios de correo permitidos.
   El secreto del cliente va al gestor de secretos, nunca a `organizaciones.configuracion`.
2. Flujo Authorization Code + PKCE. El backend valida `iss`, `aud`, firma y
   `nonce`, y **resuelve la organización por la configuración, no por el correo**:
   un proveedor de otra organización no concede acceso cruzado (CA de RF-72).
3. Tras validar, SIGMA emite **su propio** JWT y refresh (sección 1.2); el token
   del proveedor no se usa como sesión.
4. Aprovisionamiento: primera entrada crea usuario + membresía con el rol inicial
   configurado; la política puede exigir SSO y deshabilitar contraseña local.
5. Riesgos: correos repetidos entre organizaciones (identidad global, ver B-01 del
   modelo conceptual) y cuentas locales que conservan contraseña tras activar SSO.

## 2. Autorización (AuthZ)

### 2.1 Cadena de control por petición

```mermaid
flowchart TB
  R[Petición HTTP] --> M[ProgramaContextoMiddleware<br/>resuelve el espacio: JWT o X-Programa solo para owner]
  M --> G1[MonitoristaScopeGuard<br/>mínimo privilegio del monitorista]
  G1 --> G2[JwtAuthGuard<br/>sesión obligatoria salvo @Public]
  G2 --> G3[ModuloActivoGuard<br/>módulo encendido y visible para el rol: 403]
  G3 --> G4[ProyectoDelProgramaGuard<br/>recurso :id de otro espacio: 404]
  G4 --> G5[Guards de controlador<br/>PermisosGuard · RolesGuard]
  G5 --> S[Servicio<br/>filtroPrograma en consultas]
  S --> DB[(PostgreSQL<br/>FK compuestas por tenant)]
```

| Capa | Pregunta que responde | Respuesta si falla |
|---|---|---|
| Middleware de contexto | ¿En qué organización/espacio actúa la petición? Sin JWT válido, `X-Programa` se ignora. | Contexto `null`: los listados no devuelven datos |
| `JwtAuthGuard` (global) | ¿Hay sesión válida? Todo nace protegido; `@Public()` es la excepción, vigilada por `endpoints-publicos.spec.ts`. | 401 |
| `ModuloActivoGuard` (global) | ¿El módulo está activo en el espacio y visible para el rol? (`programa_modulos`, `programa_rol_modulos`) | 403 |
| `ProyectoDelProgramaGuard` (global) | ¿El recurso del parámetro de ruta pertenece al espacio? (tabla `REGLAS`) | 404, para no confirmar que existe en otro cliente |
| `PermisosGuard` (`@RequierePermiso`) | ¿El rol tiene `modulo:accion`? Owner pasa siempre; roles híbridos se resuelven contra la BD. | 403 |
| `RolesGuard` (`@Roles`) | ¿El rol está en la lista? Sin bypass de owner. | 403 |
| Consultas | `filtroPrograma` / igualdad explícita de `programa_id` | Filas ajenas no aparecen |
| Base de datos | Claves compuestas `(padre_id, tenant_id)`: no se puede escribir un hijo con padre de otra organización | Error de integridad |

Endpoints públicos en la línea base (9): `GET /health`; `POST /auth/login`,
`/auth/refresh`, `/auth/logout`, `/auth/recuperar-contrasena`,
`/auth/restablecer-contrasena`; `POST /auth/invitaciones/consultar` y
`/aceptar`; `POST /ausencias/sync` (protegido por llave, ver INT-03).

### 2.2 Roles (RBAC)

Catálogo global en `roles`/`permisos`/`roles_permisos`; la asignación es **por
organización** en `usuario_programa_rol`. Un mismo usuario puede tener roles
distintos en espacios distintos.

| Rol | Alcance |
|---|---|
| `owner` | Dueño de la plataforma (Ceneris). Fuera del catálogo RBAC, sin membresía; entra a cualquier espacio con `X-Programa`. Superusuario en `PermisosGuard`; sujeto a módulos apagados. |
| `administrador` | Administración completa dentro de su organización. |
| `lider_proyecto` | Proyectos, cronograma, aprobación de informes. |
| `supervisor` | Composición de cuadrilla y modo híbrido; revisión de fichas. |
| `gabinete` | Generación y validación de informes. |
| `monitorista` | Fichas de campo y firmas; mínimo privilegio (`MonitoristaScopeGuard`). |
| `soporte_tecnico` | Equipos y calibraciones. |
| `aprobador_firmante` | Firma final de cadenas aprobadas (0101). |
| `solo_lectura` | Consulta. |

Permisos: 45 pares `modulo:accion` en `PERMISOS_BASE`. Modo híbrido: monitorista
y gabinete pueden prestarse al rol complementario con caducidad (cron cada 15 min).
RF-57 (roles propios por organización) está en backlog; hoy el catálogo es global.

### 2.3 Aislamiento multi-tenant y RLS

| Aspecto | Estado |
|---|---|
| Aplicación | Implementado: contexto por JWT, guards globales, `filtroPrograma` falla cerrado sin contexto (HT-20). |
| Integridad en BD | Implementado: `tenant_id NOT NULL` + FK compuestas en 71 tablas con la migración 0126 (ver modelo conceptual). |
| **RLS en PostgreSQL** | **No implementado** (sin `ENABLE ROW LEVEL SECURITY` ni `CREATE POLICY` en `backend/`). Propuesto en ADR-001. |

Diseño RLS propuesto (ADR-001, RNF-19):

```sql
-- Por cada tabla del manifiesto (ejemplo):
ALTER TABLE fichas_monitoreo ENABLE ROW LEVEL SECURITY;
ALTER TABLE fichas_monitoreo FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_aislado ON fichas_monitoreo
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
-- En cada transacción de la petición:
SELECT set_config('app.tenant_id', $1, true);  -- true = solo esta transacción
```

Condiciones antes de activarlo: rol de aplicación sin `BYPASSRLS` y que no sea
dueño de las tablas; contexto por transacción en **los dos** clientes
(`postgres` y `pg.Pool`); un rol operativo separado y auditado para el owner,
crons y migraciones; pruebas con dos organizaciones, contexto ausente y
reutilización de conexiones A→B.

## 3. Brechas y riesgos

- **A-01 · Sin RLS.** Un error en un filtro de lectura expone datos de otra
  organización; las FK compuestas solo protegen escrituras.
- **A-02 · Sin SSO.** Las organizaciones grandes no pueden imponer su política de
  identidad (MFA, bajas centralizadas).
- **A-03 · Webhook de RRHH sin organización — CORREGIDA** (ver I-01 del mapa de
  integraciones). Queda la llave global (RF-85).
- **A-04 · Owner superusuario con selector por cabecera.** Necesario para Ceneris,
  pero no queda registro específico del espacio consultado en `auditoria_acciones`;
  conviene auditar el cambio de espacio del owner.
- **A-05 · `COOKIE_SECURE=false`** permite JWT en claro; solo debe usarse en local.

## Evidencia

- [`sesiones.ts`](../../backend/src/modules/auth/sesiones.ts) · política de sesión y refresh.
- [`jwt.strategy.ts`](../../backend/src/modules/auth/strategies/jwt.strategy.ts) · validación por petición.
- [`jwt-payload.interface.ts`](../../backend/src/modules/auth/jwt-payload.interface.ts).
- [`auth.controller.ts`](../../backend/src/modules/auth/auth.controller.ts) · cookies y endpoints.
- [`bloqueo-login.ts`](../../backend/src/modules/auth/bloqueo-login.ts), [`limite-login.ts`](../../backend/src/modules/auth/limite-login.ts).
- [`app.module.ts`](../../backend/src/app.module.ts) · `APP_GUARD` y middleware.
- [`programa-contexto.middleware.ts`](../../backend/src/modules/programas/programa-contexto.middleware.ts).
- [`permisos.guard.ts`](../../backend/src/common/guards/permisos.guard.ts), [`modulo-activo.guard.ts`](../../backend/src/common/guards/modulo-activo.guard.ts), [`proyecto-del-programa.guard.ts`](../../backend/src/common/guards/proyecto-del-programa.guard.ts).
- [`rbac-catalogo.ts`](../../backend/src/db/rbac-catalogo.ts) · roles y permisos.
- [ADR-001](../adr/SIGMA_ADR001RLS_v1.0.md) · propuesta RLS.

## Comprobación de criterios

| Criterio HT-14 | Resultado | Evidencia |
|---|---|---|
| CA3 · AuthN/AuthZ con JWT, refresh, SSO, roles y RLS | Cumplido como documento. JWT, refresh y roles **implementados**; SSO y RLS documentados como **propuestos** porque no están en el código. | Secciones 1.2, 1.3, 2.2 y 2.3. |
| CA5 · Nombre, carpeta y plantilla | Cumplido con observación OBS-HT14-01 (ver modelo conceptual). | Plantilla de arquitectura v1.0. |
