# Reporte semanal de dependencias · 30/11/2026

Generado por el workflow **Reporte semanal de dependencias** (HT-31). Las actualizaciones las propone Dependabot cada lunes como PR contra `develop`.

## Dependencias desactualizadas

| Proyecto | Total | Major | Minor | Patch |
|---|---|---|---|---|
| raíz | 2 | 0 | 1 | 1 |
| backend | 22 | 12 | 7 | 3 |
| frontend | 6 | 1 | 5 | 0 |

> *Major* puede romper compatibilidad y se revisa a mano; *minor* y *patch* llegan agrupados en el PR semanal de Dependabot.

## Vulnerabilidades HIGH y CRITICAL (dependencias de producción)

**CRITICAL: 0 · HIGH: 0**

Sin vulnerabilidades HIGH ni CRITICAL.

## Detalle de desactualizadas

### raíz

| Paquete | Actual | Compatible | Última | Salto |
|---|---|---|---|---|
| `chart.js` | 4.5.1 | 4.6.2 | 4.6.2 | minor |
| `tailwindcss` | 4.3.0 | 4.3.5 | 4.3.5 | patch |

### backend

| Paquete | Actual | Compatible | Última | Salto |
|---|---|---|---|---|
| `@aws-sdk/client-secrets-manager` | 3.1155.0 | 3.1181.0 | 3.1181.0 | minor |
| `@nestjs/common` | 11.1.19 | 11.2.12 | 12.6.3 | major |
| `@nestjs/config` | 4.0.4 | 4.0.4 | 12.1.1 | major |
| `@nestjs/core` | 11.1.19 | 11.2.12 | 12.6.3 | major |
| `@nestjs/jwt` | 11.0.2 | 11.0.2 | 12.0.5 | major |
| `@nestjs/passport` | 11.0.5 | 11.0.5 | 12.0.2 | major |
| `@nestjs/platform-express` | 11.2.10 | 11.2.12 | 12.6.3 | major |
| `@nestjs/schedule` | 6.1.3 | 6.1.3 | 12.0.4 | major |
| `@nestjs/throttler` | 6.7.1 | 6.8.0 | 6.8.0 | minor |
| `@types/pdfkit` | 0.17.6 | 0.17.7 | 0.17.7 | patch |
| `ajv` | 6.15.0 | 6.15.0 | 8.20.0 | major |
| `bullmq` | 5.81.5 | 5.81.6 | 6.7.10 | major |
| `chart.js` | 4.5.1 | 4.6.2 | 4.6.2 | minor |
| `date-fns` | 4.1.0 | 4.4.0 | 4.4.0 | minor |
| `drizzle-orm` | 0.45.2 | 0.45.4 | 0.45.4 | patch |
| `ioredis` | 5.11.1 | 5.11.1 | 6.1.0 | major |
| `nodemailer` | 10.3.1 | 10.6.2 | 10.6.2 | minor |
| `pdf-parse` | 1.1.1 | 1.1.4 | 2.4.5 | major |
| `pdfkit` | 0.18.0 | 0.18.0 | 0.21.0 | minor |
| `pg` | 8.20.0 | 8.23.1 | 8.23.1 | minor |
| `postgres` | 3.4.9 | 3.4.10 | 4.2.0 | major |
| `sharp` | 0.35.5 | 0.35.6 | 0.35.6 | patch |

### frontend

| Paquete | Actual | Compatible | Última | Salto |
|---|---|---|---|---|
| `@tabler/icons-react` | 3.43.0 | 3.54.0 | 3.54.0 | minor |
| `echarts` | 5.6.0 | 5.6.0 | 6.1.0 | major |
| `pdfjs-dist` | 6.4.299 | 6.5.438 | 6.5.438 | minor |
| `react` | 19.2.4 | 19.2.4 | 19.3.1 | minor |
| `react-dom` | 19.2.4 | 19.2.4 | 19.3.1 | minor |
| `recharts` | 3.8.1 | 3.11.3 | 3.11.3 | minor |

---

> Este reporte alimenta la **evidencia de seguridad del pipeline** (entregable local LOC-13; entregable 113 del catálogo externo): [`docs/seguridad/evidencia-seguridad-pipeline.md`](https://github.com/Ceneris-team/Sigma/blob/develop/docs/seguridad/evidencia-seguridad-pipeline.md).
