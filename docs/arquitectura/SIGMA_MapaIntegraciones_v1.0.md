# Mapa de integraciones de SIGMA

Versión: 1.0. Fecha: 2026-11-16. Historia: HT-14 / SIG-255 (código anterior HU-DOC15).
Referencia de catálogo declarada: #64 (sin verificar contra el CSV original).
Línea base: `2bcd28305b6f89aff0c616dedcc49a4f3deeae52` (rama `jorge`).
Estado: **elaborado, pendiente de revisión** del Arquitecto de Software.
Plantilla: [plantilla de arquitectura](../01_Plantillas_y_Estandares/SIGMA_PlantillaArquitectura_v1.0.md).
Vista relacionada: [modelo conceptual](SIGMA_ModeloConceptual_v1.0.md).

## Alcance y método

Se buscaron en `backend/src` los clientes HTTP, conexiones a otras bases,
correo, colas, tareas programadas, endpoints que reciben archivos y llaves de
API. El estado en producción se toma del
[inventario de secretos](../seguridad/inventario-secretos.md) (HT-16, revisado
el 22/10 y el 12/11). No se llamó a ningún servicio externo para este documento.

**Responsable** se indica por rol, como pide el estándar documental; las personas
concretas las asigna el equipo. «Por confirmar» significa que el repositorio no
lo dice.

## Vista

```mermaid
flowchart LR
  subgraph Usuarios
    NAV[Navegador / PWA]
    DET[Archivos de detectores<br/>Blackline · ALTAIR]
    XLS[Planillas Excel<br/>SAP · headcount · equipos]
  end
  subgraph Servidor["Servidor EC2 (pm2)"]
    NGINX[nginx :443]
    FE[Frontend Next.js :3001]
    BE[Backend NestJS :3000]
    DB[(PostgreSQL sigma_db)]
    FS[(Disco: uploads/)]
  end
  subgraph Externos
    SM[AWS Secrets Manager]
    CEN[(BD plataforma Ceneris v2)]
    RRHH[Sistema de RRHH]
    SMTP[Gmail SMTP]
    IA[Proveedor IA<br/>Gemini · Groq · Anthropic]
    FCM[Firebase Cloud Messaging]
  end
  NAV -- HTTPS --> NGINX --> FE -- "rewrite /api" --> BE
  DET -- "multipart/form-data" --> BE
  XLS -- "multipart/form-data" --> BE
  BE -- "SQL/TCP" --> DB
  BE --> FS
  SM -- "HTTPS (SDK) al arrancar" --> BE
  BE -- "SQL/TCP solo lectura" --> CEN
  RRHH -- "HTTPS POST + x-api-key" --> BE
  BE -- "SMTP/TLS" --> SMTP
  BE -- "HTTPS REST" --> IA
  BE -. "HTTPS REST (no activo en prod)" .-> FCM
```

## Integraciones de sistema a sistema

