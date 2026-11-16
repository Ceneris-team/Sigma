# Modelo conceptual multi-tenant de SIGMA

Versión: 1.0. Fecha: 2026-11-16. Historia: HT-14 / SIG-254 (código anterior HU-DOC15).
Referencia de catálogo declarada: #63 (sin verificar contra el CSV original).
Línea base: `2bcd28305b6f89aff0c616dedcc49a4f3deeae52` (rama `jorge`).
Estado: **elaborado, pendiente de revisión** del Arquitecto de Software.
Plantilla: [plantilla de arquitectura](../01_Plantillas_y_Estandares/SIGMA_PlantillaArquitectura_v1.0.md).

## Alcance y método

Se inspeccionó el esquema Drizzle (`backend/src/db/schema/*.ts`), el inventario
de tablas con dueño ([`tenant-manifest.ts`](../../backend/src/db/tenant-manifest.ts))
y la documentación de HT-20 ([organizaciones y tenant](../ht-20-organizaciones-tenant.md)).
Las relaciones de pertenencia se extrajeron de las llamadas a `restriccionesTenant`.
No se consultó una base desplegada; los conteos corresponden al código.

El modelo es **conceptual**: agrupa las 82 tablas del esquema en entidades de
negocio. No sustituye al esquema físico ni enumera columnas.

## Principio rector: Organización como raíz

1. **Organización** (`organizaciones`) es la raíz de propiedad de todos los datos
   de negocio. Cada fila de negocio tiene `tenant_id NOT NULL` con FK a ella
   (`ON DELETE RESTRICT`): no se puede borrar una organización con datos.
2. **No hay tenant por defecto.** Un alta sin dueño explícito ni padre del que
   derivarlo se rechaza (`columnaTenant()` en
   [`tenant.ts`](../../backend/src/db/schema/tenant.ts) y triggers de 0117).
3. **La pertenencia es transitiva y verificada por la base.** Cada hijo referencia
   a su padre con clave compuesta `(padre_id, tenant_id)`, así un hijo no puede
   apuntar a un padre de otra organización aunque un servicio omita la validación.
4. **El tenant de una fila es inmutable.** Mover datos entre clientes exige un
   procedimiento explícito, fuera del flujo de edición.
5. **Las identidades son globales; la pertenencia no.** Un usuario existe una vez
   en la plataforma y entra a cada organización mediante una membresía con rol.

## Vista conceptual

```mermaid
erDiagram
    ORGANIZACION ||--|| ESPACIO_PROGRAMA : "extiende (tenant_id = id)"
    ORGANIZACION ||--o{ INVITACION : emite
    ORGANIZACION ||--o{ MEMBRESIA : concede
    USUARIO ||--o{ MEMBRESIA : "participa con rol"
    ROL ||--o{ MEMBRESIA : asigna
    ROL }o--o{ PERMISO : agrupa
    USUARIO ||--o{ SESION : abre
    ESPACIO_PROGRAMA ||--o{ CONFIG_ESPACIO : "módulos, roles visibles, agentes"
    ESPACIO_PROGRAMA ||--o{ CLIENTE : registra
    ESPACIO_PROGRAMA ||--o{ SEDE_MINERA : registra
    ESPACIO_PROGRAMA ||--o{ AGENTE_MONITOREO : cataloga
    ESPACIO_PROGRAMA ||--o{ PERSONAL : emplea
    ESPACIO_PROGRAMA ||--o{ EQUIPO : posee
    ESPACIO_PROGRAMA ||--o{ MONITOREO_GASES : importa
    CLIENTE ||--o{ PROYECTO : contrata
    SEDE_MINERA ||--o{ PROYECTO : ubica
    PROYECTO ||--o{ PLANIFICACION : "alcance, metas, cronograma"
    PROYECTO ||--o{ FICHA_MONITOREO : registra
    PROYECTO ||--o{ CADENA_CUSTODIA : agrupa
    PROYECTO ||--o{ INFORME : emite
    PERSONAL ||--o{ JORNADA_PERSONAL : "jornadas, ausencias, HE"
    PERSONAL |o--o| USUARIO : "puede tener cuenta"
    EQUIPO ||--o{ CALIBRACION : certifica
    FICHA_MONITOREO ||--o{ EVIDENCIA_FICHA : "fotos, firmas, archivos"
    CADENA_CUSTODIA ||--o{ FICHA_MONITOREO : contiene
    INFORME ||--o{ VERSION_INFORME : versiona
```

## Entidades conceptuales

