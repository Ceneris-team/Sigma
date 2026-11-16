# Diagrama de flujo de datos (DFD) y datos sensibles de SIGMA

Versión: 1.0. Fecha: 2026-11-16. Historia: HT-14 / SIG-257 (código anterior HU-DOC15).
Referencia de catálogo declarada: #66 (sin verificar contra el CSV original).
Línea base: `2bcd28305b6f89aff0c616dedcc49a4f3deeae52` (rama `jorge`).
Estado: **elaborado, pendiente de revisión** del Arquitecto de Software.
Plantilla: [plantilla de arquitectura](../01_Plantillas_y_Estandares/SIGMA_PlantillaArquitectura_v1.0.md).
Vistas relacionadas: [modelo conceptual](SIGMA_ModeloConceptual_v1.0.md) ·
[mapa de integraciones](SIGMA_MapaIntegraciones_v1.0.md) ·
[AuthN/AuthZ](SIGMA_ModeloAuthNAuthZ_v1.0.md).

## Alcance y método

DFD de nivel 0 (contexto) y nivel 1 (procesos) construido a partir de los
controladores, servicios y almacenes del backend. Las entidades externas
coinciden con el mapa de integraciones (INT-xx) y los almacenes con las
entidades del modelo conceptual. No se inspeccionaron discos ni bases de
producción.

## Clasificación de datos

| Marca | Clase | Ejemplos en SIGMA |
|---|---|---|
| 🩺 **SALUD** | Datos de salud (dato sensible según la Ley 29733 de Perú; validar el encuadre con el responsable legal) | Exposición individual a agentes (ruido, polvo, gases, dosimetría) asociada a un trabajador; ausencias de tipo `enfermedad` con su motivo y respaldo; habilitaciones que sean aptitudes médicas |
| ✍️ **FIRMA** | Firma manuscrita digitalizada y firma del aprobador | `ficha_firmas` (imagen + nombre + DNI del firmante), `usuarios.firma_imagen_url`, firmas predefinidas de monitoristas, PDFs firmados de fichas, cadenas e informes |
| 🪪 **PII** | Identificación personal | DNI, nombres, código SAP, correo |
| 🔑 **CRED** | Credenciales y tokens | Contraseña (entrada), hashes, JWT, refresh, llaves de API |

## Nivel 0 — Contexto

```mermaid
flowchart LR
  U([Usuarios de la organización<br/>monitorista · gabinete · líder · aprobador · admin])
  O([Owner Ceneris])
  RRHH([Sistema de RRHH])
  CEN[(BD plataforma Ceneris)]
  IA([Proveedor de IA])
  MAIL([Servidor SMTP])
  SM([AWS Secrets Manager])
  P((SIGMA))
  U -- "🔑 credenciales · 🪪 PII · 🩺 mediciones · ✍️ firmas · archivos de detectores" --> P
  P -- "🩺 ✍️ informes PDF/Excel firmados · tableros" --> U
  O -- "🔑 sesión + X-Programa" --> P
  RRHH -- "🩺 🪪 ausencias (DNI, tipo, fechas)" --> P
  CEN -- "🪪 trabajadores y áreas" --> P
  P -- "🩺 lecturas agregadas con seudónimos" --> IA
  IA -- "texto de análisis" --> P
  P -- "🔑 enlaces de recuperación e invitación" --> MAIL
  SM -- "🔑 secretos al arrancar" --> P
```

## Nivel 1 — Procesos y almacenes