| ID | Integración | Dirección | Protocolo / formato | Frecuencia / disparador | Autenticación | ¿Activa en prod.? | Responsable técnico | Dueño del otro extremo |
|---|---|---|---|---|---|---|---|---|
| INT-01 | **AWS Secrets Manager** (`sigma/prod/backend`) | Entrada | HTTPS, AWS SDK (`GetSecretValue`), JSON | **Una vez al arrancar** el backend; si falla, el arranque se detiene | Usuario IAM de solo lectura (`~/.aws/credentials`) | Sí (desde HT-16) | DevOps / responsable de infraestructura | Cuenta AWS de Ceneris |
| INT-02 | **BD de la plataforma Ceneris v2** (`recursoshumanos_trabajador`, `recursoshumanos_area`) | Entrada (lectura) | PostgreSQL sobre TCP (`pg.Pool`, máx. 3 conexiones); `sslmode=disable` en el mismo host | **A demanda**: `GET /personal/ceneris` y exportación de activos a Excel | Rol `sigma_lector` con solo `SELECT` en 2 tablas (`CENERIS_DB_URL`) | Sí (re-apuntada el 12/11) | Desarrollador backend del módulo Personal | Equipo de la plataforma Ceneris |
| INT-03 | **Webhook de RRHH** `POST /ausencias/sync` | Entrada | HTTPS REST, JSON (`SyncAusenciaRrhhDto`) | **Por evento**, cuando el sistema de RRHH emite una ausencia | Llave compartida `RRHH_SYNC_API_KEY` en `x-api-key`, `x-rrhh-api-key` o `Authorization: Bearer` (`RrhhApiKeyGuard`); organización por `programaCodigo` o DNI único (ver I-01) | Llave rotada el 22/10; emisor real por confirmar | Desarrollador backend de Ausencias (HU-10) | Área de RRHH del cliente (por confirmar) |
| INT-04 | **Correo SMTP** (Gmail, `nodemailer`) | Salida | SMTP con TLS, HTML | **Por evento**: recuperación de contraseña, avisos de sesión (HU-19), invitaciones a la organización, avisos de ausencia al líder | Usuario y contraseña de aplicación (`SMTP_USER`/`SMTP_PASS`) | **No configurado** en prod. (valores de ejemplo según inventario §5-2) | DevOps + desarrollador de Auth | Cuenta Google de notificaciones |
| INT-05 | **Proveedor de IA** (Gemini; respaldo Groq y Anthropic) | Salida | HTTPS REST, JSON | **A demanda** del usuario en Análisis de datos; limitado por cuota diaria (`GEMINI_LIMITE_DIARIO`) y solo si el programa tiene `ia_habilitada` | API key por proveedor (`GEMINI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY`) | **No** (sin claves en prod.) | Desarrollador de Análisis de datos | Google / Groq / Anthropic |
| INT-06 | **Firebase Cloud Messaging** | Salida | HTTPS REST (API HTTP v1) | **Por evento**: ficha observada (`observarFicha` avisa a quien la creó) | `FCM_API_KEY`, `FCM_PROJECT_ID` | **No** (sin clave: el servicio solo registra en log) | Desarrollador frontend/PWA | Proyecto Firebase (por confirmar) |

## Integraciones por archivo (usuario como intermediario)

Ningún sistema externo se conecta: un usuario descarga el archivo de otro
sistema y lo sube. Todas usan HTTPS `multipart/form-data` con la sesión del usuario.

| ID | Archivo | Origen | Endpoint / módulo | Frecuencia | Responsable técnico |
|---|---|---|---|---|---|
| INT-07 | Exportes de detectores de gas (Blackline: STEL/eventos; MSA ALTAIR 4X) `.xlsx`/`.csv` | Software del fabricante del detector | `analisis-datos.controller.ts` (individual y por lote) | Por jornada de monitoreo, manual | Desarrollador de Análisis de datos |
| INT-08 | Padrón de personal / SAP `.xlsx` | Sistema SAP del cliente | `personal.controller.ts` | Esporádica (altas/bajas), manual | Desarrollador de Personal |
| INT-09 | Headcount por proyecto `.xlsx` | Cliente minero | `headcounts.controller.ts` | Mensual o por proyecto, manual | Desarrollador de Proyectos |
| INT-10 | Equipos e instrumentos `.xlsx` | Inventario interno | `equipos.controller.ts` | Esporádica, manual | Desarrollador de Equipos |
| INT-11 | PDF de laboratorio, fotos, sustentos | Laboratorio / campo | `monitoreo.controller.ts`, `upload.controller.ts` → disco `uploads/` | Por ficha o proyecto | Desarrollador de Monitoreo |
| INT-12 | Salidas: informes PDF, Excel por agente, Excel de SAP | SIGMA → cliente | Exportaciones (`pdfkit`, `pdf-lib`, `exceljs`) | A demanda | Desarrollador de Exportaciones |

## Procesos internos programados (no son integraciones, se listan para la frecuencia)

| Proceso | Frecuencia | Archivo |
|---|---|---|
| Retención de datos (borrado según política por espacio) | Cada hora, `America/Lima` | `retencion/retencion.service.ts` |
| Expiración del modo híbrido de usuarios | Cada 15 min | `usuarios/equipo-trabajo-expiracion.cron.ts` |