| Entidad | Tablas físicas | Dueño | Notas |
|---|---|---|---|
| Organización | `organizaciones` | — (raíz) | `plan`, `estado`, `configuracion`. Conserva el UUID del antiguo programa. |
| Espacio / Programa | `programas` | Organización | Relación 1:1 hoy (`programas_tenant_identidad_check`: `tenant_id = id`). Mantiene URLs, JWT, presets y módulos. `ia_habilitada` decide el envío a IA. `es_demo` marca islas de prueba. |
| Configuración del espacio | `programa_modulos`, `programa_rol_modulos`, `programa_agentes`, `catalogo_opciones`, `notificaciones_espacio`, `plantillas_entregables`, `exportacion_columnas_agente`, `regimenes_laborales` | Organización | Lo que cada organización activa, ve y personaliza. |
| Invitación | `invitaciones_organizacion` | Organización | Token con hash y caducidad de 72 h; única por `(tenant, email)`. |
| Membresía | `usuario_programa_rol` | Organización | Rol del usuario dentro de la organización. El owner de plataforma no tiene fila. |
| Usuario | `usuarios`, `push_tokens` | **Global** | Identidad única por email. `programa_id` es el espacio por defecto, no el dueño de datos. |
| Sesión | `sesiones` | **Global** | Refresh rotativo; guarda el espacio activo de la sesión. |
| Rol y Permiso | `roles`, `permisos`, `roles_permisos` | **Global** | Catálogo RBAC de plataforma (ver SIG-256). |
| Cliente | `clientes` | Organización | Minera contratante; RUC único por organización. |
| Sede minera | `sedes_mineras`, `sedes_config_mensual`, `tipos_habilitacion` | Organización | Unidad donde se ejecuta el servicio. |
| Agente de monitoreo | `agentes_monitoreo` | Organización | Ruido, polvo, gases, vibración, etc. |
| Personal | `personal`, `personal_sap`, `personal_habilitaciones`, `personal_historial_disponibilidad` | Organización | DNI y código SAP únicos **dentro** del tenant. |
| Jornada del personal | `jornadas_campo`, `ausencias`, `horas_extra_solicitudes`, `ajustes_descanso` | Organización (vía Personal) | |
| Proyecto | `proyectos`, `proyectos_historial`, `proyecto_personal`, `proyecto_sustentos`, `contadores_codigo_proyecto` | Organización | Une Cliente + Sede + Espacio. |
| Planificación | `proyecto_alcance_servicio`, `proyecto_alcance_agentes`, `proyecto_metas_monitoreo`, `cronograma_bloques`, `cronograma_dias`, `evaluaciones_programadas`, `proyecto_headcount*` | Organización (vía Proyecto) | |
| Equipo | `tipos_equipo`, `equipos`, `proyecto_equipos`, `equipos_historial_estado`, `equipos_fuente_vibracion` | Organización | |
| Calibración | `certificados_calibracion`, `alertas_vencimiento` | Organización (vía Equipo) | |
| Ficha de monitoreo | `fichas_monitoreo`, `historial_ficha`, `contadores_codigo_ficha` | Organización (vía Proyecto) | Registro de campo. |
| Evidencia de ficha | `ficha_fotos`, `ficha_firmas`, `ficha_archivos_equipo` | Organización (vía Ficha) | Contiene **firmas** (ver DFD, SIG-257). |
| Cadena de custodia | `cadenas_custodia`, `cadena_custodia_items` | Organización (vía Proyecto) | |
| Informe | `informes`, `informe_versiones`, `exportaciones_excel` | Organización (vía Proyecto) | |
| Monitoreo de gases | `gas_importaciones`, `gas_lecturas`, `gas_lectura_fuentes`, `gas_detectores`, `gas_umbrales`, `gas_justificaciones`, `gas_alarma_justificaciones`, `gas_registro_seguridad`, `gas_analisis_ia`, `gas_archivos_originales` | Organización | Exportes de detectores (Blackline, ALTAIR). |
| Comercial | `oportunidades_comerciales` | Organización | |
| Retención | `retencion_*` (5 tablas) | Organización | Con `tenant_id` desde 0126 (B-02 corregida). |
| Plataforma | `modulos`, `modulo_dependencias`, `presets_ficha`, `auditoria_acciones` | **Global** | Definiciones técnicas y auditoría transversal. |

Conteo con la migración 0126: **71 tablas con `tenant_id`** (61 de
`TABLAS_NEGOCIO` + 10 de `TABLAS_TENANT_POSTERIORES_A_0117`), 1 raíz y 10 tablas
globales sin `tenant_id` (identidad, sesiones, RBAC, auditoría y plataforma).
En la línea base eran 65 y 16; la diferencia son las 6 tablas de B-02.

## Datos sensibles por entidad

Se marcan aquí para que el DFD (SIG-257) use las mismas entidades.

