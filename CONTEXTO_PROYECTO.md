# SIGMA — Contexto del proyecto, stack y herramientas

> Repositorio: `Ceneris-team/Sigma` (antes "Plataforma San Martín").
> Documento generado a partir del código, README, workflows de CI y la documentación existente (`RESUMEN_PROYECTO_CERRO_VERDE.md`, `docs/`).

---

## 1. ¿De qué trata el proyecto?

**SIGMA** es una plataforma web de **gestión operativa de monitoreo de higiene ocupacional y ambiental**, desarrollada por el equipo **Ceneris**. Digitaliza el trabajo de campo y de oficina de monitoristas que miden agentes ocupacionales (ruido, polvo, gases, vibración, iluminación, metales, etc.) y produce los documentos auditables que se entregan al cliente (Excel y PDF).

Convive en una misma plataforma con **varios programas/clientes**, aislados entre sí:

| Programa | Descripción |
|---|---|
| **San Martín (SM)** | Programa original: gestión de proyectos, personal, equipos, cronograma, ausencias, reportes de campo, headcounts, sedes mineras, informes, etc. |
| **Cerro Verde (CV)** | Módulo completo para Sociedad Minera Cerro Verde: digitalización de las *cadenas de custodia* de 14 agentes de monitoreo, con flujo de revisión y firma. |

El aislamiento se logra con rutas separadas (`/(dashboard)` vs `/(cerro-verde)/inicioCV`), un `programaId` dentro del JWT y un helper central de alcance por programa (`programa-scope.helper.ts`). También hay trabajo de **multi-tenant / organizaciones** (HT-20) y una propuesta de RLS (ADR-001).

### Dominio funcional principal (Cerro Verde)

- **Cadena de custodia** = ficha de campo que documenta la medición de un agente sobre un colaborador o un área.
- **14 agentes**: Dosimetría, Vibración (cuerpo completo / mano-brazo), Polvo respirable y sílice, Arsénico, Humos metálicos, Plomo, Ácido sulfúrico (neblinas ácidas), Metales pesados, Iluminación, Sonometría, Gases VOC (bomba y Blackline), Gases SO₂ y H₂S, Ácido inorgánico volátil.
- **Flujo**: `borrador → pendiente_oficina → aprobada → firmada`, con roles Monitorista (campo y oficina), Gabinete (revisa/aprueba), Administrador de Contrato (firma final), Supervisor (catálogos), Líder de Proyecto y Owner. Incluye **modo híbrido** (reasignación temporal de monitorista a gabinete con vencimiento automático).
- **Exportación**: se parte del Excel oficial del cliente (plantilla real), se rellenan las celdas y el PDF se genera con un motor propio Excel→PDF. El Excel no lleva firma; el PDF sí.
- **Autocompletado** desde PDFs de instrumentos (Larson Davis Spartan 730 y HVM200).
- **Integración SAP**: importación de RRHH (≈5 400 colaboradores) para validar datos de personal.
- **Análisis de datos** (módulo `monitoreo/analisis-datos-*`): parsers de exportaciones de equipos de gases (Blackline, Crowcon, etc.), jornadas TWA, alarmas, umbrales y reportes.
- **Módulos**: Cadenas, Personal, Catálogos (39 catálogos administrables), Base de Datos (réplica de 65 columnas del Excel auditado), Cadenas por firmar, Mi firma, Equipo de trabajo, Informes.
- **Trabajo offline**: almacén local cifrado, service worker y sincronización para el trabajo en campo sin conexión.

---

## 2. Arquitectura

```
Frontend (Next.js, :3000)  ──HTTP + cookie HttpOnly (JWT)──►  Backend (NestJS, :3001)  ──►  PostgreSQL
                                                                   │
                                                                   ├─ Drizzle ORM + migraciones SQL
                                                                   ├─ Generación Excel / PDF
                                                                   └─ AWS Secrets Manager (opcional)
```

Monorepo con tres niveles:

- `/` (raíz): husky, lint-staged, prettier, scripts de CI y documentación.
- `backend/`: API NestJS.
- `frontend/`: app Next.js.

