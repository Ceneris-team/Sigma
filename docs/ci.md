# Integración continua

El workflow **CI** se ejecuta en toda pull request y exige, en paralelo, lint,
typecheck, pruebas y build de `backend` y `frontend`. El backend levanta
PostgreSQL efímero y prepara su esquema antes de sus pruebas.

La base actual contiene hallazgos de lint heredados. Para permitir una adopción
gradual sin ocultar el problema ni bloquear todo el repositorio, el workflow
aplica ESLint a los archivos JavaScript/TypeScript modificados en cada PR. Por
tanto, ningún cambio nuevo puede introducir errores de lint. La corrección de
la línea base se debe atender en una historia técnica independiente; al quedar
en cero, el paso puede simplificarse a `npm run lint` en ambos proyectos.

## Protección de `main`

En GitHub: **Settings → Branches → Add branch ruleset**, selecciona `main` y
activa:

- Require a pull request before merging, con **1** aprobación.
- Require status checks to pass before merging, seleccionando
  `Backend (lint, tipos, pruebas y build)` y
  `Frontend (lint, tipos, pruebas y build)` del workflow **CI**.
- Require branches to be up to date before merging.

La configuración requiere permisos de administración del repositorio y no se
puede versionar únicamente desde el checkout.

## Duración

Cada job tiene un límite de 9 minutos y se ejecutan en paralelo; por ello, el
tiempo máximo del pipeline es menor a 10 minutos. Las dependencias de npm se
cachean y las ejecuciones obsoletas de un mismo PR se cancelan.
