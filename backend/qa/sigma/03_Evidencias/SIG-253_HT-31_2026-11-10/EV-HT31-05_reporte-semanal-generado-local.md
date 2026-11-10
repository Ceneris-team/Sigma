# Reporte semanal de dependencias · 10/11/2026

Generado por el workflow **Reporte semanal de dependencias** (HT-31). Las actualizaciones las propone Dependabot cada lunes como PR contra `develop`.

## Dependencias desactualizadas

| Proyecto | Total | Major | Minor | Patch |
|---|---|---|---|---|
| raíz | 2 | 0 | 1 | 1 |
| backend | 36 | 16 | 13 | 7 |
| frontend | 18 | 4 | 10 | 4 |

> *Major* puede romper compatibilidad y se revisa a mano; *minor* y *patch* llegan agrupados en el PR semanal de Dependabot.

## Vulnerabilidades HIGH y CRITICAL (dependencias de producción)

Sin datos de Trivy.

## Detalle de desactualizadas

### raíz

| Paquete | Actual | Compatible | Última | Salto |
|---|---|---|---|---|
| `chart.js` | 4.5.1 | 4.6.1 | 4.6.1 | minor |
| `tailwindcss` | 4.3.0 | 4.3.5 | 4.3.5 | patch |

### backend

| Paquete | Actual | Compatible | Última | Salto |
|---|---|---|---|---|
| `@aws-sdk/client-secrets-manager` | 3.1155.0 | 3.1165.0 | 3.1165.0 | minor |
| `@eslint/eslintrc` | 3.3.5 | 3.3.7 | 3.3.7 | patch |
| `@eslint/js` | 9.39.4 | 9.39.5 | 10.0.1 | major |
| `@nestjs/cli` | 11.0.24 | 11.0.24 | 12.0.12 | major |
| `@nestjs/common` | 11.1.19 | 11.2.9 | 12.4.2 | major |
| `@nestjs/config` | 4.0.4 | 4.0.4 | 12.1.1 | major |
| `@nestjs/core` | 11.1.19 | 11.2.9 | 12.4.2 | major |
| `@nestjs/jwt` | 11.0.2 | 11.0.2 | 12.0.4 | major |
| `@nestjs/passport` | 11.0.5 | 11.0.5 | 12.0.1 | major |
| `@nestjs/platform-express` | 11.2.8 | 11.2.9 | 12.4.2 | major |
| `@nestjs/schedule` | 6.1.3 | 6.1.3 | 12.0.3 | major |
| `@nestjs/schematics` | 11.1.0 | 11.1.0 | 12.0.13 | major |
| `@nestjs/testing` | 11.1.19 | 11.2.9 | 12.4.2 | major |
| `@types/multer` | 2.1.0 | 2.3.0 | 2.3.0 | minor |
| `@types/node` | 24.12.2 | 24.19.2 | 26.6.6 | major |
| `@types/pdfkit` | 0.17.6 | 0.17.7 | 0.17.7 | patch |
| `@types/pg` | 8.20.0 | 8.23.1 | 8.23.1 | minor |
| `@types/supertest` | 7.2.0 | 7.2.1 | 7.2.1 | patch |
| `chart.js` | 4.5.1 | 4.6.1 | 4.6.1 | minor |
| `date-fns` | 4.1.0 | 4.4.0 | 4.4.0 | minor |
| `drizzle-orm` | 0.45.2 | 0.45.4 | 0.45.4 | patch |
| `eslint` | 9.39.4 | 9.39.5 | 10.14.0 | major |
| `eslint-plugin-prettier` | 5.5.5 | 5.5.7 | 5.5.7 | patch |
| `globals` | 17.6.0 | 17.14.0 | 17.14.0 | minor |
| `multer` | 2.4.0 | 2.5.0 | 2.5.0 | minor |
| `nodemailer` | 10.3.1 | 10.5.0 | 10.5.0 | minor |
| `pdf-parse` | 1.1.1 | 1.1.4 | 2.4.5 | major |
| `pdfkit` | 0.18.0 | 0.18.0 | 0.20.2 | minor |
| `pg` | 8.20.0 | 8.23.1 | 8.23.1 | minor |
| `postgres` | 3.4.9 | 3.4.9 | 4.1.0 | major |
| `prettier` | 3.8.3 | 3.9.10 | 3.9.10 | minor |
| `supertest` | 7.2.2 | 7.3.2 | 7.3.2 | minor |
| `ts-jest` | 29.4.9 | 29.4.15 | 29.4.15 | patch |
| `ts-loader` | 9.5.7 | 9.6.2 | 9.6.2 | minor |
| `typescript` | 5.9.3 | 5.9.3 | 7.0.2 | major |
| `typescript-eslint` | 8.72.1 | 8.72.2 | 8.72.2 | patch |

### frontend

| Paquete | Actual | Compatible | Última | Salto |
|---|---|---|---|---|
| `@tabler/icons-react` | 3.43.0 | 3.51.0 | 3.51.0 | minor |
| `@tailwindcss/postcss` | 4.2.4 | 4.3.5 | 4.3.5 | minor |
| `@types/node` | 20.19.39 | 20.19.43 | 26.6.6 | major |
| `@types/react` | 19.2.14 | 19.3.0 | 19.3.0 | minor |
| `@types/react-dom` | 19.2.3 | 19.3.0 | 19.3.0 | minor |
| `autoprefixer` | 10.5.0 | 10.6.2 | 10.6.2 | minor |
| `echarts` | 5.6.0 | 5.6.0 | 6.1.0 | major |
| `eslint` | 9.39.4 | 9.39.5 | 10.14.0 | major |
| `eslint-config-next` | 16.4.1 | 16.4.1 | 16.4.6 | patch |
| `next` | 16.4.1 | 16.4.1 | 16.4.6 | patch |
| `pdfjs-dist` | 6.4.299 | 6.5.438 | 6.5.438 | minor |
| `postcss` | 8.5.23 | 8.5.32 | 8.5.32 | patch |
| `prettier` | 3.8.3 | 3.9.10 | 3.9.10 | minor |
| `react` | 19.2.4 | 19.2.4 | 19.3.1 | minor |
| `react-dom` | 19.2.4 | 19.2.4 | 19.3.1 | minor |
| `recharts` | 3.8.1 | 3.10.1 | 3.10.1 | minor |
| `tailwindcss` | 4.3.0 | 4.3.5 | 4.3.5 | patch |
| `typescript` | 5.9.3 | 5.9.3 | 7.0.2 | major |