### Estructura relevante

| Ruta | Contenido |
|---|---|
| `backend/src/modules/` | agentes, ausencias, auth, cadenas-custodia, catalogos, ceneris, clientes, configuracion-espacio, cronograma, equipos, headcounts, informes, monitoreo, personal, programas, proyectos, push-notifications, reportes-campo, retencion, sedes-mineras, upload, usuarios |
| `backend/src/common/` | guards, idempotencia, helpers de programa/rol, utilidades Excel |
| `backend/src/config/` | carga de secretos (AWS) y validación de entorno |
| `backend/src/db/` | cliente Drizzle, esquema, seeds, RBAC |
| `backend/drizzle/` | migraciones SQL (~186 archivos) |
| `backend/templates/` | plantillas Excel oficiales del cliente |
| `backend/scripts/` | migraciones, seeds, QA, pruebas de estrés |
| `frontend/app/` | App Router: `login`, `(espacios)`, selección de espacio |
| `frontend/modules/` | lógica por dominio (auth, cerro-verde, monitoreo, personal, equipos, catálogos…) |
| `frontend/components/` | UI por dominio (shell, espacios, cerro-verde, equipos) |
| `frontend/lib/offline/` | almacén offline, cifrado, service worker |
| `docs/` | ADRs, runbooks, seguridad, deuda técnica, plantillas, documentos de HT/HU |

---

## 3. Stack tecnológico

### Backend
| Área | Tecnología |
|---|---|
| Framework | **NestJS 11** (Node.js 24, TypeScript 5.7) |
| ORM / BD | **Drizzle ORM** + **PostgreSQL** (drivers `pg` y `postgres`) |
| Autenticación | **Passport + JWT** (`@nestjs/jwt`, `passport-jwt`), cookie HttpOnly, `bcrypt` |
| Validación | `class-validator`, `class-transformer` |
| Seguridad / límites | `@nestjs/throttler` (rate limit), CORS con credenciales, `trust proxy` |
| Tareas programadas | `@nestjs/schedule` (p. ej. vencimiento del modo híbrido) |
| Excel | **ExcelJS** (sobre plantillas reales) y `xlsx` (SheetJS) para lectura |
| PDF | **PDFKit** (motor propio Excel→PDF), `pdf-lib`, `pdf-parse` |
| Imágenes / gráficos | `sharp`, `chart.js` + `chartjs-node-canvas` |
| Archivos | `multer` (uploads) |
| Correo / push | `nodemailer`, módulo de push-notifications |
| Secretos | `@aws-sdk/client-secrets-manager` (con fallback a `.env`) |
| Fechas | `date-fns` |

### Frontend
| Área | Tecnología |
|---|---|
| Framework | **Next.js 16** (App Router) + **React 19** |
| Estilos | **Tailwind CSS 4** (`@tailwindcss/postcss`), tema "Lumina Glass" |
| Iconos | `@tabler/icons-react` |
| Gráficos | `echarts`, `recharts` |
| Excel / PDF en cliente | `exceljs`, `xlsx`, `pdfjs-dist` |
| Offline | Service worker, almacén local cifrado, cola de sincronización |
| Lenguaje | TypeScript 5 |

---

## 4. Herramientas de desarrollo y calidad

| Herramienta | Uso |
|---|---|
| **ESLint 9** + `typescript-eslint` | Lint en backend y frontend |
| **Prettier** | Formato |
| **Husky + lint-staged** | `pre-commit`: gitleaks (si está instalado) + lint/prettier de lo staged; `pre-push`: `next build` del frontend |
| **Jest 30 + ts-jest + supertest** | Pruebas unitarias, de integración y e2e del backend (reportes HTML y JUnit en `backend/reportes/`) |
| **`node --test`** | Pruebas del frontend |
| **drizzle-kit** | Generación de migraciones |
| **ts-node** | Scripts de migración, seeds y QA |
| **k6** + scripts propios | Pruebas de estrés y de plataforma (`test:estres*`) |
| **Dependabot** | Actualización de dependencias |