```mermaid
flowchart TB
  classDef salud fill:#fde2e2,stroke:#b42318,color:#000
  classDef firma fill:#e0e7ff,stroke:#3730a3,color:#000
  classDef ctrl fill:#ecfdf3,stroke:#027a48,color:#000

  U([Usuario]) -->|"🔑 email + contraseña"| P1[P1 Autenticar y resolver espacio]
  P1 <--> D1[(D1 Identidad y sesiones<br/>usuarios · sesiones · membresías)]
  P1 -->|"cookie JWT 15 min + refresh"| U

  U -->|"🩺 mediciones de campo · fotos"| P2[P2 Registrar ficha de monitoreo]:::salud
  U -->|"✍️ trazo de firma"| P3[P3 Capturar firma]:::firma
  P2 --> D2[(D2 Fichas y evidencias 🩺<br/>fichas_monitoreo · ficha_fotos · archivos)]:::salud
  P3 --> D3[(D3 Firmas ✍️<br/>ficha_firmas · usuarios.firma · uploads/firmas-*)]:::firma

  U -->|"🩺 exportes Blackline / ALTAIR"| P4[P4 Importar y analizar gases]:::salud
  P4 --> D4[(D4 Monitoreo de gases 🩺<br/>gas_lecturas · gas_archivos_originales · gas_analisis_ia)]:::salud
  P4 -->|"🩺 agregados + PERSONA-n / EQUIPO-n<br/>solo si ia_habilitada"| IA([Proveedor IA])
  IA -->|"respuesta; se revierten seudónimos"| P4

  D2 --> P5[P5 Revisar, aprobar y firmar]:::firma
  D3 --> P5
  P5 -->|"✍️ 🩺 PDF firmado + SHA-256"| D5[(D5 Cadenas e informes ✍️🩺<br/>cadenas_custodia · informe_versiones · uploads/)]:::firma
  D5 --> P6[P6 Descargar / exportar]:::ctrl
  D4 --> P6
  P6 -->|"✍️ 🩺 PDF / Excel"| U

  RRHH([Sistema de RRHH]) -->|"🩺 🪪 ausencia por DNI"| P7[P7 Gestionar personal y ausencias]:::salud
  CEN[(BD Ceneris)] -->|"🪪 trabajadores"| P7
  U -->|"🪪 padrón SAP · 🩺 ausencias"| P7
  P7 --> D6[(D6 Personal 🪪🩺<br/>personal · ausencias · habilitaciones · jornadas)]:::salud

  D2 & D4 & D5 & D6 --> P8[P8 Retención y borrado programado]:::ctrl
```

## Flujos sensibles y sus controles

| ID | Flujo | Datos | Controles implementados | Brechas |
|---|---|---|---|---|
| F-01 | Usuario → P1 | 🔑 contraseña | HTTPS (nginx); bcrypt costo 12; bloqueo 5/15 min; límite 30/60 s por IP; cookies `HttpOnly`+`Secure`+`SameSite=Lax`; refresh rotativo con detección de reúso | Sin MFA ni SSO (A-02) |
| F-02 | Usuario → P2 → D2 | 🩺 mediciones, fotos | Sesión obligatoria; `MonitoristaScopeGuard`; módulo activo; `tenant_id` + FK compuestas; ficha ligada a proyecto del espacio | Disco `uploads/` sin cifrado propio ni separación por tenant en la ruta (RNF-25) |
| F-03 | Usuario → P3 → D3 | ✍️ imagen de firma, nombre, DNI del firmante | Solo el propio usuario guarda su firma (`POST /auth/me/firma`); firmas de ficha únicas por `(ficha, rol)`; descarga autorizada (F-07) | La firma es una **imagen**, no firma digital con certificado: no prueba por sí sola autoría ni integridad. Las firmas predefinidas de 3 monitoristas se resuelven por nombre de archivo fijo en código (`upload-download.service.ts`) |
| F-04 | D2 + D3 → P5 → D5 | ✍️ 🩺 PDF firmado | Permisos de revisión y firma; firma final según `presets_ficha.firma_final`; **SHA-256 del PDF** en `cadenas_custodia.hash_documento` | El hash se guarda junto al PDF en el mismo servidor; no hay sello de tiempo ni firma del hash (RF-48 pide verificación de integridad) |
| F-05 | Usuario → P4 → D4 | 🩺 exportes de detectores | Original guardado con SHA-256 y tamaño ≤ 25 MB; validación de formato; tenant del espacio; `tenant_id` y claves compuestas desde 0126 (B-02 corregida) | Conserva el binario sin caducidad automática |
| F-06 | P4 → Proveedor IA | 🩺 lecturas agregadas | Solo si `programas.ia_habilitada`; **seudonimización** de personas y equipos (`Seudonimos`); campos libres omitidos; planes gratuitos bloqueados en producción salvo aceptación explícita; cuota diaria | Transferencia internacional de datos de salud agregados: requiere base legal y contrato con el proveedor antes de activarlo en producción (hoy sin claves en prod.) |
| F-07 | D5/D2/D3 → P6 → Usuario | ✍️ 🩺 archivos | `GET /uploads/*` exige sesión, permiso por categoría y que la URL pertenezca a una entidad **del espacio activo** (404 si no); `Cache-Control: private, no-store`; `nosniff` | — |
| F-08 | RRHH → P7 → D6 | 🩺 🪪 ausencia | Llave `RRHH_SYNC_API_KEY`; HTTPS; organización por `programaCodigo`, y 409 si el DNI está en más de una (I-01 corregida) | Llave global, no por organización (RF-85) |
| F-09 | Ceneris → P7 | 🪪 trabajadores | Rol `sigma_lector` solo `SELECT` en 2 tablas | Sin TLS (mismo host, I-02) |
| F-10 | D6 (ausencias, habilitaciones) | 🩺 documentos de respaldo | Columnas con tenant. **Corregido:** `GET /uploads/ausencias/*` y `/uploads/habilitaciones/*` exigen `personal:editar` (no basta `personal:ver`) y que el documento pertenezca a la organización activa; otra organización recibe 404 | No hay endpoint de carga: el módulo de ausencias se retiró en 0103 y las habilitaciones no tienen pantalla. Definir con Producto antes de reabrir la carga de certificados médicos |
| F-11 | P8 sobre D2/D4/D5/D6 | 🩺 ✍️ | Cron horario por política del espacio; bloqueos de retención; registro de ejecuciones; `tenant_id` desde 0126 (B-02 corregida) | — |
| F-12 | Toda escritura | — | `auditoria_acciones` (global) y `historial_ficha` | Sin registro específico de lecturas de datos de salud ni del cambio de espacio del owner (A-04) |