## Integraciones previstas en el backlog (no implementadas)

| Requisito | Integración | Observación |
|---|---|---|
| RF-72 / SIG-143 | SSO corporativo por tenant (OIDC/SAML por definir) | Sin código; ver SIG-256. |
| RF-85 / SIG-161 | API pública con llaves por tenant y webhooks firmados con HMAC y reintentos | Sin código. Hoy el único webhook entrante (INT-03) usa llave fija global, no por tenant. |
| RF-74 / SIG-146 | Proveedor de EMOs | **Conflicto:** la integración anterior (`emos-sync`) se retiró porque los EMO viven en otra plataforma. Confirmar con Producto si RF-74 sigue vigente. |
| ADR-005 | Pasarela de pago | Diferida. |

## Brechas y riesgos

- **I-01 · Webhook de RRHH sin organización — CORREGIDA.** `_resolverPersonalId`
  buscaba `personal.dni` sin filtro de tenant y tomaba la primera fila; desde
  HT-20 el DNI es único solo dentro de cada organización, así que la ausencia
  podía registrarse en otra organización. Además, la búsqueda por
  `idExternoRrhh` no se limitaba al trabajador. Ahora:
  - el payload acepta `programaCodigo` (opcional, compatible con emisores
    actuales); si viene, el trabajador se busca solo en esa organización y un
    código inexistente responde 404;
  - sin `programaCodigo`, si el DNI existe en más de una organización se
    responde **409** y no se registra nada (`elegirTrabajadorSync`);
  - `idExternoRrhh` se busca solo entre las ausencias del trabajador resuelto.

  Sigue pendiente (RF-85): una llave por organización en lugar de la llave global.
- **I-02 · Sin cifrado hacia Ceneris.** `sslmode=disable` es aceptable solo
  mientras ambas bases compartan host; si se separan, volver a TLS.
- **I-03 · Correo no operativo en producción.** Recuperación de contraseña e
  invitaciones dependen de SMTP; hoy no se envían.
- **I-04 · IA con plan gratuito.** El código bloquea planes gratuitos en
  producción salvo aceptación explícita; mantener esa bandera apagada (ver DFD).
- **I-05 · Archivos en disco local.** `uploads/` no está cifrado ni separado por
  tenant en la ruta; RNF-25 pide almacenamiento y cifrado por tenant.

## Evidencia

- [`cargar-secretos.ts`](../../backend/src/config/cargar-secretos.ts) · INT-01.
- [`ceneris-db.service.ts`](../../backend/src/modules/ceneris/ceneris-db.service.ts) · INT-02.
- [`rrhh-api-key.guard.ts`](../../backend/src/modules/ausencias/guards/rrhh-api-key.guard.ts), [`ausencias.controller.ts`](../../backend/src/modules/ausencias/ausencias.controller.ts) · INT-03.
- [`auth-correo.service.ts`](../../backend/src/modules/auth/auth-correo.service.ts), [`ausencias-email.service.ts`](../../backend/src/modules/ausencias/ausencias-email.service.ts), [`invitaciones.service.ts`](../../backend/src/modules/usuarios/invitaciones.service.ts) · INT-04.
- [`crear-proveedor-ia.ts`](../../backend/src/modules/monitoreo/ia/crear-proveedor-ia.ts), [`seudonimos.ts`](../../backend/src/modules/monitoreo/ia/seudonimos.ts) · INT-05.
- [`push-notifications.service.ts`](../../backend/src/modules/push-notifications/push-notifications.service.ts) · INT-06.
- [Inventario de secretos](../seguridad/inventario-secretos.md) §1, §4 y §5 · estado en producción.

## Comprobación de criterios

| Criterio HT-14 | Resultado | Evidencia |
|---|---|---|
| CA2 · Integraciones con protocolo, frecuencia y responsable | Cumplido para las 12 integraciones observadas; responsables por rol, personas por asignar. | Tablas INT-01 a INT-12. |
| CA5 · Nombre, carpeta y plantilla | Cumplido con observación OBS-HT14-01 (ver modelo conceptual). | Plantilla de arquitectura v1.0. |