### Scripts de uso frecuente

```bash
# Raíz
npm install

# Base de datos (aplica migraciones pendientes y siembra el RBAC base; idempotente)
cd backend && npm run db:migrate

# Backend (API en :3001)
cd backend && npm run start:dev

# Frontend (app en :3000)
cd frontend && npm run dev

# Calidad
cd backend  && npm run lint:check && npm run typecheck && npm run test:ci && npm run build
cd frontend && npm run lint && npm run typecheck && npm run test && npm run build
```

Requisitos: **Node.js ≥ 24.15**, **PostgreSQL** en ejecución y `backend/.env` (plantilla en `backend/.env.example`, variable clave `DATABASE_URL`, `JWT_SECRET`).

---

## 5. CI/CD y seguridad (GitHub Actions)

| Workflow | Qué hace |
|---|---|
| `ci.yml` | En cada PR: backend (lint de errores *nuevos*, typecheck, pruebas contra Postgres 18, build), frontend (lint, typecheck, pruebas, build), **Trivy** (falla ante CVEs CRITICAL) y **Semgrep** (SAST, salida SARIF) |
| `secretos.yml` | Escaneo de secretos con **gitleaks** sobre el historial completo (`.gitleaks.toml`, `.gitleaksignore`) |
| `analisis-datos.yml` | Esquema, roles, triggers, zona horaria y pruebas del módulo de análisis de datos |
| `tenant-organizaciones.yml` | HT-20: backfill, rollback, integridad y pertenencia de organizaciones/tenant |
| `reporte-dependencias.yml` | Reporte semanal de dependencias desactualizadas y vulnerabilidades, publicado en un issue |

Otros controles: gestión de secretos con **AWS Secrets Manager** (runbook en `docs/runbooks/secretos-aws.md`, inventario en `docs/seguridad/`), rate-limit de login por IP, zona horaria `America/Lima` en CI.

---

## 6. Flujo de trabajo del equipo

- Ramas: `develop` → `main` mediante Pull Requests; ramas por ticket/persona (`ht-16-…`, `jorge`, `qa/correcciones`).
- Commits en español, con convención tipo `fix(seguridad): …`, `style(lint): …`, `refactor(gases): …`, y referencias a tickets Jira (`SIG-xxx`) e historias técnicas (`HT-xx`) / de usuario (`HU-xx`).
- Gestión en **Jira** (prefijo `SIG`).
- Principio rector del módulo CV: **el formato oficial del cliente manda**; ningún mapeo o fórmula se da por válido sin contrastarlo con un Excel/PDF real.

---

## 7. Documentación existente en el repo

| Documento | Para qué sirve |
|---|---|
| `README.md` | Instalación y arranque local |
| `RESUMEN_PROYECTO_CERRO_VERDE.md` | Resumen ejecutivo del módulo Cerro Verde (insumo del acta de cierre) |
| `HANDOFF_2026-*.md` | 11 handoffs de sesión con decisiones, trampas técnicas y estado |
| `PROMPT_GUIA_NUEVO_AGENTE_CV.md` | Guía estandarizada para incorporar un agente nuevo |
| `FASE0_INVENTARIO_ENDPOINTS_PUBLICOS.md`, `FASE3_GATING_API.md` | Inventario y control de acceso de la API |
| `docs/adr/` | Decisiones de arquitectura (RLS, formularios, PDF, colas offline, pasarela de pago) |
| `docs/deuda-tecnica/` | Registro de deuda técnica |
| `docs/ci.md`, `docs/ht-*.md`, `docs/hu-*.md` | Documentación de CI, historias técnicas y de usuario |
| `frontend/AGENTS.md` | Reglas para agentes de IA en el frontend |

---

## 8. Estado reciente (según el historial git)

Últimos trabajos: observaciones de QA de seguridad (HT-16), rotación de secretos del checklist, refactor de **parsers de gases por origen** con registro y contrato de tipos único (HT-88 / SIG-792), pruebas QA con evidencias (SIG-818) y correcciones de lint para el PR `develop → main`.