| Clase | Dónde vive | Observación |
|---|---|---|
| Salud ocupacional | `ausencias` (tipo `enfermedad`, `motivo`, documento de respaldo), `personal_habilitaciones` (PDF adjunto por tipo de habilitación de la sede), resultados de exposición en `fichas_monitoreo` y `gas_lecturas` asociados a una persona | Los EMO no se almacenan en SIGMA (retirados por `0108_quitar_emos.sql`). La exposición individual es dato de salud cuando se asocia a un DNI. Si un tipo de habilitación es una aptitud médica, su PDF también lo es (depende del catálogo de cada sede). |
| Firmas | `ficha_firmas`, `usuarios.firma_imagen_url`, firmas incrustadas en informes PDF | Imagen de firma manuscrita y firma del aprobador. |
| Identificación personal | `personal` (DNI, nombres), `personal_sap`, `usuarios.email` | |
| Credenciales | `usuarios.password_hash`, `sesiones.token_hash`, `invitaciones_organizacion.token_hash`, `usuarios.token_reset` | Solo hashes; nunca el valor. |

## Observado vs. propuesto

| Aspecto | Observado en la línea base | Propuesto / alcance aprobado |
|---|---|---|
| Raíz | `organizaciones` con FK desde 71 tablas (con 0126). | Igual. |
| Organización ↔ Espacio | 1:1 forzado por check. | Si el alcance comercial pide varias áreas por cliente, relajar a 1:N retirando el check (requiere ADR). |
| Aislamiento de lectura | Filtros de aplicación por programa del JWT; claves compuestas en escritura. | RLS como defensa adicional (ADR-001, RNF-19); detalle en SIG-256. |
| Administración de organizaciones | Altas automáticas al crear un espacio; invitaciones por organización. | RF-66 / RF-69 (asistente y consola Ceneris). |

## Brechas y riesgos

- **B-01 · Identidad con espacio por defecto.** `usuarios.programa_id` y
  `usuarios.rol_id` siguen leyéndose como espejo de la membresía. Un cambio que
  use solo esos campos ignoraría usuarios con varias organizaciones.
- **B-02 · Tablas con `programa_id` pero sin `tenant_id` — CORREGIDA.**
  `gas_archivos_originales` y las cinco `retencion_*` dependían solo de
  `programa_id`. La migración
  [`0126_tenant_archivos_retencion.sql`](../../backend/drizzle/0126_tenant_archivos_retencion.sql)
  les añade `tenant_id NOT NULL` rellenado desde el programa, índice, FK a
  `organizaciones`, claves compuestas con su padre y el trigger `ht20_asignar_tenant`.
  Están en `TABLAS_TENANT_POSTERIORES_A_0117`. Ensayada sobre `sigma_db` local:
  633 filas rellenadas sin nulos, un cruce de organización rechazado (23514),
  repetible y con `.down.sql`. Pendiente aplicarla en producción.
- **B-03 · Sin RLS.** No se encontró `ENABLE ROW LEVEL SECURITY` ni
  `CREATE POLICY` en `backend/`. La lectura depende de filtros en código (DT-004/005).
- **B-04 · Conflicto de datos pendiente de HT-20.** Dosímetro 21609 de SM usado
  en fichas de CV en la base local; la decisión de negocio sigue abierta.

## Evidencia

- [`organizaciones.ts`](../../backend/src/db/schema/organizaciones.ts),
  [`tenant.ts`](../../backend/src/db/schema/tenant.ts): `columnaTenant`, `restriccionesTenant`.
- [`proyectos.ts`](../../backend/src/db/schema/proyectos.ts): `programas` y `programas_tenant_identidad_check`.
- [`auth.ts`](../../backend/src/db/schema/auth.ts): `usuarios`, `usuarioProgramaRol`, `sesiones`.
- [`invitaciones.ts`](../../backend/src/db/schema/invitaciones.ts).
- [`tenant-manifest.ts`](../../backend/src/db/tenant-manifest.ts): `TABLAS_NEGOCIO`, `REFERENCIAS_TENANT`.
- Migración [`0117_organizaciones_tenant.sql`](../../backend/drizzle/0117_organizaciones_tenant.sql).

## Observaciones

- **OBS-HT14-01 · Catálogo y plantilla oficial no recibidos.** El criterio 5 se cumple con
  la convención `SIGMA_TipoDocumento_vX.Y`, la carpeta `docs/arquitectura` y la
  [plantilla local](../01_Plantillas_y_Estandares/SIGMA_PlantillaArquitectura_v1.0.md).
  Los números #63–66, la carpeta definitiva y la plantilla oficial de
  `01_Plantillas_y_Estandares` se cotejan cuando el equipo entregue el CSV del
  catálogo. No bloquea la revisión del contenido.

## Comprobación de criterios

| Criterio HT-14 | Resultado | Evidencia |
|---|---|---|
| CA1 · Modelo conceptual con Organización como raíz | Cumplido en el documento. | Vista conceptual y principios 1–5. |
| CA5 · Nombre, carpeta y plantilla | Cumplido con observación OBS-HT14-01: convención `SIGMA_TipoDocumento_vX.Y` aplicada; carpeta `docs/arquitectura` y plantilla local provisionales hasta recibir el catálogo y la plantilla oficial. | Plantilla de arquitectura v1.0. |
