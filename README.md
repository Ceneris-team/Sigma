# Plataforma San Martín

Sistema de gestión para el proyecto San Martín, compuesto por:

- 🧠 Backend: NestJS + Drizzle ORM
- 🎨 Frontend: Next.js
- 🗄️ Base de datos: PostgreSQL

---

# ⚙️ Requisitos

- Node.js v24.15.0 o superior
- npm o pnpm
- PostgreSQL en ejecución

---

# 🧩 Configuracion local

1) Crear tu propio archivo de variables de entorno para el backend:

- Ruta: `backend/.env`
- Usa la plantilla: `backend/.env.example`

2) Crear la BD y aplicar el schema (ajusta la ruta del .sql si aplica):

```powershell
psql -U postgres -c "CREATE DATABASE sigma_db;"
psql -U postgres -d sigma_db -f sigma_schema.sql
```

3) Instalar dependencias del backend:

```powershell
cd backend
npm install
```

---

# 📦 Instalación inicial

Desde la raíz del proyecto:

```bash
npm install
```

## base de datos

Con `backend/.env` apuntando a tu Postgres (`DATABASE_URL`):

```bash
cd backend && npm run db:migrate
```

Aplica las migraciones pendientes y, al final, siembra el RBAC base (roles,
permisos y sus asignaciones) si falta algo. Es idempotente: corre este comando
en cada máquina nueva y cada vez que traigas migraciones nuevas.

No hace falta `src/db/seed.ts` para tener roles: ese seed es destructivo (borra
usuarios, roles y permisos antes de insertar) y solo aplica a una base vacía.

## backend

```bash
cd backend
npm run start:dev
```

## frontend
```bash
cd frontend
npm run dev
```

## Documentación de arquitectura

- [Índice de ADRs](docs/adr/SIGMA_IndiceADR_v1.0.md).
- [Registro de deuda técnica](docs/deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md).
- [Alcance y pendientes documentales de HT-28](docs/adr/SIGMA_RelevamientoArquitectura_v1.0.md).

Los documentos distinguen implementación observada y propuestas pendientes de
aprobación. La conformidad con la plantilla y las carpetas del catálogo externo
de entregables sigue pendiente de recibir esos materiales.