## Fronteras de confianza

1. **Internet ↔ nginx**: TLS. Todo lo de dentro confía en la cookie validada por `JwtStrategy`.
2. **Backend ↔ PostgreSQL**: mismo host; la frontera entre organizaciones la hacen
   la aplicación y las FK compuestas, **no RLS** (A-01).
3. **Backend ↔ externos**: Secrets Manager, Ceneris, RRHH, SMTP, IA y FCM; ninguno
   recibe credenciales de usuario. Solo la IA puede recibir datos de salud y lo
   hace seudonimizado.

## Evidencia

- [`upload-download.service.ts`](../../backend/src/modules/upload/upload-download.service.ts), [`upload.controller.ts`](../../backend/src/modules/upload/upload.controller.ts) · F-07.
- [`usuario-firma.util.ts`](../../backend/src/modules/auth/usuario-firma.util.ts), esquema `fichaFirmas` en [`monitoreo.ts`](../../backend/src/db/schema/monitoreo.ts) · F-03.
- [`cadenas-custodia.service.ts`](../../backend/src/modules/cadenas-custodia/cadenas-custodia.service.ts) `_guardarPdfBuffer` · F-04.
- [`seudonimos.ts`](../../backend/src/modules/monitoreo/ia/seudonimos.ts), [`crear-proveedor-ia.ts`](../../backend/src/modules/monitoreo/ia/crear-proveedor-ia.ts), `iaHabilitada` en `analisis-datos-asistente.service.ts` · F-06.
- [`ausencias-sync.service.ts`](../../backend/src/modules/ausencias/ausencias-sync.service.ts) `_resolverPersonalId` · F-08.
- [`retencion.service.ts`](../../backend/src/modules/retencion/retencion.service.ts) · F-11.

## Comprobación de criterios

| Criterio HT-14 | Resultado | Evidencia |
|---|---|---|
| CA4 · DFD que marca los datos de salud y las firmas | Cumplido: marcas 🩺 y ✍️ en niveles 0 y 1, colores en procesos/almacenes y tabla F-01 a F-12 con controles. | Diagramas y tabla de flujos. |
| CA5 · Nombre, carpeta y plantilla | Cumplido con observación OBS-HT14-01 (ver modelo conceptual). | Plantilla de arquitectura v1.0. |
